/**
 * Tracking and deduplication for gateway events and deleted messages.
 *
 * Prevents:
 * 1. Duplicate logs when Discord gateway dispatches duplicate MESSAGE_DELETE,
 *    MESSAGE_CREATE, MESSAGE_UPDATE, GUILD_MEMBER_ADD or GUILD_MEMBER_REMOVE events.
 * 2. Redundant "Message Deleted" log when Automod or a moderation command already
 *    deleted and logged the message (e.g. "Automod Triggered").
 */

import { createHash } from "node:crypto";

const handledDeleteIds = new Map<string, number>();
/** Event key → when it stops counting as a duplicate (ms). */
const handledEventKeys = new Map<string, number>();
const DELETE_DEDUPE_TTL_MS = 60_000;
/** Hard cap on remembered event keys; past it the oldest go first. */
export const MAX_EVENT_KEYS = 50_000;

/**
 * Edit keys carry the whole message text (up to 4,000 characters), and every
 * one was kept for a minute. Long keys are stored as a short hash instead.
 */
export function eventKey(type: string, id: string): string {
  const key = `${type}:${id}`;
  return key.length <= 96
    ? key
    : `${type}#${createHash("sha256").update(key).digest("base64url").slice(0, 32)}`;
}

/** Mark a message as intentionally deleted by the bot (e.g. automod or purge). */
export function markMessageDeletedByBot(messageId: string): void {
  rememberDelete(messageId, Date.now());
}

function rememberDelete(messageId: string, at: number): void {
  handledDeleteIds.delete(messageId);
  handledDeleteIds.set(messageId, at);
  while (handledDeleteIds.size > MAX_EVENT_KEYS) {
    const oldest = handledDeleteIds.keys().next().value;
    if (oldest === undefined) break;
    handledDeleteIds.delete(oldest);
  }
}

/**
 * Returns true if this message deletion should be logged in the audit log.
 * Returns false if it was already handled by the bot or was already logged recently.
 */
export function shouldLogMessageDelete(messageId: string): boolean {
  const lastHandled = handledDeleteIds.get(messageId);
  const now = Date.now();
  if (lastHandled !== undefined && now - lastHandled < DELETE_DEDUPE_TTL_MS) {
    return false;
  }
  rememberDelete(messageId, now);
  return true;
}

/**
 * Returns true if this event was already processed within ttlMs.
 * Drops gateway retransmissions and duplicate deliveries.
 */
export function isDuplicateEvent(type: string, id: string, ttlMs = 60_000): boolean {
  const key = eventKey(type, id);
  const now = Date.now();
  const until = handledEventKeys.get(key);
  if (until !== undefined && now < until) {
    return true;
  }
  handledEventKeys.delete(key);
  handledEventKeys.set(key, now + ttlMs);
  while (handledEventKeys.size > MAX_EVENT_KEYS) {
    const oldest = handledEventKeys.keys().next().value;
    if (oldest === undefined) break;
    handledEventKeys.delete(oldest);
  }
  return false;
}

/** Event keys remembered right now (tests). */
export function trackedEventKeyCount(): number {
  return handledEventKeys.size;
}

/** Clear tracked IDs (used in tests). */
export function resetDeletedMessageTracker(): void {
  handledDeleteIds.clear();
  handledEventKeys.clear();
}

const sweepInterval = setInterval(() => {
  const now = Date.now();
  for (const [id, ts] of handledDeleteIds) {
    if (now - ts > DELETE_DEDUPE_TTL_MS) {
      handledDeleteIds.delete(id);
    }
  }
  // Each key keeps its own expiry, so a caller's longer ttlMs is honoured.
  for (const [key, until] of handledEventKeys) {
    if (now >= until) handledEventKeys.delete(key);
  }
}, 60_000);
sweepInterval.unref?.();
