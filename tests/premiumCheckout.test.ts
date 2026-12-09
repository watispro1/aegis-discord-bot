import test from "node:test";
import assert from "node:assert/strict";
import { applyStripeEvent, entitlementActive, PREMIUM_STATUSES, type Entitlement, type StripeEvent } from "../src/services/premiumState";
import { memoryPremiumStore } from "../src/services/premiumStore";
import { handleStripeEvent, isPremium, setPremiumStore } from "../src/services/premium";
import { premiumStatusLine } from "../src/commands/general/premium";

const GUILD = "123456789012345678";
const USER = "223456789012345678";
const SUB = "sub_1CHECKOUT01234567890abcd";
const CTM = "cus_1CHECKOUT01234567890abcd";
const T0 = 1_765_756_800;
const NOW = new Date(T0 * 1000);
let seq = 0;
const evtId = () => `evt_1CHECKOUT0123456789${String(++seq).padStart(5, "0")}`;

function checkout(type: string, atSec: number, extra: Record<string, unknown> = {}): StripeEvent {
  return {
    eventId: evtId(),
    eventType: type,
    occurredAt: new Date(atSec * 1000),
    data: { id: "cs_test_1", object: "checkout.session", mode: "subscription", subscription: SUB, customer: CTM, client_reference_id: GUILD, metadata: { guildId: GUILD, userId: USER }, ...extra },
  };
}

function subEvent(status: string, atSec: number): StripeEvent {
  return {
    eventId: evtId(),
    eventType: "customer.subscription.updated",
    occurredAt: new Date(atSec * 1000),
    data: { id: SUB, customer: CTM, status, current_period_end: atSec + 30 * 86400, metadata: { guildId: GUILD, userId: USER } },
  };
}

function apply(existing: Entitlement | null, event: StripeEvent): Entitlement {
  const t = applyStripeEvent(existing, event, NOW);
  assert.equal(t.kind, "apply", JSON.stringify(t));
  return (t as { entitlement: Entitlement }).entitlement;
}

test("checkout.session.completed activates only when paid or no_payment_required", () => {
  for (const ps of ["paid", "no_payment_required"]) {
    const e = apply(null, checkout("checkout.session.completed", T0, { payment_status: ps }));
    assert.equal(e.status, "active", ps);
    assert.equal(entitlementActive(e, NOW), true, ps);
  }
  for (const ps of ["unpaid", undefined, "bogus"]) {
    const e = apply(null, checkout("checkout.session.completed", T0, ps === undefined ? {} : { payment_status: ps }));
    assert.equal(e.status, "incomplete", String(ps));
    assert.equal(e.guildId, GUILD, "the guild is still attributed");
    assert.equal(entitlementActive(e, NOW), false, String(ps));
  }
});

test("an unpaid checkout never downgrades a status a subscription event already set", () => {
  const active = apply(null, subEvent("active", T0));
  const e = apply(active, checkout("checkout.session.completed", T0 + 1, { payment_status: "unpaid" }));
  assert.equal(e.status, "active");
});

test("async_payment_succeeded turns an unpaid checkout on; async_payment_failed keeps it off", () => {
  const pending = apply(null, checkout("checkout.session.completed", T0, { payment_status: "unpaid" }));
  const ok = apply(pending, checkout("checkout.session.async_payment_succeeded", T0 + 60, { payment_status: "paid" }));
  assert.equal(ok.status, "active");
  assert.equal(entitlementActive(ok, NOW), true);

  const failed = apply(pending, checkout("checkout.session.async_payment_failed", T0 + 60, { payment_status: "unpaid" }));
  assert.equal(failed.status, "incomplete");
  assert.equal(entitlementActive(failed, NOW), false);

  // A failed async payment on a record Stripe already canceled stays canceled.
  const canceled = apply(null, subEvent("canceled", T0));
  assert.equal(apply(canceled, checkout("checkout.session.async_payment_failed", T0 + 60)).status, "canceled");
});

test("subscription status incomplete is recorded as not active instead of being dropped", () => {
  assert.ok((PREMIUM_STATUSES as readonly string[]).includes("incomplete"));
  const e = apply(null, subEvent("incomplete", T0));
  assert.equal(e.status, "incomplete");
  assert.equal(entitlementActive(e, NOW), false);
  // incomplete_expired still maps to canceled; the paid invoice then the active update turn it on.
  assert.equal(apply(e, subEvent("incomplete_expired", T0 + 10)).status, "canceled");
  const paid = apply(e, { ...subEvent("active", T0 + 20), eventType: "invoice.payment_succeeded", data: { subscription: SUB, customer: CTM, lines: { data: [{ period: { end: T0 + 30 * 86400 } }] } } });
  assert.equal(paid.status, "active");
});

