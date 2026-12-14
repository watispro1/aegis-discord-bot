/**
 * Claiming a top.gg vote bonus: whether one can be claimed here, the claim
 * itself, and the "Claim here" button's customId. No Discord client imports.
 *
 * The button's customId (topggclaim_<userId>) is all it needs, so it keeps
 * working after a restart. Only that user can press it, and each vote pays at
 * most once: the store's takePerk is atomic, so two presses (or two servers)
 * racing get one claim and one "already claimed".
 */
import type { VotePerkConfig, VoteRecord, VoteStore } from "./topggVotes";

export const CLAIM_BUTTON_PREFIX = "topggclaim_";
export const CLAIM_BUTTON_PATTERN = /^topggclaim_(\d{17,20})$/;

export function claimButtonId(userId: string): string {
  return CLAIM_BUTTON_PREFIX + userId;
}

/** The user a claim button belongs to, or null for a malformed ID. */
export function claimButtonOwner(customId: string): string | null {
  return CLAIM_BUTTON_PATTERN.exec(customId)?.[1] ?? null;
}

/** What the economy needs to offer for a claim (EconomyService fits). */
export interface PerkEconomy {
  config(guildId: string): Promise<{ enabled: boolean; voteBonusEnabled?: boolean }>;
  /** Null when the coins could not be added (the wallet is full). */
  grant(
    guildId: string,
    userId: string,
    amount: number,
    note: string,
  ): Promise<{ balance: number } | null>;
}

/** Why there is nothing to claim here, or "claimable". */
export type ClaimAvailability =
  "claimable" | "none" | "off" | "not_here" | "economy_off" | "bonus_off";

export type ClaimResult =
  | { status: "claimed"; amount: number; balance: number }
  | { status: Exclude<ClaimAvailability, "claimable"> }
  | { status: "wallet_full" | "failed" };

export function hasPendingBonus(record: VoteRecord | null): record is VoteRecord {
  return Boolean(record && record.perkPending && record.perkAmount > 0);
}

/** Whether the user's pending bonus can be claimed in `guildId` (reads the server's economy settings). */
export async function claimAvailability(
  record: VoteRecord | null,
  perk: VotePerkConfig,
  econ: PerkEconomy,
  guildId: string | null,
): Promise<ClaimAvailability> {
  if (perk.coins <= 0) return "off";
  if (!hasPendingBonus(record)) return "none";
  if (!guildId) return "not_here";
  const cfg = await econ.config(guildId);
  if (!cfg.enabled) return "economy_off";
  if (cfg.voteBonusEnabled === false) return "bonus_off";
  return "claimable";
}

/** Claims the pending bonus into `guildId`'s economy. Each vote pays at most once. */
export async function claimVotePerk(
  votes: VoteStore,
  econ: PerkEconomy,
  perk: VotePerkConfig,
  userId: string,
  guildId: string | null,
): Promise<ClaimResult> {
  const record = await votes.get(userId);
  const available = await claimAvailability(record, perk, econ, guildId);
  if (available !== "claimable") return { status: available };
  const taken = await votes.takePerk(userId, record!.lastVoteAt, guildId!);
  if (!taken) return { status: "none" };
  let after: { balance: number } | null;
  try {
    after = await econ.grant(
      guildId!,
      userId,
      taken.perkAmount,
      "top.gg vote" + (taken.weekend ? " (weekend)" : ""),
    );
  } catch {
    await votes.returnPerk(userId, taken.lastVoteAt, guildId!).catch(() => undefined);
    return { status: "failed" };
  }
  if (!after) {
    await votes.returnPerk(userId, taken.lastVoteAt, guildId!).catch(() => undefined);
    return { status: "wallet_full" };
  }
  return { status: "claimed", amount: taken.perkAmount, balance: after.balance };
}

/** The reply to a claim (button press). */
export function claimResultMessage(result: ClaimResult): string {
  const n = (v: number) => v.toLocaleString("en-US");
  switch (result.status) {
    case "claimed":
      return (
        "🪙 Added **" +
        n(result.amount) +
        " coins** to your wallet here. Wallet: " +
        n(result.balance) +
        ". Thanks for voting!"
      );
    case "none":
      return "ℹ️ There's no unclaimed vote bonus. It may already be claimed. Run `/vote` to check.";
    case "off":
      return "ℹ️ Vote bonuses are turned off for Thalor right now.";
    case "not_here":
      return "ℹ️ Claim your bonus in a server with the economy on.";
    case "economy_off":
      return "ℹ️ The economy is off in this server, so the bonus can't go here. It's still waiting for you: claim it with `/vote` in another server.";
    case "bonus_off":
      return "ℹ️ This server's staff turned off top.gg vote bonuses. Your bonus is still waiting: claim it with `/vote` in another server.";
    case "wallet_full":
      return "⚠️ Your wallet here is full, so the bonus couldn't be added. It's still waiting for you: make room (for example `/deposit`) and press the button again, or claim it in another server.";
    default:
      return "⚠️ Your bonus couldn't be added right now. It's still waiting for you; try again in a moment.";
  }
}
