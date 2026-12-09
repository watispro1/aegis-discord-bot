/**
 * isPremium(guildId) and friends, plus handling a verified Stripe event.
 *
 * Answers are cached per server for PREMIUM_CACHE_MS; a webhook that changes a
 * server clears its entry at once. Any lookup error answers "not premium" for
 * that call (and is not cached), so a database blip never blocks anything free.
 */
import { PREMIUM_CACHE_MS, limitValue, type PremiumLimitKey } from "../config/premium";
import mongoose from "mongoose";
import { logger } from "../utils/logger";
import { applyStripeEvent, entitlementActive, primaryEntitlement, subscriptionIdOf, type Entitlement, type StripeEvent } from "./premiumState";
import { mongoPremiumStore, type PremiumStore } from "./premiumStore";
import { serializeByKey } from "../utils/keyedQueue";

let store: PremiumStore | null = null;
/** Set when a test or caller injected its own store; the default is Mongo. */
let injected = false;
const cache = new Map<string, { premium: boolean; at: number }>();
const MAX_CACHE = 5_000;
/**
 * Bumped whenever cached answers are cleared. A lookup that started before a
 * clear (a Stripe webhook that just turned Premium on or off) does not store
 * its now-stale answer, which used to keep the old state for PREMIUM_CACHE_MS.
 */
let generation = 0;
/** One store read per server at a time; concurrent misses share it. */
const inflight = new Map<string, Promise<boolean>>();

export function premiumStore(): PremiumStore {
  if (!store) store = mongoPremiumStore();
  return store;
}

/** Swap the store (tests) and forget every cached answer. */
export function setPremiumStore(next: PremiumStore | null): void {
  store = next;
  injected = next !== null;
  clearPremiumCache();
}

export function clearPremiumCache(guildId?: string): void {
  generation++;
  if (guildId) {
    cache.delete(guildId);
    inflight.delete(guildId);
  } else {
    cache.clear();
    inflight.clear();
  }
}

/** Whether a server has Premium right now (cached briefly). */
export async function isPremium(guildId: string | null | undefined, nowMs = Date.now()): Promise<boolean> {
  if (!guildId || !/^\d{17,20}$/.test(guildId)) return false;
  // The default (Mongo) store with no connection: answer free at once instead of waiting on mongoose's buffer.
  if (!injected && mongoose.connection.readyState !== 1) return false;
  const hit = cache.get(guildId);
  if (hit && nowMs - hit.at < PREMIUM_CACHE_MS) return hit.premium;
  const pending = inflight.get(guildId);
  if (pending) return pending;
  const startedAt = generation;
  // Started on a microtask so the finally below never runs before `lookup` is assigned.
  const lookup: Promise<boolean> = Promise.resolve().then(async () => {
    try {
      const rows = await premiumStore().forGuild(guildId);
      const now = new Date(nowMs);
      const premium = rows.some(r => entitlementActive(r, now));
      if (generation === startedAt) {
        if (cache.size >= MAX_CACHE) cache.clear();
        cache.set(guildId, { premium, at: nowMs });
      }
      return premium;
    } catch (err) {
      logger.warn(`Premium lookup failed for ${guildId}: ${err instanceof Error ? err.message : String(err)}`);
      return false;
    } finally {
      if (inflight.get(guildId) === lookup) inflight.delete(guildId);
    }
  });
  inflight.set(guildId, lookup);
  return lookup;
}

/** The cap for one limit in this server. */
export async function premiumLimit(guildId: string | null | undefined, key: PremiumLimitKey): Promise<number> {
  return limitValue(key, await isPremium(guildId));
}

export interface PremiumSummary {
  premium: boolean;
  entitlement: Entitlement | null;
}

/** Status for display (dashboard, /premium). Uncached, so it reflects a checkout that just finished. */
export async function premiumSummary(guildId: string, nowMs = Date.now()): Promise<PremiumSummary> {
  const rows = await premiumStore().forGuild(guildId);
  const now = new Date(nowMs);
  return { premium: rows.some(r => entitlementActive(r, now)), entitlement: primaryEntitlement(rows, now) };
}

export type EventOutcome = "duplicate" | "applied" | "ignored";

/**
 * Apply one verified Stripe event. Idempotent by event ID: the event is claimed
 * first by inserting it on the unique eventId index, and a duplicate-key answer
 * means "duplicate" (a redelivery, or a concurrent delivery of the same event),
 * so two deliveries can never both apply it. If applying fails, the claim is
 * released so Stripe's retry is applied.
 */
export async function handleStripeEvent(event: StripeEvent, s: PremiumStore = premiumStore(), nowMs = Date.now()): Promise<{ outcome: EventOutcome; reason?: string; guildId?: string }> {
  const now = new Date(nowMs);
  // Events for one subscription are applied one at a time: each reads the stored
  // entitlement, so two at once (Stripe sends them in parallel) could otherwise
  // both start from the same copy and the slower save would undo the other.
  const subKey = subscriptionIdOf(event) ?? event.eventId;
  let result!: { outcome: EventOutcome; reason?: string; guildId?: string };
  await serializeByKey(`stripe:${subKey}`, async () => { result = await applyOneStripeEvent(event, s, now); });
  return result;
}

async function applyOneStripeEvent(event: StripeEvent, s: PremiumStore, now: Date): Promise<{ outcome: EventOutcome; reason?: string; guildId?: string }> {
  if (!(await s.claimEvent(event.eventId, event.eventType, now))) return { outcome: "duplicate" };
  try {
    const subId = subscriptionIdOf(event);
    const existing = subId ? await s.bySubscription(subId) : null;
    const t = applyStripeEvent(existing, event, now);
    if (t.kind === "ignore") return { outcome: "ignored", reason: t.reason };
    await s.save(t.entitlement);
    clearPremiumCache(t.entitlement.guildId);
    // An entitlement moved to another server: the old one loses Premium now, not after the cache expires.
    if (existing?.guildId && existing.guildId !== t.entitlement.guildId) clearPremiumCache(existing.guildId);
    return { outcome: "applied", guildId: t.entitlement.guildId };
  } catch (err) {
    await s.releaseEvent(event.eventId).catch(releaseErr => {
      logger.warn(`Stripe event ${event.eventId}: could not release the claim after a failure: ${releaseErr instanceof Error ? releaseErr.message : String(releaseErr)}`);
    });
    throw err;
  }
}

/** premiumLimit bounded in time like isPremiumQuick, for text in a reply that can't wait. Slow means the free cap. */
export async function premiumLimitQuick(guildId: string | null | undefined, key: PremiumLimitKey, timeoutMs = 750): Promise<number> {
  return limitValue(key, await isPremiumQuick(guildId, timeoutMs));
}

/** isPremium bounded in time, for replies that must go out within Discord's 3 seconds. Slow means "no" for this reply. */
export async function isPremiumQuick(guildId: string | null | undefined, timeoutMs = 750): Promise<boolean> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<boolean>(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
  try {
    return await Promise.race([isPremium(guildId), timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
