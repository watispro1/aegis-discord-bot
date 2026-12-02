"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.premiumStore = premiumStore;
exports.setPremiumStore = setPremiumStore;
exports.clearPremiumCache = clearPremiumCache;
exports.isPremium = isPremium;
exports.premiumLimit = premiumLimit;
exports.premiumSummary = premiumSummary;
exports.handleStripeEvent = handleStripeEvent;
exports.premiumLimitQuick = premiumLimitQuick;
exports.isPremiumQuick = isPremiumQuick;
/**
 * isPremium(guildId) and friends, plus handling a verified Stripe event.
 *
 * Answers are cached per server for PREMIUM_CACHE_MS; a webhook that changes a
 * server clears its entry at once. Any lookup error answers "not premium" for
 * that call (and is not cached), so a database blip never blocks anything free.
 */
const premium_1 = require("../config/premium");
const mongoose_1 = __importDefault(require("mongoose"));
const logger_1 = require("../utils/logger");
const premiumState_1 = require("./premiumState");
const premiumStore_1 = require("./premiumStore");
let store = null;
/** Set when a test or caller injected its own store; the default is Mongo. */
let injected = false;
const cache = new Map();
const MAX_CACHE = 5_000;
function premiumStore() {
    if (!store)
        store = (0, premiumStore_1.mongoPremiumStore)();
    return store;
}
/** Swap the store (tests) and forget every cached answer. */
function setPremiumStore(next) {
    store = next;
    injected = next !== null;
    cache.clear();
}
function clearPremiumCache(guildId) {
    if (guildId)
        cache.delete(guildId);
    else
        cache.clear();
}
/** Whether a server has Premium right now (cached briefly). */
async function isPremium(guildId, nowMs = Date.now()) {
    if (!guildId || !/^\d{17,20}$/.test(guildId))
        return false;
    // The default (Mongo) store with no connection: answer free at once instead of waiting on mongoose's buffer.
    if (!injected && mongoose_1.default.connection.readyState !== 1)
        return false;
    const hit = cache.get(guildId);
    if (hit && nowMs - hit.at < premium_1.PREMIUM_CACHE_MS)
        return hit.premium;
    try {
        const rows = await premiumStore().forGuild(guildId);
        const now = new Date(nowMs);
        const premium = rows.some(r => (0, premiumState_1.entitlementActive)(r, now));
        if (cache.size >= MAX_CACHE)
            cache.clear();
        cache.set(guildId, { premium, at: nowMs });
        return premium;
    }
    catch (err) {
        logger_1.logger.warn(`Premium lookup failed for ${guildId}: ${err instanceof Error ? err.message : String(err)}`);
        return false;
    }
}
/** The cap for one limit in this server. */
async function premiumLimit(guildId, key) {
    return (0, premium_1.limitValue)(key, await isPremium(guildId));
}
/** Status for display (dashboard, /premium). Uncached, so it reflects a checkout that just finished. */
async function premiumSummary(guildId, nowMs = Date.now()) {
    const rows = await premiumStore().forGuild(guildId);
    const now = new Date(nowMs);
    return { premium: rows.some(r => (0, premiumState_1.entitlementActive)(r, now)), entitlement: (0, premiumState_1.primaryEntitlement)(rows, now) };
}
/**
 * Apply one verified Stripe event. Idempotent by event ID: a redelivery returns
 * "duplicate" without touching anything. The event is recorded only after it
 * was applied, so a failure part-way lets Stripe's retry try again.
 */
async function handleStripeEvent(event, s = premiumStore(), nowMs = Date.now()) {
    if (await s.hasEvent(event.eventId))
        return { outcome: "duplicate" };
    const subId = (0, premiumState_1.subscriptionIdOf)(event);
    const existing = subId ? await s.bySubscription(subId) : null;
    const now = new Date(nowMs);
    const t = (0, premiumState_1.applyStripeEvent)(existing, event, now);
    if (t.kind === "ignore") {
        await s.recordEvent(event.eventId, event.eventType, now);
        return { outcome: "ignored", reason: t.reason };
    }
    await s.save(t.entitlement);
    await s.recordEvent(event.eventId, event.eventType, now);
    clearPremiumCache(t.entitlement.guildId);
    return { outcome: "applied", guildId: t.entitlement.guildId };
}
/** premiumLimit bounded in time like isPremiumQuick, for text in a reply that can't wait. Slow means the free cap. */
async function premiumLimitQuick(guildId, key, timeoutMs = 750) {
    return (0, premium_1.limitValue)(key, await isPremiumQuick(guildId, timeoutMs));
}
/** isPremium bounded in time, for replies that must go out within Discord's 3 seconds. Slow means "no" for this reply. */
async function isPremiumQuick(guildId, timeoutMs = 750) {
    let timer;
    const timeout = new Promise(resolve => { timer = setTimeout(() => resolve(false), timeoutMs); });
    try {
        return await Promise.race([isPremium(guildId), timeout]);
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
