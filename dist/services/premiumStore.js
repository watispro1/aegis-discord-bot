"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.memoryPremiumStore = memoryPremiumStore;
exports.mongoPremiumStore = mongoPremiumStore;
const premiumModels_1 = require("../database/premiumModels");
const copy = (e) => ({ ...e });
function memoryPremiumStore() {
    const rows = new Map();
    const events = new Map();
    return {
        events,
        async bySubscription(id) { const e = rows.get(id); return e ? copy(e) : null; },
        async forGuild(guildId) { return [...rows.values()].filter(e => e.guildId === guildId).map(copy); },
        async save(e) { rows.set(e.subscriptionId, copy(e)); },
        async hasEvent(id) { return events.has(id); },
        async recordEvent(id, type) { if (!events.has(id))
            events.set(id, type); },
    };
}
function toEntitlement(d) {
    const dt = (v) => (v instanceof Date ? v : v ? new Date(String(v)) : null);
    return {
        guildId: String(d.guildId),
        userId: d.userId ?? null,
        subscriptionId: String(d.subscriptionId),
        customerId: d.customerId ?? null,
        status: d.status,
        currentPeriodEnd: dt(d.currentPeriodEnd),
        pastDueSince: dt(d.pastDueSince),
        cancelAt: dt(d.cancelAt),
        lastEventAt: dt(d.lastEventAt) ?? new Date(0),
        createdAt: dt(d.createdAt) ?? new Date(0),
        updatedAt: dt(d.updatedAt) ?? new Date(0),
    };
}
/** Mongo-backed store. */
function mongoPremiumStore() {
    return {
        async bySubscription(id) {
            const d = await premiumModels_1.PremiumEntitlementModel.findOne({ subscriptionId: String(id) }).lean();
            return d ? toEntitlement(d) : null;
        },
        async forGuild(guildId) {
            const rows = await premiumModels_1.PremiumEntitlementModel.find({ guildId: String(guildId) }).sort({ updatedAt: -1 }).limit(20).lean();
            return rows.map(r => toEntitlement(r));
        },
        async save(e) {
            await premiumModels_1.PremiumEntitlementModel.updateOne({ subscriptionId: e.subscriptionId }, { $set: { ...e } }, { upsert: true });
        },
        async hasEvent(id) {
            return (await premiumModels_1.StripeEventModel.exists({ eventId: String(id) })) !== null;
        },
        async recordEvent(id, type, at) {
            await premiumModels_1.StripeEventModel.updateOne({ eventId: String(id) }, { $setOnInsert: { eventId: String(id), eventType: type, processedAt: at } }, { upsert: true });
        },
    };
}
