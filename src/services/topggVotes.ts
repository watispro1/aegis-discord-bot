/**
 * top.gg votes: what the vote webhook records, the voter perk, and what
 * /vote shows. Pure logic plus a small store interface; the Mongo store is in
 * topggVoteMongo.ts, the memory store below is for tests and previews.
 *
 * The perk: each vote earns one coin bonus (doubled on top.gg's weekend by
 * default), claimed with /vote in one server whose economy is on. Bonuses do
 * not stack: a new vote replaces an unclaimed one. TOPGG_VOTE_COINS=0 turns it off.
 */

/** top.gg lets a user vote for a bot once every 12 hours. */
export const VOTE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
/**
 * A second upvote for the same user inside this window is a redelivery of the
 * same vote (top.gg retries when it gets no 2xx), not a new one.
 */
export const DUPLICATE_WINDOW_MS = 6 * 60 * 60 * 1000;
export const DEFAULT_VOTE_COINS = 200;
export const DEFAULT_WEEKEND_MULTIPLIER = 2;
const MAX_VOTE_COINS = 100_000;
const MAX_MULTIPLIER = 5;

export interface VotePerkConfig {
  coins: number;
  weekendMultiplier: number;
}

/** Reads TOPGG_VOTE_COINS (0 = off) and TOPGG_VOTE_WEEKEND_MULTIPLIER (1 = no weekend bonus). Bad values fall back to the defaults. */
export function votePerkConfig(
  env: Record<string, string | undefined> = process.env,
): VotePerkConfig {
  const int = (raw: string | undefined, fallback: number, min: number, max: number) => {
    const v = (raw ?? "").trim();
    if (!/^\d+$/.test(v)) return fallback;
    const n = Number(v);
    return n >= min && n <= max ? n : fallback;
  };
  return {
    coins: int(env.TOPGG_VOTE_COINS, DEFAULT_VOTE_COINS, 0, MAX_VOTE_COINS),
    weekendMultiplier: int(
      env.TOPGG_VOTE_WEEKEND_MULTIPLIER,
      DEFAULT_WEEKEND_MULTIPLIER,
      1,
      MAX_MULTIPLIER,
    ),
  };
}

/** Problems with the perk variables, for startup validation (empty = fine). */
export function votePerkEnvProblem(
  name: "TOPGG_VOTE_COINS" | "TOPGG_VOTE_WEEKEND_MULTIPLIER",
  value: string,
): string | null {
  const max = name === "TOPGG_VOTE_COINS" ? MAX_VOTE_COINS : MAX_MULTIPLIER;
  const min = name === "TOPGG_VOTE_COINS" ? 0 : 1;
  if (!/^\d+$/.test(value.trim())) return "must be a whole number";
  const n = Number(value.trim());
  return n >= min && n <= max ? null : "must be between " + min + " and " + max;
}

export function perkAmount(cfg: VotePerkConfig, weekend: boolean): number {
  if (cfg.coins <= 0) return 0;
  return cfg.coins * (weekend ? cfg.weekendMultiplier : 1);
}

export interface VoteRecord {
  userId: string;
  lastVoteAt: Date;
  weekend: boolean;
  votes: number;
  /** Coins this vote is worth; 0 when the perk was off at vote time. */
  perkAmount: number;
  /** True until the bonus is claimed (or replaced by the next vote). */
  perkPending: boolean;
  perkGuildId: string | null;
}

export interface VoteStore {
  /** Records an upvote unless one was recorded inside `duplicateWindowMs`. Atomic per user. */
  record(
    userId: string,
    at: Date,
    weekend: boolean,
    perk: number,
    duplicateWindowMs: number,
  ): Promise<"recorded" | "duplicate">;
  get(userId: string): Promise<VoteRecord | null>;
  /** Marks the pending bonus of the vote at `voteAt` as claimed in `guildId`; null when there is none (already claimed, or replaced). */
  takePerk(userId: string, voteAt: Date, guildId: string): Promise<VoteRecord | null>;
  /** Undo takePerk after the coins could not be added. */
  returnPerk(userId: string, voteAt: Date, guildId: string): Promise<void>;
}

