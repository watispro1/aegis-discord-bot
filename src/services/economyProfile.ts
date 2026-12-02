/**
 * Pure helpers for /profile: a week of transactions summed into earned,
 * spent and net, the biggest sources, a gambling record, progress to the
 * next work level and the badges still to earn.
 */
import { BADGES, WORK_MAX_LEVEL, xpForLevel, type Badge, type BadgeStats } from "./economyProgress";
import type { Transaction, TransactionType } from "./economyStore";

/** Moves between a member's own wallet and bank, and item use: no coins in or out. */
const INTERNAL = new Set<TransactionType>(["deposit", "withdraw", "use"]);

export interface ActivitySummary {
  earned: number;
  spent: number;
  net: number;
  /** Biggest sources of income, largest first. */
  sources: Array<{ type: TransactionType; total: number }>;
  gamble: { bets: number; net: number };
}

export function activitySummary(rows: readonly Pick<Transaction, "type" | "amount">[], topSources = 3): ActivitySummary {
  let earned = 0;
  let spent = 0;
  const income = new Map<TransactionType, number>();
  const gamble = { bets: 0, net: 0 };
  for (const t of rows) {
    if (INTERNAL.has(t.type) || !Number.isFinite(t.amount)) continue;
    if (t.type === "gamble") {
      gamble.bets++;
      gamble.net += t.amount;
    }
    if (t.amount > 0) {
      earned += t.amount;
      if (t.type !== "gamble") income.set(t.type, (income.get(t.type) ?? 0) + t.amount);
    } else {
      spent -= t.amount;
    }
  }
  const sources = [...income.entries()].map(([type, total]) => ({ type, total }))
    .sort((a, b) => b.total - a.total || a.type.localeCompare(b.type))
    .slice(0, Math.max(0, topSources));
  return { earned, spent, net: earned - spent, sources, gamble };
}

/** XP still needed for the next work level, or null at the top level. */
export function xpToNextLevel(level: number, xp: number): { needed: number; next: number } | null {
  if (level >= WORK_MAX_LEVEL) return null;
  const next = level + 1;
  return { needed: Math.max(0, xpForLevel(next) - Math.max(0, Math.floor(xp))), next };
}

/** Badges not earned yet, in the order /balance lists them. */
export function badgesLeft(stats: BadgeStats): Badge[] {
  return BADGES.filter(b => !b.earned(stats)).map(({ earned: _earned, ...b }) => b);
}

/** "+1,250", "−300" or "0". */
export function signed(n: number): string {
  if (n === 0) return "0";
  return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")}`;
}

/** Text for the leaderboard footer: how far the viewer is from the next place up, or null at #1. */
export function gapToNext(rank: number, myValue: number, aboveValue: number | null): string | null {
  if (rank <= 1 || aboveValue === null) return null;
  const gap = Math.max(0, aboveValue - myValue);
  return gap === 0 ? `Tied with #${rank - 1}` : `${gap.toLocaleString("en-US")} behind #${rank - 1}`;
}