test("handleStripeEvent: a delayed-payment checkout grants Premium only once the payment clears", async () => {
  const store = memoryPremiumStore();
  setPremiumStore(store);
  try {
    const nowMs = NOW.getTime();
    assert.equal((await handleStripeEvent(checkout("checkout.session.completed", T0, { payment_status: "unpaid" }), store, nowMs)).outcome, "applied");
    assert.equal(await isPremium(GUILD, nowMs), false);
    assert.equal((await handleStripeEvent(checkout("checkout.session.async_payment_succeeded", T0 + 60, { payment_status: "paid" }), store, nowMs)).outcome, "applied");
    assert.equal(await isPremium(GUILD, nowMs + 1), true);
  } finally {
    setPremiumStore(null);
  }
});

test("/premium explains a pending payment", () => {
  const e = apply(null, checkout("checkout.session.completed", T0, { payment_status: "unpaid" }));
  assert.match(premiumStatusLine({ premium: false, entitlement: e }), /hasn't cleared yet/);
});

/* Webhook idempotency: claim first on the unique index */

test("handleStripeEvent claims the event first: concurrent deliveries apply it once", async () => {
  const store = memoryPremiumStore();
  let saves = 0;
  const counting = { ...store, save: async (x: Entitlement) => { saves++; await new Promise(r => setTimeout(r, 5)); return store.save(x); } };
  const e = subEvent("active", T0);
  const outcomes = (await Promise.all([handleStripeEvent(e, counting), handleStripeEvent(e, counting)])).map(r => r.outcome).sort();
  assert.deepEqual(outcomes, ["applied", "duplicate"]);
  assert.equal(saves, 1);
});

test("handleStripeEvent releases its claim when applying fails, so the retry is applied", async () => {
  const store = memoryPremiumStore();
  let fail = true;
  const flaky = { ...store, save: async (x: Entitlement) => { if (fail) throw new Error("write failed"); return store.save(x); } };
  const e = subEvent("active", T0);
  await assert.rejects(handleStripeEvent(e, flaky), /write failed/);
  assert.equal(store.events.has(e.eventId), false, "claim released");
  fail = false;
  assert.equal((await handleStripeEvent(e, flaky)).outcome, "applied");
  assert.equal((await handleStripeEvent(e, flaky)).outcome, "duplicate");
});

test("mongo store: claimEvent inserts, and a duplicate-key error means already claimed", async () => {
  const { StripeEventModel } = await import("../src/database/premiumModels");
  const { mongoPremiumStore, isDuplicateKeyError } = await import("../src/services/premiumStore");
  const model = StripeEventModel as unknown as { create: unknown; deleteOne: unknown };
  const original = { create: model.create, deleteOne: model.deleteOne };
  const inserted: string[] = [];
  const deleted: unknown[] = [];
  try {
    model.create = async (doc: { eventId: string }) => {
      if (inserted.includes(doc.eventId)) throw Object.assign(new Error("E11000 duplicate key error"), { code: 11000 });
      if (doc.eventId === "evt_broken") throw new Error("connection lost");
      inserted.push(doc.eventId);
      return doc;
    };
    model.deleteOne = async (filter: unknown) => { deleted.push(filter); return { deletedCount: 1 }; };
    const s = mongoPremiumStore();
    assert.equal(await s.claimEvent("evt_1", "customer.subscription.updated", NOW), true);
    assert.equal(await s.claimEvent("evt_1", "customer.subscription.updated", NOW), false);
    await assert.rejects(s.claimEvent("evt_broken", "x.y", NOW), /connection lost/, "other errors are not read as duplicates");
    await s.releaseEvent("evt_1");
    assert.deepEqual(deleted, [{ eventId: "evt_1" }]);
  } finally {
    model.create = original.create;
    model.deleteOne = original.deleteOne;
  }
  assert.equal(isDuplicateKeyError({ code: 11000 }), true);
  assert.equal(isDuplicateKeyError(new Error("x")), false);
});
