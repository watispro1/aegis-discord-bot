/**
 * top.gg votes: what the vote webhook records, the voter perk, and what
 * /vote shows. Pure logic plus a small store interface; the Mongo store is in
 * topggVoteMongo.ts, the memory store below is for tests and previews.
 *
 * The perk: each vote earns one coin bonus (doubled on top.gg's weekend by
 * default, plus a small streak bonus), claimed with the Claim here button on
 * /vote in one server whose economy is on. Bonuses do not stack: a new vote
 * replaces an unclaimed one. TOPGG_VOTE_COINS=0 turns it off.
 */
import { VOTE_COOLDOWN_MS, nextStreak, streakBonus } from "./topggStreaks";

export { VOTE_COOLDOWN_MS } from "./topggStreaks";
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
  /** Coins this vote is worth (streak bonus included); 0 when the perk was off at vote time. */
  perkAmount: number;
  /** True until the bonus is claimed (or replaced by the next vote). */
  perkPending: boolean;
  perkGuildId: string | null;
  /** Votes in a row, each within 24 hours of the user becoming able to vote again. */
  streak: number;
  bestStreak: number;
}

/** What a new vote sets, worked out from the previous record. */
export interface NewVote {
  weekend: boolean;
  perkAmount: number;
  streak: number;
  bestStreak: number;
}

/** The new vote's streak and bonus: the weekend perk plus the streak bonus (on the base coins). */
export function buildVote(
  prev: VoteRecord | null,
  at: number,
  weekend: boolean,
  cfg: VotePerkConfig,
): NewVote {
  const streak = nextStreak(prev, at);
  const base = perkAmount(cfg, weekend);
  return {
    weekend,
    perkAmount: base > 0 ? base + streakBonus(cfg.coins, streak) : 0,
    streak,
    bestStreak: Math.max(streak, prev?.bestStreak ?? 0),
  };
}

export type RecordOutcome = { outcome: "recorded"; record: VoteRecord } | { outcome: "duplicate" };

export interface VoteStore {
  /**
   * Records an upvote unless one was recorded inside `duplicateWindowMs`.
   * `build` turns the previous record into the new vote's values. Atomic per
   * user: of two deliveries racing, one records and the other is a duplicate.
   */
  record(
    userId: string,
    at: Date,
    duplicateWindowMs: number,
    build: (prev: VoteRecord | null) => NewVote,
  ): Promise<RecordOutcome>;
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
    async record(userId, at, windowMs, build) {
      const prev = rows.get(userId);
      if (prev && prev.lastVoteAt.getTime() >= at.getTime() - windowMs)
        return { outcome: "duplicate" };
      const next = build(prev ? { ...prev } : null);
      const row: VoteRecord = {
        userId,
        lastVoteAt: at,
        weekend: next.weekend,
        votes: (prev?.votes ?? 0) + 1,
        perkAmount: next.perkAmount,
        perkPending: next.perkAmount > 0,
        perkGuildId: null,
        streak: next.streak,
        bestStreak: next.bestStreak,
      };
      rows.set(userId, row);
      return { outcome: "recorded", record: { ...row } };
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
