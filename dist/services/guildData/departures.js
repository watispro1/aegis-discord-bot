"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoPendingPurges = exports.PURGE_RETRY_MS = exports.GUILD_PURGE_GRACE_DAYS = void 0;
exports.leavePurgeAt = leavePurgeAt;
exports.purgeOnRequest = purgeOnRequest;
exports.queueMissingGuilds = queueMissingGuilds;
exports.runDuePurges = runDuePurges;
/**
 * When a server's data is deleted.
 *
 * Leaving a server starts a grace period instead of deleting at once, so an
 * accidental kick or a quick re-invite keeps the server's setup; adding Aegis
 * back before it ends cancels the deletion. An owner's request deletes at
 * once and is only queued here when that first run did not finish.
 */
const guildPurgeModels_1 = require("../../database/guildPurgeModels");
const purge_1 = require("./purge");
exports.GUILD_PURGE_GRACE_DAYS = 14;
const DAY_MS = 86_400_000;
/** Wait before retrying a deletion that failed part way. */
exports.PURGE_RETRY_MS = 60 * 60_000;
const DUE_BATCH = 25;
exports.mongoPendingPurges = {
    async scheduleLeave(guildId, purgeAfter) {
        await guildPurgeModels_1.GuildPurgeModel.updateOne({ guildId }, { $setOnInsert: { guildId, reason: "left", purgeAfter } }, { upsert: true });
    },
    async cancelLeave(guildId) {
        const res = await guildPurgeModels_1.GuildPurgeModel.deleteOne({ guildId, reason: "left" });
        return (res.deletedCount ?? 0) > 0;
    },
    async queueRequest(guildId, userId, error, retryAt) {
        await guildPurgeModels_1.GuildPurgeModel.updateOne({ guildId }, { $set: { reason: "request", requestedBy: userId, purgeAfter: retryAt, lastError: error.slice(0, 500) }, $inc: { attempts: 1 } }, { upsert: true });
    },
    async due(now, limit) {
        const rows = await guildPurgeModels_1.GuildPurgeModel.find({ purgeAfter: { $lte: now } }).sort({ purgeAfter: 1 }).limit(limit).lean();
        return rows.map(r => ({ guildId: r.guildId, reason: r.reason, purgeAfter: r.purgeAfter, attempts: r.attempts ?? 0 }));
    },
    async markFailed(guildId, error, retryAt) {
        await guildPurgeModels_1.GuildPurgeModel.updateOne({ guildId }, { $set: { purgeAfter: retryAt, lastError: error.slice(0, 500) }, $inc: { attempts: 1 } });
    },
};
function leavePurgeAt(nowMs) {
    return new Date(nowMs + exports.GUILD_PURGE_GRACE_DAYS * DAY_MS);
}
function firstError(report) {
    return report.stores.filter(s => s.error).map(s => `${s.store}: ${s.error}`).join("; ") || "unknown";
}
/**
 * Runs an owner's deletion now. When a store fails, the request is queued so
 * the retention sweep finishes it; the report says which stores failed.
 */
async function purgeOnRequest(guildId, userId, store = exports.mongoPendingPurges, deps, nowMs = Date.now()) {
    const report = await (0, purge_1.purgeGuildData)(guildId, "request", deps);
    if (!report.complete)
        await store.queueRequest(guildId, userId, firstError(report), new Date(nowMs + exports.PURGE_RETRY_MS));
    return report;
}
/**
 * Starts the grace period for servers that Aegis holds data for but is no
 * longer in, such as a removal while the bot was offline. Returns how
 * many were queued. Does nothing when the bot sees no servers at all, so a
 * cold cache can never queue every server.
 */
async function queueMissingGuilds(isInGuild, guildCount, listStoredGuildIds, store = exports.mongoPendingPurges, nowMs = Date.now()) {
    if (guildCount === 0)
        return 0;
    let queued = 0;
    for (const guildId of await listStoredGuildIds()) {
        if (isInGuild(guildId))
            continue;
        await store.scheduleLeave(guildId, leavePurgeAt(nowMs));
        queued++;
    }
    return queued;
}
/**
 * Deletes data for servers whose grace period ended or whose earlier attempt
 * failed. A leave deletion for a server Aegis is back in is cancelled instead.
 */
async function runDuePurges(isInGuild, store = exports.mongoPendingPurges, deps, nowMs = Date.now()) {
    const result = { purged: [], cancelled: [] };
    for (const pending of await store.due(new Date(nowMs), DUE_BATCH)) {
        if (pending.reason === "left" && isInGuild(pending.guildId)) {
            if (await store.cancelLeave(pending.guildId))
                result.cancelled.push(pending.guildId);
            continue;
        }
        const report = await (0, purge_1.purgeGuildData)(pending.guildId, pending.reason, deps);
        if (!report.complete)
            await store.markFailed(pending.guildId, firstError(report), new Date(nowMs + exports.PURGE_RETRY_MS));
        result.purged.push(report);
    }
    return result;
}
