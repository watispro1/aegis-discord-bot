/**
 * Premium entitlements and how Stripe webhook events change them. Pure: no
 * database, no clock, so every transition is unit-tested.
 *
 * One entitlement per Stripe subscription, attributed to a server through the
 * checkout session or subscription metadata {guildId, userId}. A server has Premium
 * while any of its entitlements is active (see entitlementActive).
 */
import { PREMIUM_GRACE_DAYS } from "../config/premium";

/**
 * `incomplete`: the first payment has not cleared yet (a checkout paid by a delayed
 * method such as a bank debit, or a subscription whose first invoice needs action).
 * It never grants Premium; the guild attribution is kept so the payment landing can
 * turn it on.
 */
export const PREMIUM_STATUSES = ["active", "trialing", "past_due", "paused", "canceled", "incomplete"] as const;
export type PremiumStatus = (typeof PREMIUM_STATUSES)[number];

export interface Entitlement {
  guildId: string;
  /** Who started the checkout; only they may open the Stripe customer portal from Thalor. */
  userId: string | null;
  subscriptionId: string;
  customerId: string | null;
  status: PremiumStatus;
  currentPeriodEnd: Date | null;
  /** When the subscription first went past_due in its current run; starts the grace period. */
  pastDueSince: Date | null;
  /** A cancellation scheduled for the end of the period. */
  cancelAt: Date | null;
  /** occurred_at of the newest event applied; older events arriving late are ignored. */
  lastEventAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface StripeEvent {
  eventId: string;
  eventType: string;
  occurredAt: Date;
  data: Record<string, unknown>;
}

const SNOWFLAKE = /^\d{17,20}$/;
const EVENT_ID = /^evt_[A-Za-z0-9]+$/;
const SUB_ID = /^sub_[A-Za-z0-9]+$/;
const CUSTOMER_ID = /^cus_[A-Za-z0-9]+$/;

export const SUBSCRIPTION_EVENTS = new Set([
  "customer.subscription.created",
  "customer.subscription.updated",
  "customer.subscription.deleted",
  "customer.subscription.paused",
  "customer.subscription.resumed",
]);

export const CHECKOUT_EVENTS = new Set([
  "checkout.session.completed",
  "checkout.session.async_payment_succeeded",
  "checkout.session.async_payment_failed",
]);

export const HANDLED_EVENTS = new Set([
  ...SUBSCRIPTION_EVENTS,
  ...CHECKOUT_EVENTS,
  "invoice.payment_succeeded",
  "invoice.payment_failed",
]);

function obj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function dateFromSeconds(v: unknown): Date | null {
  if (typeof v === "number" && Number.isFinite(v) && v > 0) {
    return new Date(v * 1000);
  }
  if (typeof v === "string" && /^\d+$/.test(v)) {
    return new Date(Number(v) * 1000);
  }
  if (typeof v === "string") {
    const d = new Date(v);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  return null;
}

function pick(v: unknown, re: RegExp): string | null {
  return typeof v === "string" && re.test(v) ? v : null;
}

/** The webhook envelope, or null when it is not a Stripe event. */
export function parseStripeEvent(json: unknown): StripeEvent | null {
  const o = obj(json);
  if (!o) return null;
  const eventId = pick(o.id, EVENT_ID);
  const eventType = typeof o.type === "string" && /^[a-z_]+\.[a-z_]+(?:\.[a-z_]+)?$/.test(o.type) ? o.type : null;
  const occurredAt = dateFromSeconds(o.created);
  const dataObj = obj(o.data);
  const data = obj(dataObj?.object);
  if (!eventId || !eventType || !occurredAt || !data) return null;
  return { eventId, eventType, occurredAt, data };
}

/**
 * An invoice's subscription details. Stripe API versions from 2025-03-31 (basil),
 * including the account's 2026-11-18, moved `invoice.subscription` and the
 * subscription's metadata to `invoice.parent.subscription_details`; older
 * versions keep them at the top level. Both shapes are read.
 */
function invoiceSubscriptionDetails(data: Record<string, unknown>): Record<string, unknown> | null {
  return obj(obj(data.parent)?.subscription_details);
}

/**
 * A subscription's current period end. From API version 2025-03-31 (basil) on it is
 * on each subscription item (`items.data[].current_period_end`), not the
 * subscription; older versions have it at the top level. The latest item end wins.
 */
export function subscriptionPeriodEnd(data: Record<string, unknown>): Date | null {
  const top = dateFromSeconds(data.current_period_end);
  if (top) return top;
  const items = obj(data.items);
  const list = Array.isArray(items?.data) ? (items!.data as unknown[]) : [];
  let best: Date | null = null;
  for (const it of list) {
    const end = dateFromSeconds(obj(it)?.current_period_end);
    if (end && (!best || end.getTime() > best.getTime())) best = end;
  }
  return best;
}

/** The guild and buyer from metadata or client_reference_id. */
export function metadataOf(data: Record<string, unknown>): { guildId: string | null; userId: string | null } {
  const meta = obj(data.metadata);
  // An invoice's own metadata is usually empty; the subscription's sits under parent.subscription_details.
  const subMeta = obj(invoiceSubscriptionDetails(data)?.metadata);
  const guildFromMeta = pick(meta?.guildId, SNOWFLAKE) ?? pick(subMeta?.guildId, SNOWFLAKE);
  const guildFromRef = pick(data.client_reference_id, SNOWFLAKE);
  const userFromMeta = pick(meta?.userId, SNOWFLAKE) ?? pick(subMeta?.userId, SNOWFLAKE);
  return {
    guildId: guildFromMeta ?? guildFromRef,
    userId: userFromMeta,
  };
}

function statusOf(v: unknown): PremiumStatus | null {
  if (typeof v !== "string") return null;
  const val = v.toLowerCase();
  if (val === "active") return "active";
  if (val === "trialing") return "trialing";
  if (val === "past_due") return "past_due";
  if (val === "paused") return "paused";
  if (val === "incomplete") return "incomplete";
  if (val === "canceled" || val === "unpaid" || val === "incomplete_expired") return "canceled";
  return null;
}

/** The subscription a webhook is about, or null when it is not one we track. */
export function subscriptionIdOf(event: StripeEvent): string | null {
  if (SUBSCRIPTION_EVENTS.has(event.eventType)) {
    return pick(event.data.id, SUB_ID) ?? pick(event.data.subscription, SUB_ID);
  }
  if (CHECKOUT_EVENTS.has(event.eventType)) {
    return pick(event.data.subscription, SUB_ID);
  }
  if (event.eventType === "invoice.payment_succeeded" || event.eventType === "invoice.payment_failed") {
    return pick(event.data.subscription, SUB_ID) ?? pick(invoiceSubscriptionDetails(event.data)?.subscription, SUB_ID);
  }
  return null;
}

/** Checkout payment states that mean the money is in (or none is owed, e.g. a free trial). */
const CHECKOUT_PAID = new Set(["paid", "no_payment_required"]);

/**
 * What a checkout event does to the status. A completed checkout turns Premium on
 * only when its payment_status is paid or no_payment_required; an `unpaid` one (a
 * delayed payment method) is recorded as incomplete until
 * checkout.session.async_payment_succeeded. A failed async payment leaves it
 * incomplete (or canceled, if Stripe already said so). A status a subscription
 * event already set is never changed by an unpaid checkout.
 */
function checkoutStatus(existing: Entitlement | null, eventType: string, paymentStatus: unknown): PremiumStatus {
  const paid = typeof paymentStatus === "string" && CHECKOUT_PAID.has(paymentStatus);
  if (eventType === "checkout.session.async_payment_succeeded") return "active";
  if (eventType === "checkout.session.async_payment_failed") return existing?.status === "canceled" ? "canceled" : "incomplete";
  if (paid) return existing?.status === "trialing" ? "trialing" : "active";
  return existing?.status ?? "incomplete";
}

export type Transition =
  | { kind: "apply"; entitlement: Entitlement }
  | { kind: "ignore"; reason: "unhandled" | "no-subscription" | "no-guild" | "stale" | "bad-status" };

/**
 * What one event does to the entitlement it is about. `existing` is the stored
 * entitlement for the same subscription, if any.
 */
export function applyStripeEvent(existing: Entitlement | null, event: StripeEvent, now: Date): Transition {
  if (!HANDLED_EVENTS.has(event.eventType)) return { kind: "ignore", reason: "unhandled" };
  const subscriptionId = subscriptionIdOf(event);
  if (!subscriptionId) return { kind: "ignore", reason: "no-subscription" };
  if (existing && existing.lastEventAt.getTime() > event.occurredAt.getTime()) return { kind: "ignore", reason: "stale" };

  const d = event.data;
  const meta = metadataOf(d);
  // The guild is fixed by the first event that names it; later metadata edits can't move Premium.
  const guildId = existing?.guildId ?? meta.guildId;
  if (!guildId) return { kind: "ignore", reason: "no-guild" };
  const customerId = pick(d.customer, CUSTOMER_ID) ?? existing?.customerId ?? null;
  const base = {
    guildId,
    userId: existing?.userId ?? meta.userId,
    subscriptionId,
    customerId,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    lastEventAt: event.occurredAt,
  };

  if (CHECKOUT_EVENTS.has(event.eventType)) {
    const status = checkoutStatus(existing, event.eventType, d.payment_status);
    return {
      kind: "apply",
      entitlement: {
        ...base,
        status,
        currentPeriodEnd: existing?.currentPeriodEnd ?? null,
        pastDueSince: status === "past_due" ? (existing?.pastDueSince ?? null) : null,
        cancelAt: existing?.cancelAt ?? null,
      },
    };
  }

  if (event.eventType === "invoice.payment_succeeded") {
    const prior = existing?.status ?? "active";
    const status: PremiumStatus = prior === "past_due" || prior === "incomplete" ? "active" : prior;
    const lines = obj(d.lines);
    const lineData = Array.isArray(lines?.data) ? (lines!.data as Array<Record<string, unknown>>) : [];
    const firstPeriod = obj(lineData[0]?.period);
    const periodEnd = dateFromSeconds(firstPeriod?.end) ?? existing?.currentPeriodEnd ?? null;
    return {
      kind: "apply",
      entitlement: {
        ...base,
        status,
        currentPeriodEnd: periodEnd,
        pastDueSince: null,
        cancelAt: existing?.cancelAt ?? null,
      },
    };
  }

  if (event.eventType === "invoice.payment_failed") {
    return {
      kind: "apply",
      entitlement: {
        ...base,
        status: "past_due",
        currentPeriodEnd: existing?.currentPeriodEnd ?? null,
        pastDueSince: existing?.pastDueSince ?? event.occurredAt,
        cancelAt: existing?.cancelAt ?? null,
      },
    };
  }

  const status = statusOf(d.status);
  if (!status) return { kind: "ignore", reason: "bad-status" };
  // Stripe never moves a subscription back to incomplete: it is only the first
  // state. A late customer.subscription.created (same second as the update that
  // activated it, or redelivered) must not switch a paid server's Premium off.
  if (status === "incomplete" && existing && existing.status !== "incomplete") return { kind: "ignore", reason: "stale" };
  const periodEnd = status === "canceled" ? null : (subscriptionPeriodEnd(d) ?? (status === "paused" ? null : existing?.currentPeriodEnd ?? null));
  const cancelAt = dateFromSeconds(d.cancel_at) ?? (d.cancel_at_period_end ? periodEnd : null);

  return {
    kind: "apply",
    entitlement: {
      ...base,
      status,
      currentPeriodEnd: periodEnd,
      pastDueSince: status === "past_due" ? (existing?.status === "past_due" ? existing.pastDueSince : null) ?? event.occurredAt : null,
      cancelAt: status === "canceled" ? null : cancelAt,
    },
  };
}

const DAY_MS = 86_400_000;

/**
 * Whether an entitlement grants Premium right now.
 * - active / trialing: yes, until PREMIUM_GRACE_DAYS after the period end.
 * - past_due: yes for PREMIUM_GRACE_DAYS after it first went past due.
 * - paused / canceled / incomplete: no.
 */
export function entitlementActive(e: Entitlement, now: Date, graceDays = PREMIUM_GRACE_DAYS): boolean {
  const grace = graceDays * DAY_MS;
  const t = now.getTime();
  if (e.status === "active" || e.status === "trialing") {
    return !e.currentPeriodEnd || t < e.currentPeriodEnd.getTime() + grace;
  }
  if (e.status === "past_due") {
    const since = e.pastDueSince ?? e.lastEventAt;
    return t < since.getTime() + grace;
  }
  return false;
}

/** The entitlement that best describes a server: an active one first, else the newest. */
export function primaryEntitlement(rows: Entitlement[], now: Date): Entitlement | null {
  if (rows.length === 0) return null;
  const active = rows.filter(r => entitlementActive(r, now));
  const pool = active.length ? active : rows;
  return pool.slice().sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())[0];
}

/** When a past_due server loses Premium, or null when it is not in grace. */
export function graceEndsAt(e: Entitlement, graceDays = PREMIUM_GRACE_DAYS): Date | null {
  if (e.status !== "past_due") return null;
  return new Date((e.pastDueSince ?? e.lastEventAt).getTime() + graceDays * DAY_MS);
}
