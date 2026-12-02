"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoAnnounceStore = exports.ANNOUNCE_LEASE_MS = void 0;
exports.memoryAnnounceStore = memoryAnnounceStore;
/** Where the last announced release per channel is kept, and the lease that keeps two processes from posting at once. */
const releaseAnnouncementModels_1 = require("../../database/releaseAnnouncementModels");
/** How long one announcement may hold the lease; it is released as soon as the post is saved. */
exports.ANNOUNCE_LEASE_MS = 5 * 60_000;
const str = (v) => (typeof v === "string" && v ? v : null);
/** MongoDB duplicate key: another process inserted the channel's record first. */
function isDuplicateKey(err) {
    return typeof err === "object" && err !== null && err.code === 11000;
}
exports.mongoAnnounceStore = {
    async get(channelId) {
        const doc = await releaseAnnouncementModels_1.ReleaseAnnouncementModel.findOne({ channelId }).lean();
        if (!doc || !str(doc.version))
            return null;
        return { version: str(doc.version), dashboardVersion: str(doc.dashboardVersion), messageId: str(doc.messageId) };
    },
    async save(channelId, record, at) {
        await releaseAnnouncementModels_1.ReleaseAnnouncementModel.updateOne({ channelId }, {
            $set: { version: record.version, dashboardVersion: record.dashboardVersion, messageId: record.messageId, announcedAt: at },
        }, { upsert: true });
    },
    async claim(channelId, owner, ms, now) {
        try {
            const doc = await releaseAnnouncementModels_1.ReleaseAnnouncementModel.findOneAndUpdate({ channelId, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: owner }] }, { $set: { leaseOwner: owner, leaseUntil: new Date(now.getTime() + ms) } }, { upsert: true, returnDocument: "after" }).lean();
            return doc !== null;
        }
        catch (err) {
            // The filter missed because another owner holds the lease, so the upsert hit the unique channelId.
            if (isDuplicateKey(err))
                return false;
            throw err;
        }
    },
    async release(channelId, owner) {
        await releaseAnnouncementModels_1.ReleaseAnnouncementModel.updateOne({ channelId, leaseOwner: owner }, { $set: { leaseOwner: null, leaseUntil: null } });
    },
};
/** In-memory store for tests, with the same lease rules as Mongo. */
function memoryAnnounceStore() {
    const rows = new Map();
    const leases = new Map();
    return {
        rows, leases,
        async get(channelId) { const r = rows.get(channelId); return r?.version ? { ...r } : null; },
        async save(channelId, record) { rows.set(channelId, { ...record }); },
        async claim(channelId, owner, ms, now) {
            const held = leases.get(channelId);
            if (held && held.owner !== owner && held.until > now.getTime())
                return false;
            leases.set(channelId, { owner, until: now.getTime() + ms });
            return true;
        },
        async release(channelId, owner) { if (leases.get(channelId)?.owner === owner)
            leases.delete(channelId); },
    };
}
