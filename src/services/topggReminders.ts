/**
 * Opt-in vote reminders: a DM when the user can vote for Thalor on top.gg
 * again (12 hours after a vote). Turned on and off with /vote reminder.
 *
 * Restart-safe and timer-free per user: each vote stores when its reminder is
 * due, and one scan every few minutes sends what is due. A reminder is claimed
 * (its due time cleared atomically) before the DM goes out, so two processes
 * or a restart mid-scan never send it twice. Best effort: a DM that fails
 * counts a failure, and after REMINDER_MAX_FAILURES in a row the reminder is
 * turned off. The Mongo store is in topggReminderMongo.ts.
 */
import { logger } from "../utils/logger";
import { VOTE_COOLDOWN_MS } from "./topggStreaks";

export const REMINDER_SCAN_MS = 5 * 60 * 1000;
const FIRST_SCAN_MS = 30 * 1000;
export const REMINDER_BATCH = 50;
/** A reminder more than this overdue (the bot was down) is dropped, not sent late. */
export const REMINDER_STALE_MS = 12 * 60 * 60 * 1000;
export const REMINDER_MAX_FAILURES = 3;

export interface ReminderRow {
  userId: string;
  remindAt: Date | null;
  failures: number;
  lastActiveAt: Date;
}

export interface ReminderStore {
  get(userId: string): Promise<ReminderRow | null>;
  /** Turns reminders on (or refreshes them), with the next one due at `remindAt`. */
  enable(userId: string, remindAt: Date | null, now: Date): Promise<void>;
  /** Turns reminders off; false when they were not on. */
  disable(userId: string): Promise<boolean>;
  /** After a vote: schedules the next reminder if reminders are on. True when they are. */
  voted(userId: string, remindAt: Date, now: Date): Promise<boolean>;
  /** Reminders due at or before `now`, oldest first. */
  due(now: Date, limit: number): Promise<ReminderRow[]>;
  /** Clears the due time if it is still `remindAt`; true for the one caller that cleared it. */
  claim(userId: string, remindAt: Date): Promise<boolean>;
  /** Records a DM attempt: success resets the failure count; a failure adds one and turns reminders off at `maxFailures`. */
  delivered(userId: string, ok: boolean, maxFailures: number): Promise<void>;
}

export function memoryReminderStore(): ReminderStore & { rows: Map<string, ReminderRow> } {
  const rows = new Map<string, ReminderRow>();
  return {
    rows,
    async get(userId) {
      const r = rows.get(userId);
      return r ? { ...r } : null;
    },
    async enable(userId, remindAt, now) {
      const prev = rows.get(userId);
      rows.set(userId, { userId, remindAt, failures: prev?.failures ?? 0, lastActiveAt: now });
    },
    async disable(userId) {
      return rows.delete(userId);
    },
    async voted(userId, remindAt, now) {
      const r = rows.get(userId);
      if (!r) return false;
      r.remindAt = remindAt;
      r.lastActiveAt = now;
      return true;
    },
    async due(now, limit) {
      return [...rows.values()]
        .filter((r) => r.remindAt && r.remindAt.getTime() <= now.getTime())
        .sort((a, b) => a.remindAt!.getTime() - b.remindAt!.getTime())
        .slice(0, limit)
        .map((r) => ({ ...r }));
    },
    async claim(userId, remindAt) {
      const r = rows.get(userId);
      if (!r || !r.remindAt || r.remindAt.getTime() !== remindAt.getTime()) return false;
      r.remindAt = null;
      return true;
    },
    async delivered(userId, ok, maxFailures) {
      const r = rows.get(userId);
      if (!r) return;
      if (ok) r.failures = 0;
      else if (++r.failures >= maxFailures) rows.delete(userId);
    },
  };
}

let store: ReminderStore | null = null;

/** The bot's reminder store (Mongo), created on first use. */
export function reminderStore(): ReminderStore {
  if (!store) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const mod = require("./topggReminderMongo") as typeof import("./topggReminderMongo");
    store = mod.mongoReminderStore();
  }
  return store;
}

/** Tests and previews swap in a memory store; null restores the default. */
export function setReminderStore(next: ReminderStore | null): void {
  store = next;
}

/** When a reminder for a vote at `voteAt` is due. */
export function reminderDueAt(voteAt: number): Date {
  return new Date(voteAt + VOTE_COOLDOWN_MS);
}

export function reminderMessage(voteLink: string): string {
  return [
    "🔔 You can vote for Thalor on top.gg again: " + voteLink,
    "-# You get this because you turned on vote reminders. Turn them off with `/vote reminder:off`.",
  ].join("\n");
}

export interface ScanResult {
  sent: number;
  failed: number;
  skipped: number;
}

/** Sends every reminder due at `now`. Never throws for one user's DM. */
export async function runReminderScan(
  reminders: ReminderStore,
  sendDm: (userId: string) => Promise<unknown>,
  now: number,
  limit = REMINDER_BATCH,
): Promise<ScanResult> {
  const result: ScanResult = { sent: 0, failed: 0, skipped: 0 };
  const due = await reminders.due(new Date(now), limit);
  for (const row of due) {
    if (!row.remindAt || !(await reminders.claim(row.userId, row.remindAt))) continue;
    if (now - row.remindAt.getTime() > REMINDER_STALE_MS) {
      result.skipped++;
      continue;
    }
    let ok = true;
    try {
      await sendDm(row.userId);
    } catch {
      ok = false;
    }
    if (ok) result.sent++;
    else result.failed++;
    await reminders
      .delivered(row.userId, ok, REMINDER_MAX_FAILURES)
      .catch((err) => logger.debug("Vote reminders: could not record a DM attempt.", err));
  }
  return result;
}

export interface ReminderScanner {
  stop(): void;
}

/** Starts the scan loop (first run shortly after start). One per process. */
export function startReminderScanner(deps: {
  sendDm: (userId: string) => Promise<unknown>;
  store?: () => ReminderStore;
  now?: () => number;
  everyMs?: number;
}): ReminderScanner {
  const get = deps.store ?? reminderStore;
  const now = deps.now ?? Date.now;
  let running = false;
  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const r = await runReminderScan(get(), deps.sendDm, now());
      if (r.sent || r.failed || r.skipped)
        logger.debug(
          "Vote reminders: sent " + r.sent + ", failed " + r.failed + ", skipped " + r.skipped,
        );
    } catch (err) {
      logger.warn("Vote reminders: scan failed; the next scan retries.", err);
    } finally {
      running = false;
    }
  };
  const first = setTimeout(() => void tick(), FIRST_SCAN_MS);
  first.unref?.();
  const loop = setInterval(() => void tick(), deps.everyMs ?? REMINDER_SCAN_MS);
  loop.unref?.();
  return {
    stop() {
      clearTimeout(first);
      clearInterval(loop);
    },
  };
}

let active: ReminderScanner | null = null;

/** Called from the ready handler. Safe to call twice. */
export function initVoteReminders(sendDm: (userId: string) => Promise<unknown>): void {
  stopVoteReminders();
  active = startReminderScanner({ sendDm });
}

export function stopVoteReminders(): void {
  active?.stop();
  active = null;
}
