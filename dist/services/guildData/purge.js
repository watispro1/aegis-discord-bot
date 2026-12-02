"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.configuredAegisRemote = configuredAegisRemote;
exports.defaultPurgeDeps = defaultPurgeDeps;
exports.purgeGuildData = purgeGuildData;
exports.summarizePurge = summarizePurge;
/**
 * Deletes everything Aegis keeps about one server, store by store.
 *
 * Idempotent: every step deletes by guild ID, so running it again after a
 * partial failure finishes the job and reports zero for stores already clean.
 * One failing store does not stop the others; the pending-purge record (the
 * `last` store) is kept until a run succeeds everywhere, so the retention
 * sweep retries.
 */
const aegisDb_1 = require("../../database/aegisDb");
const guildData_1 = require("../../database/aegisDb/guildData");
const rustClient_1 = require("../../database/rustClient");
const aegisMirror_1 = require("../aegisMirror");
const memberActivity_1 = require("../memberActivity");
const lowTrustSync_1 = require("../lowTrustSync");
const configuration_1 = require("../configuration");
const automod_1 = require("../automod");
const autoResponderService_1 = require("../autoResponderService");
const starboard_1 = require("../starboard");
const trustService_1 = require("../trustService");
const watchlistCache_1 = require("../watchlistCache");
const schedulerRunner_1 = require("../schedulerRunner");
const giveawayService_1 = require("../giveawayService");
const aegis_1 = require("../../framework/aegis");
const registry_1 = require("./registry");
/** The external AegisDB this process writes to, or null when it uses the in-process engine. */
function configuredAegisRemote() {
    return (0, aegisDb_1.externalBackendUrl)() ? (0, rustClient_1.getRustClient)() : null;
}
function defaultPurgeDeps() {
    return {
        model: registry_1.mongoModel,
        aegis: aegisDb_1.getAegisDbEngine,
        aegisRemote: configuredAegisRemote,
        cancelTask: schedulerRunner_1.cancelTask,
        cancelGiveaway: giveawayService_1.cancelGiveawayTimer,
        memory: {
            mirror: aegisMirror_1.dropMirrorJobsForGuild,
            activity: memberActivity_1.dropGuildActivity,
            lowTrust: lowTrustSync_1.cancelGuildRechecks,
            configCache: (g) => { (0, configuration_1.invalidateGuildConfig)(g); return 0; },
            automodCache: (g) => { (0, automod_1.forgetAutomodConfig)(g); return 0; },
            responderCache: (g) => { (0, autoResponderService_1.forgetAutoResponders)(g); return 0; },
            starboardCache: (g) => { (0, starboard_1.forgetStarboardConfig)(g); return 0; },
            trustCache: (g) => { (0, trustService_1.clearTrustCache)(g); return 0; },
            watchlistCache: async () => { await (0, watchlistCache_1.syncActiveWatches)(); return 0; },
            // Through the framework's write queue: waits for a settings save already on its way, then clears the cache.
            frameworkCache: (g) => aegis_1.aegisFramework.config.reset(g),
        },
    };
}
const errorText = (err) => (err instanceof Error ? err.message : String(err)).slice(0, 300);
async function cancelTimers(store, model, filter, deps) {
    if (store.timers === "scheduler") {
        for (const id of await model.distinct("_id", filter))
            deps.cancelTask(String(id));
    }
    else if (store.timers === "giveaway") {
        for (const id of await model.distinct("messageId", filter))
            deps.cancelGiveaway(String(id));
    }
}
async function purgeMongoStore(store, guildId, deps, reason = "request") {
    try {
        const model = deps.model(store.model);
        const keep = reason === "request" ? store.keepOnRequest : undefined;
        const filter = keep ? { guildId, $nor: [keep.filter] } : { guildId };
        await cancelTimers(store, model, filter, deps);
        const res = await model.deleteMany(filter);
        const kept = keep ? (await model.distinct("_id", { guildId, ...keep.filter })).length : 0;
        return { store: store.model, deleted: res.deletedCount ?? 0, ...(kept ? { skipped: `${kept} ${keep.reason}` } : {}) };
    }
    catch (err) {
        return { store: store.model, deleted: 0, error: errorText(err) };
    }
}
/**
 * AegisDB: the in-process engine when this process runs one, otherwise the
 * external server. Skipped only when there is neither.
 */
async function purgeAegisStore(guildId, deps) {
    try {
        const engine = deps.aegis();
        if (engine)
            return { store: "aegisdb", deleted: (0, guildData_1.purgeAegisGuild)(engine, guildId) };
        const remote = deps.aegisRemote?.() ?? null;
        if (!remote)
            return { store: "aegisdb", deleted: 0, skipped: "not running in this process" };
        const res = await remote.purgeGuild(guildId);
        if (!res)
            return { store: "aegisdb", deleted: 0, error: "the external AegisDB does not support server deletion; update it" };
        return { store: "aegisdb", deleted: Number(res.deleted) || 0 };
    }
    catch (err) {
        return { store: "aegisdb", deleted: 0, error: errorText(err) };
    }
}
async function runMemory(when, guildId, deps) {
    const out = [];
    for (const m of registry_1.MEMORY_GUILD_STORES.filter(s => s.when === when)) {
        try {
            out.push({ store: `memory:${m.name}`, deleted: await deps.memory[m.name](guildId) });
        }
        catch (err) {
            out.push({ store: `memory:${m.name}`, deleted: 0, error: errorText(err) });
        }
    }
    return out;
}
/** Deletes every record Aegis holds for `guildId`. Never throws; failures are in the report. */
async function purgeGuildData(guildId, reason, deps = defaultPurgeDeps()) {
    if (!/^\d{15,22}$/.test(guildId))
        throw new Error("Invalid guild ID");
    const stores = [...await runMemory("before", guildId, deps)];
    for (const store of registry_1.MONGO_GUILD_STORES) {
        if (store.last)
            continue;
        if (store.keepOnLeave && reason === "left") {
            stores.push({ store: store.model, deleted: 0, skipped: "kept when Aegis leaves; deleted on request" });
            continue;
        }
        stores.push(await purgeMongoStore(store, guildId, deps, reason));
    }
    stores.push(await purgeAegisStore(guildId, deps));
    stores.push(...await runMemory("after", guildId, deps));
    const failed = stores.some(s => s.error);
    for (const store of registry_1.MONGO_GUILD_STORES.filter(s => s.last)) {
        stores.push(failed ? { store: store.model, deleted: 0, skipped: "kept so the deletion is retried" } : await purgeMongoStore(store, guildId, deps));
    }
    const complete = !stores.some(s => s.error);
    return { guildId, reason, complete, total: stores.reduce((n, s) => n + s.deleted, 0), stores };
}
/** One line per store that had rows or failed, for logs and the owner's reply. */
function summarizePurge(report) {
    const lines = report.stores.filter(s => s.deleted > 0 || s.error).map(s => s.error ? `${s.store}: failed (${s.error})` : `${s.store}: ${s.deleted}`);
    return `${report.complete ? "complete" : "incomplete"}, ${report.total} record(s)${lines.length ? `; ${lines.join(", ")}` : ""}`;
}
