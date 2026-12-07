/**
 * A member's moderation history at a glance, for /warn, /case view and the
 * other moderation results: how many cases they have, how many are recent,
 * and how many warnings still count. One small count query per call; the
 * line formatting is pure and unit-tested.
 */
import { ModerationCaseModel } from "../database/mongo";
import { plural } from "../utils/format";
import { logger } from "../utils/logger";

/** "Recent" for the history line: the last 30 days. */
export const RECENT_HISTORY_DAYS = 30;

export interface HistoryCounts {
  /** Cases on record (revoked ones included, as /case user lists them). */
  cases: number;
  /** Cases in the last RECENT_HISTORY_DAYS days, not revoked. */
  recentCases: number;
}

/** Counts for one member, or null when the database can't be read (the line is then left out). */
export async function memberHistoryCounts(guildId: string, userId: string, now = Date.now()): Promise<HistoryCounts | null> {
  try {
    const since = new Date(now - RECENT_HISTORY_DAYS * 86_400_000);
    const [cases, recentCases] = await Promise.all([
      ModerationCaseModel.countDocuments({ guildId, userId }),
      ModerationCaseModel.countDocuments({ guildId, userId, createdAt: { $gte: since }, revoked: { $ne: true } }),
    ]);
    return { cases, recentCases };
  } catch (err) {
    logger.debug(`History counts for ${userId} in ${guildId} failed:`, err);
    return null;
  }
}

/**
 * "4 cases on record · 2 in the last 30 days · 3 active warnings" for a result
 * embed, or a first-offence note. `warnings` is the active warning count when known. Pure.
 */
export function historyLine(counts: HistoryCounts | null, warnings?: number | null): string | null {
  if (!counts && (warnings === undefined || warnings === null)) return null;
  const parts: string[] = [];
  if (counts) {
    if (counts.cases === 0 && !warnings) return "🆕 No earlier cases on record";
    parts.push(plural(counts.cases, "case") + " on record");
    if (counts.cases > 0) parts.push(`${counts.recentCases} in the last ${RECENT_HISTORY_DAYS} days`);
  }
  if (typeof warnings === "number") parts.push(plural(warnings, "active warning"));
  return parts.join(" · ");
}
