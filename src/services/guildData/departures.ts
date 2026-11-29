/**
 * When a server's data is deleted.
 *
 * Leaving a server starts a grace period instead of deleting at once, so an
 * accidental kick or a quick re-invite keeps the server's setup; adding Aegis
 * back before it ends cancels the deletion. An owner's request deletes at
 * once and is only queued here when that first run did not finish.
 */
import { GuildPurgeModel } from "../../database/guildPurgeModels";
import { purgeGuildData, type PurgeDeps, type PurgeReason, type PurgeReport } from "./purge";

export const GUILD_PURGE_GRACE_DAYS = 14;
const DAY_MS = 86_400_000;
/** Wait before retrying a deletion that failed part way. */
export const PURGE_RETRY_MS = 60 * 60_000;
const DUE_BATCH = 25;

export interface PendingPurge {
  guildId: string;
  reason: PurgeReason;
  purgeAfter: Date;
  attempts: number;
}

export interface PendingPurgeStore {
  /** Starts the grace period unless a deletion is already pending for the server. */
  scheduleLeave(guildId: string, purgeAfter: Date): Promise<void>;
  /** Cancels a pending leave deletion (not an owner's request). True when one was cancelled. */
  cancelLeave(guildId: string): Promise<boolean>;
  /** Queues an owner's request for a retry. */
  queueRequest(guildId: string, userId: string, error: string, retryAt: Date): Promise<void>;
  due(now: Date, limit: number): Promise<PendingPurge[]>;
  markFailed(guildId: string, error: string, retryAt: Date): Promise<void>;
}

export const mongoPendingPurges: PendingPurgeStore = {
  async scheduleLeave(guildId, purgeAfter) {
    await GuildPurgeModel.updateOne({ guildId }, { $setOnInsert: { guildId, reason: "left", purgeAfter } }, { upsert: true });
  },
  async cancelLeave(guildId) {
    const res = await GuildPurgeModel.deleteOne({ guildId, reason: "left" });
    return (res.deletedCount ?? 0) > 0;
  },
  async queueRequest(guildId, userId, error, retryAt) {
    await GuildPurgeModel.updateOne(
      { guildId },
      { $set: { reason: "request", requestedBy: userId, purgeAfter: retryAt, lastError: error.slice(0, 500) }, $inc: { attempts: 1 } },
      { upsert: true },
    );
  },
  async due(now, limit) {
    const rows = await GuildPurgeModel.find({ purgeAfter: { $lte: now } }).sort({ purgeAfter: 1 }).limit(limit).lean() as unknown as PendingPurge[];
    return rows.map(r => ({ guildId: r.guildId, reason: r.reason, purgeAfter: r.purgeAfter, attempts: r.attempts ?? 0 }));
  },
  async markFailed(guildId, error, retryAt) {
    await GuildPurgeModel.updateOne({ guildId }, { $set: { purgeAfter: retryAt, lastError: error.slice(0, 500) }, $inc: { attempts: 1 } });
  },
};

export function leavePurgeAt(nowMs: number): Date {
  return new Date(nowMs + GUILD_PURGE_GRACE_DAYS * DAY_MS);
}

function firstError(report: PurgeReport): string {
  return report.stores.filter(s => s.error).map(s => `${s.store}: ${s.error}`).join("; ") || "unknown";
}

/**
 * Runs an owner's deletion now. When a store fails, the request is queued so
 * the retention sweep finishes it; the report says which stores failed.
 */
export async function purgeOnRequest(guildId: string, userId: string, store: PendingPurgeStore = mongoPendingPurges, deps?: PurgeDeps, nowMs = Date.now()): Promise<PurgeReport> {
  const report = await purgeGuildData(guildId, "request", deps);
  if (!report.complete) await store.queueRequest(guildId, userId, firstError(report), new Date(nowMs + PURGE_RETRY_MS));
  return report;
}

/**
 * Starts the grace period for servers that have settings saved but that Aegis
 * is no longer in, such as a removal while the bot was offline. Returns how
 * many were queued. Does nothing when the bot sees no servers at all, so a
 * cold cache can never queue every server.
 */
export async function queueMissingGuilds(
  isInGuild: (guildId: string) => boolean,
  guildCount: number,
  listSavedGuildIds: () => Promise<string[]>,
  store: PendingPurgeStore = mongoPendingPurges,
  nowMs = Date.now(),
): Promise<number> {
  if (guildCount === 0) return 0;
  let queued = 0;
  for (const guildId of await listSavedGuildIds()) {
    if (isInGuild(guildId)) continue;
    await store.scheduleLeave(guildId, leavePurgeAt(nowMs));
    queued++;
  }
  return queued;
}

export interface DueRunResult {
  purged: PurgeReport[];
  cancelled: string[];
}

/**
 * Deletes data for servers whose grace period ended or whose earlier attempt
 * failed. A leave deletion for a server Aegis is back in is cancelled instead.
 */
export async function runDuePurges(
  isInGuild: (guildId: string) => boolean,
  store: PendingPurgeStore = mongoPendingPurges,
  deps?: PurgeDeps,
  nowMs = Date.now(),
): Promise<DueRunResult> {
  const result: DueRunResult = { purged: [], cancelled: [] };
  for (const pending of await store.due(new Date(nowMs), DUE_BATCH)) {
    if (pending.reason === "left" && isInGuild(pending.guildId)) {
      if (await store.cancelLeave(pending.guildId)) result.cancelled.push(pending.guildId);
      continue;
    }
    const report = await purgeGuildData(pending.guildId, pending.reason, deps);
    if (!report.complete) await store.markFailed(pending.guildId, firstError(report), new Date(nowMs + PURGE_RETRY_MS));
    result.purged.push(report);
  }
  return result;
}
