/**
 * Run leases for scheduled tasks. Before a timer fires a task, the process
 * claims that run in one atomic update: the task must still be due at the
 * time this process loaded, and nobody else may hold an unexpired lease. A
 * second bot process with the same task in memory then finds it taken (and
 * checks again after the lease runs out) or moved on (and drops its timer),
 * so a reminder, unban or unlock never fires twice.
 */
import { hostname } from "node:os";
import { randomUUID } from "node:crypto";
import { TaskModel } from "../database/mongo";
import { logger } from "../utils/logger";

/** Longer than one run plus its retries (three attempts a minute apart). */
export const TASK_LEASE_MS = 10 * 60_000;

/** This process, as written to `leaseOwner`. Unique per start, so a restart never inherits a lease. */
export const INSTANCE_ID = `${process.env.FLY_MACHINE_ID || hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;

export type ClaimResult =
  | { kind: "claimed" }
  | { kind: "taken"; until: Date }
  | { kind: "gone" };

/** The filter that only matches a run nobody else is holding. */
export function claimFilter(guildId: string, id: string, executeAt: Date, owner: string, nowMs: number): Record<string, unknown> {
  return {
    _id: id,
    guildId,
    executeAt,
    $or: [{ leaseUntil: null }, { leaseUntil: { $lte: new Date(nowMs) } }, { leaseOwner: owner }],
  };
}

export interface LeaseStore {
  claim(filter: Record<string, unknown>, until: Date, owner: string): Promise<boolean>;
  current(guildId: string, id: string): Promise<{ executeAt: Date; leaseUntil: Date | null } | null>;
}

export const mongoLeaseStore: LeaseStore = {
  async claim(filter, until, owner) {
    const doc = await TaskModel.findOneAndUpdate(filter, { $set: { leaseUntil: until, leaseOwner: owner } }, { returnDocument: "after" }).select("_id").lean();
    return Boolean(doc);
  },
  async current(guildId, id) {
    const doc = await TaskModel.findOne({ _id: id, guildId }).select("executeAt leaseUntil").lean() as { executeAt?: Date; leaseUntil?: Date | null } | null;
    return doc?.executeAt ? { executeAt: new Date(doc.executeAt), leaseUntil: doc.leaseUntil ? new Date(doc.leaseUntil) : null } : null;
  },
};

/**
 * Claim this run of a task. A database error counts as claimed, so a single
 * process keeps working as before when the lease write fails.
 */
export async function claimTaskRun(
  task: { guildId: string; id?: string; _id: string; executeAt: Date },
  store: LeaseStore = mongoLeaseStore, nowMs = Date.now(), owner = INSTANCE_ID,
): Promise<ClaimResult> {
  const id = task.id ?? task._id;
  const executeAt = new Date(task.executeAt);
  try {
    if (await store.claim(claimFilter(task.guildId, id, executeAt, owner, nowMs), new Date(nowMs + TASK_LEASE_MS), owner)) return { kind: "claimed" };
    const now = await store.current(task.guildId, id);
    if (!now || now.executeAt.getTime() !== executeAt.getTime()) return { kind: "gone" };
    if (now.leaseUntil && now.leaseUntil.getTime() > nowMs) return { kind: "taken", until: now.leaseUntil };
    return { kind: "claimed" };
  } catch (err) {
    logger.warn(`Task ${id}: could not claim the run lease, running anyway`, err);
    return { kind: "claimed" };
  }
}