export function memoryVoteStore(): VoteStore & { rows: Map<string, VoteRecord> } {
  const rows = new Map<string, VoteRecord>();
  return {
    rows,
    async record(userId, at, weekend, perk, windowMs) {
      const prev = rows.get(userId);
      if (prev && prev.lastVoteAt.getTime() >= at.getTime() - windowMs) return "duplicate";
      rows.set(userId, {
        userId,
        lastVoteAt: at,
        weekend,
        votes: (prev?.votes ?? 0) + 1,
        perkAmount: perk,
        perkPending: perk > 0,
        perkGuildId: null,
      });
      return "recorded";
    },
    async get(userId) {
      const r = rows.get(userId);
      return r ? { ...r } : null;
    },
    async takePerk(userId, voteAt, guildId) {
      const r = rows.get(userId);
      if (!r || !r.perkPending || r.lastVoteAt.getTime() !== voteAt.getTime()) return null;
      r.perkPending = false;
      r.perkGuildId = guildId;
      return { ...r };
    },
    async returnPerk(userId, voteAt, guildId) {
      const r = rows.get(userId);
      if (
        r &&
        !r.perkPending &&
        r.perkGuildId === guildId &&
        r.lastVoteAt.getTime() === voteAt.getTime()
      ) {
        r.perkPending = true;
        r.perkGuildId = null;
      }
    },
  };
}

let store: VoteStore | null = null;

/** The bot's vote store (Mongo), created on first use. */
export function voteStore(): VoteStore {
  if (!store) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { mongoVoteStore } = require("./topggVoteMongo") as typeof import("./topggVoteMongo");
    store = mongoVoteStore();
  }
  return store;
}

/** Tests and previews swap in a memory store; null restores the default. */
export function setVoteStore(next: VoteStore | null): void {
  store = next;
}

export const SNOWFLAKE = /^\d{17,20}$/;

export type WebhookVote =
  | { kind: "test"; userId: string | null }
  | { kind: "upvote"; userId: string; weekend: boolean }
  | { kind: "invalid"; reason: string };

/** Reads a top.gg webhook body ({ bot, user, type: "upvote" | "test", isWeekend, query }). */
export function parseWebhookVote(body: unknown): WebhookVote {
  if (!body || typeof body !== "object" || Array.isArray(body))
    return { kind: "invalid", reason: "body" };
  const b = body as Record<string, unknown>;
  const user = typeof b.user === "string" && SNOWFLAKE.test(b.user) ? b.user : null;
  if (b.type === "test") return { kind: "test", userId: user };
  if (b.type !== "upvote") return { kind: "invalid", reason: "type" };
  if (!user) return { kind: "invalid", reason: "user" };
  return { kind: "upvote", userId: user, weekend: b.isWeekend === true };
}

export function voteUrl(botId: string): string {
  return "https://top.gg/bot/" + botId + "/vote";
}

/** When the user can vote again (ms), or null when they can now. */
export function nextVoteAt(
  record: Pick<VoteRecord, "lastVoteAt"> | null,
  now: number,
): number | null {
  if (!record) return null;
  const at = record.lastVoteAt.getTime() + VOTE_COOLDOWN_MS;
  return at > now ? at : null;
}

const ts = (ms: number, style = "R") => "<t:" + Math.floor(ms / 1000) + ":" + style + ">";

/** Thank-you DM after a vote. */
export function thanksMessage(perk: number, now: number): string {
  const lines = ["💜 Thanks for voting for Thalor on top.gg! It helps more servers find the bot."];
  if (perk > 0)
    lines.push(
      "🪙 You earned a **" +
        perk.toLocaleString("en-US") +
        " coin** bonus. Run `/vote` in a server with the economy on to add it to your wallet there.",
    );
  lines.push("🗳️ You can vote again " + ts(now + VOTE_COOLDOWN_MS) + ".");
  return lines.join("\n");
}

