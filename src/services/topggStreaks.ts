/**
 * top.gg vote streaks: pure math, no Discord or Mongo.
 *
 * A vote continues the streak when it lands within STREAK_GRACE_MS (24 hours)
 * of the user becoming able to vote again, so at most 36 hours after the
 * previous vote. Each vote in a row after the first adds STREAK_STEP_PERCENT of
 * the base perk, up to STREAK_MAX_STEPS steps (+50% at the defaults).
 */

/** top.gg lets a user vote for a bot once every 12 hours. */
export const VOTE_COOLDOWN_MS = 12 * 60 * 60 * 1000;
/** How long after becoming eligible a vote still continues the streak. */
export const STREAK_GRACE_MS = 24 * 60 * 60 * 1000;
export const STREAK_STEP_PERCENT = 10;
export const STREAK_MAX_STEPS = 5;

export interface StreakState {
  lastVoteAt: Date;
  /** Missing on rows stored before streaks existed. */
  streak?: number;
  bestStreak?: number;
}

/** When the streak ends unless the user votes again (ms). */
export function streakDeadline(prev: Pick<StreakState, "lastVoteAt">): number {
  return prev.lastVoteAt.getTime() + VOTE_COOLDOWN_MS + STREAK_GRACE_MS;
}

/** The streak after a vote at `at`: one more when it continues, else 1. */
export function nextStreak(prev: StreakState | null, at: number): number {
  if (!prev) return 1;
  if (at > streakDeadline(prev)) return 1;
  // A row from before streaks: its last vote counts as a streak of one.
  return Math.max(1, Math.floor(prev.streak ?? 0)) + 1;
}

/** The streak as it stands now: 0 once the deadline has passed. */
export function activeStreak(record: StreakState | null, now: number): number {
  if (!record) return 0;
  if (now > streakDeadline(record)) return 0;
  return Math.max(1, Math.floor(record.streak ?? 1));
}

/** Extra coins for a streak: STREAK_STEP_PERCENT of the base per vote in a row after the first, capped. */
export function streakBonus(baseCoins: number, streak: number): number {
  if (baseCoins <= 0 || streak <= 1) return 0;
  const steps = Math.min(STREAK_MAX_STEPS, Math.floor(streak) - 1);
  return Math.floor((baseCoins * steps * STREAK_STEP_PERCENT) / 100);
}

/** The highest streak bonus, in percent of the base perk. */
export const STREAK_MAX_PERCENT = STREAK_MAX_STEPS * STREAK_STEP_PERCENT;
