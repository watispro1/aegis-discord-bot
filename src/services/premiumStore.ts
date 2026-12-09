/**
 * Where Premium entitlements and handled Stripe event IDs live. Production uses
 * Mongo; tests and a database-less dev run use the in-memory store.
 */
import type { Entitlement } from "./premiumState";
import { StripeEventModel, PremiumEntitlementModel } from "../database/premiumModels";

export interface PremiumStore {
  bySubscription(subscriptionId: string): Promise<Entitlement | null>;
  forGuild(guildId: string): Promise<Entitlement[]>;
  /** Insert or replace by subscriptionId. */
  save(e: Entitlement): Promise<void>;
  hasEvent(eventId: string): Promise<boolean>;
  /** Record an event as handled. A second call for the same ID is harmless. */
  recordEvent(eventId: string, eventType: string, at: Date): Promise<void>;
  /**
   * Claim an event before applying it: true when this call inserted it, false when
   * it was already there (a redelivery, or a concurrent delivery of the same event).
   * Atomic on the unique eventId index, so two deliveries can't both apply it.
   */
  claimEvent(eventId: string, eventType: string, at: Date): Promise<boolean>;
  /** Give a claim back after a failed apply, so Stripe's retry is applied. */
  releaseEvent(eventId: string): Promise<void>;
}

/** Mongo's duplicate-key error, raised when an insert hits a unique index. */
export function isDuplicateKeyError(err: unknown): boolean {
  return Boolean(err && typeof err === "object" && (err as { code?: unknown }).code === 11000);
}

const copy = (e: Entitlement): Entitlement => ({ ...e });

export function memoryPremiumStore(): PremiumStore & { events: Map<string, string> } {
  const rows = new Map<string, Entitlement>();
  const events = new Map<string, string>();
  return {
    events,
    async bySubscription(id) { const e = rows.get(id); return e ? copy(e) : null; },
    async forGuild(guildId) { return [...rows.values()].filter(e => e.guildId === guildId).map(copy); },
    async save(e) { rows.set(e.subscriptionId, copy(e)); },
    async hasEvent(id) { return events.has(id); },
    async recordEvent(id, type) { if (!events.has(id)) events.set(id, type); },
    async claimEvent(id, type) { if (events.has(id)) return false; events.set(id, type); return true; },
    async releaseEvent(id) { events.delete(id); },
  };
}

type Lean = Record<string, unknown>;

function toEntitlement(d: Lean): Entitlement {
  const dt = (v: unknown) => (v instanceof Date ? v : v ? new Date(String(v)) : null);
  return {
    guildId: String(d.guildId),
    userId: (d.userId as string | null) ?? null,
    subscriptionId: String(d.subscriptionId),
    customerId: (d.customerId as string | null) ?? null,
    status: d.status as Entitlement["status"],
    currentPeriodEnd: dt(d.currentPeriodEnd),
    pastDueSince: dt(d.pastDueSince),
    cancelAt: dt(d.cancelAt),
    lastEventAt: dt(d.lastEventAt) ?? new Date(0),
    createdAt: dt(d.createdAt) ?? new Date(0),
    updatedAt: dt(d.updatedAt) ?? new Date(0),
  };
}

/** Mongo-backed store. */
export function mongoPremiumStore(): PremiumStore {
  return {
    async bySubscription(id) {
      const d = await PremiumEntitlementModel.findOne({ subscriptionId: String(id) }).lean();
      return d ? toEntitlement(d as Lean) : null;
    },
    async forGuild(guildId) {
      const rows = await PremiumEntitlementModel.find({ guildId: String(guildId) }).sort({ updatedAt: -1 }).limit(20).lean();
      return rows.map(r => toEntitlement(r as Lean));
    },
    async save(e) {
      await PremiumEntitlementModel.updateOne({ subscriptionId: e.subscriptionId }, { $set: { ...e } }, { upsert: true });
    },
    async hasEvent(id) {
      return (await StripeEventModel.exists({ eventId: String(id) })) !== null;
    },
    async recordEvent(id, type, at) {
      await StripeEventModel.updateOne({ eventId: String(id) }, { $setOnInsert: { eventId: String(id), eventType: type, processedAt: at } }, { upsert: true });
    },
    async claimEvent(id, type, at) {
      try {
        await StripeEventModel.create({ eventId: String(id), eventType: type, processedAt: at });
        return true;
      } catch (err) {
        if (isDuplicateKeyError(err)) return false;
        throw err;
      }
    },
    async releaseEvent(id) {
      await StripeEventModel.deleteOne({ eventId: String(id) });
    },
  };
}