export type ClaimResult =
  | { status: "claimed"; amount: number; balance: number }
  | { status: "none" | "off" | "not_here" | "economy_off" }
  | { status: "failed" };

/** What the economy needs to offer for a claim (EconomyService fits). */
export interface PerkEconomy {
  config(guildId: string): Promise<{ enabled: boolean }>;
  grant(
    guildId: string,
    userId: string,
    amount: number,
    note: string,
  ): Promise<{ balance: number } | null>;
}

/** Claims the pending bonus into `guildId`'s economy. Each vote pays at most once. */
export async function claimVotePerk(
  votes: VoteStore,
  econ: PerkEconomy,
  perk: VotePerkConfig,
  userId: string,
  guildId: string | null,
): Promise<ClaimResult> {
  if (perk.coins <= 0) return { status: "off" };
  const record = await votes.get(userId);
  if (!record || !record.perkPending || record.perkAmount <= 0) return { status: "none" };
  if (!guildId) return { status: "not_here" };
  const cfg = await econ.config(guildId);
  if (!cfg.enabled) return { status: "economy_off" };
  const taken = await votes.takePerk(userId, record.lastVoteAt, guildId);
  if (!taken) return { status: "none" };
  const after = await econ
    .grant(guildId, userId, taken.perkAmount, "top.gg vote" + (taken.weekend ? " (weekend)" : ""))
    .catch(() => null);
  if (!after) {
    await votes.returnPerk(userId, taken.lastVoteAt, guildId).catch(() => undefined);
    return { status: "failed" };
  }
  return { status: "claimed", amount: taken.perkAmount, balance: after.balance };
}

/** The lines /vote shows below the vote button. */
export function voteStatusLines(
  record: VoteRecord | null,
  perk: VotePerkConfig,
  claim: ClaimResult,
  now: number,
): string[] {
  const lines: string[] = [];
  const next = nextVoteAt(record, now);
  lines.push(next ? "⏳ You can vote again " + ts(next) + "." : "✅ You can vote now.");
  if (record)
    lines.push(
      "🗳️ Last vote " +
        ts(record.lastVoteAt.getTime()) +
        " · " +
        record.votes.toLocaleString("en-US") +
        " vote" +
        (record.votes === 1 ? "" : "s") +
        " so far.",
    );
  if (perk.coins <= 0) return lines;
  const weekend =
    perk.weekendMultiplier > 1
      ? " (" + perkAmount(perk, true).toLocaleString("en-US") + " on top.gg weekends)"
      : "";
  lines.push(
    "🎁 Voter perk: **" +
      perk.coins.toLocaleString("en-US") +
      " coins**" +
      weekend +
      " per vote, claimed with `/vote` in one server with the economy on.",
  );
  if (claim.status === "claimed")
    lines.push(
      "🪙 Added **" +
        claim.amount.toLocaleString("en-US") +
        " coins** to your wallet here. Wallet: " +
        claim.balance.toLocaleString("en-US") +
        ".",
    );
  else if (claim.status === "not_here")
    lines.push(
      "🪙 You have an unclaimed bonus. Run `/vote` in a server with the economy on to claim it.",
    );
  else if (claim.status === "economy_off")
    lines.push(
      "🪙 You have an unclaimed bonus, but the economy is off in this server. Claim it in another server.",
    );
  else if (claim.status === "failed")
    lines.push(
      "⚠️ Your bonus couldn't be added (your wallet may be full). It's still waiting for you.",
    );
  else if (record && !record.perkPending && record.perkGuildId)
    lines.push("🪙 Bonus for your last vote: claimed.");
  return lines;
}
