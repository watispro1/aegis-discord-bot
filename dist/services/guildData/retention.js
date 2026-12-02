"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RETENTION_SWEEP_INTERVAL_MS = void 0;
exports.sweepRetention = sweepRetention;
exports.storedGuildIds = storedGuildIds;
exports.onceUntilSuccess = onceUntilSuccess;
exports.startRetentionSweep = startRetentionSweep;
exports.stopRetentionSweep = stopRetentionSweep;
const aegisDb_1 = require("../../database/aegisDb");
const guildData_1 = require("../../database/aegisDb/guildData");
const logger_1 = require("../../utils/logger");
const departures_1 = require("./departures");
const purge_1 = require("./purge");
const registry_1 = require("./registry");
const DAY_MS = 86_400_000;
exports.RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60_000;
const FIRST_SWEEP_DELAY_MS = 2 * 60_000;
const defaultSweepDeps = () => ({ model: registry_1.mongoModel, aegis: aegisDb_1.getAegisDbEngine, aegisRemote: purge_1.configuredAegisRemote });
/** One pass over every documented window. Never throws. */
async function sweepRetention(nowMs = Date.now(), deps = defaultSweepDeps()) {
    const out = [];
    for (const store of registry_1.MONGO_GUILD_STORES) {
        if (!store.retention)
            continue;
        const cutoff = new Date(nowMs - store.retention.days * DAY_MS);
        try {
            const res = await deps.model(store.model).deleteMany({ [store.retention.field]: { $lt: cutoff } });
            out.push({ store: store.model, deleted: res.deletedCount ?? 0 });
        }
        catch (err) {
            out.push({ store: store.model, deleted: 0, error: err instanceof Error ? err.message : String(err) });
        }
    }
    try {
        const engine = deps.aegis();
        const remote = engine ? null : deps.aegisRemote?.() ?? null;
        if (engine)
            out.push(...(0, guildData_1.sweepAegisRetention)(engine, nowMs));
        else if (remote) {
            const res = await remote.sweepRetention();
            if (res)
                out.push(...res.results);
            else
                out.push({ store: "aegisdb", deleted: 0, error: "the external AegisDB does not support the retention sweep; update it" });
        }
    }
    catch (err) {
        out.push({ store: "aegisdb", deleted: 0, error: err instanceof Error ? err.message : String(err) });
    }
    return out;
}
let firstTimer = null;
let timer = null;
let running = false;
/**
 * Every server ID with data in a store the purge clears, so a server that
 * only has, say, moderation cases and never saved settings is found too.
 * Skips the stores a leave deletion keeps or that only record the deletion.
 */
async function storedGuildIds(deps = defaultSweepDeps()) {
    const ids = new Set();
    for (const store of registry_1.MONGO_GUILD_STORES) {
        if (store.keepOnLeave || store.last)
            continue;
        for (const id of await deps.model(store.model).distinct("guildId", {}))
            if (id)
                ids.add(String(id));
    }
    const engine = deps.aegis();
    if (engine)
        for (const id of (0, guildData_1.aegisGuildIds)(engine))
            ids.add(id);
    return [...ids];
}
/**
 * Runs `reconcile` until it succeeds once. A failed run (say the database was
 * down at startup) is tried again on the next sweep instead of being dropped.
 */
function onceUntilSuccess(reconcile) {
    let done = false;
    return async () => {
        if (done)
            return;
        await reconcile();
        done = true;
    };
}
let reconcileOffline = null;
async function tick(client) {
    if (running)
        return;
    running = true;
    try {
        const swept = await sweepRetention();
        const removed = swept.filter(s => s.deleted > 0 || s.error);
        if (removed.length)
            logger_1.logger.info(`Retention sweep: ${removed.map(s => s.error ? `${s.store} failed (${s.error})` : `${s.store} ${s.deleted}`).join(", ")}`);
        if (!client.isReady())
            return;
        reconcileOffline ??= onceUntilSuccess(async () => {
            const queued = await (0, departures_1.queueMissingGuilds)(id => client.guilds.cache.has(id), client.guilds.cache.size, () => storedGuildIds());
            if (queued)
                logger_1.logger.info(`Queued data deletion for ${queued} server(s) Aegis is no longer in.`);
        });
        await reconcileOffline().catch(err => logger_1.logger.warn("Offline departure check failed; retrying on the next sweep:", err));
        const due = await (0, departures_1.runDuePurges)(id => client.guilds.cache.has(id));
        for (const id of due.cancelled)
            logger_1.logger.info(`Data deletion for ${id} cancelled: Aegis is back in that server.`);
        for (const r of due.purged)
            logger_1.logger.info(`Deleted data for ${r.guildId} (${r.reason}): ${(0, purge_1.summarizePurge)(r)}`);
    }
    catch (err) {
        logger_1.logger.warn("Retention sweep failed:", err);
    }
    finally {
        running = false;
    }
}
/** Starts the sweep: once shortly after startup, then every six hours. Safe to call twice. */
function startRetentionSweep(client) {
    stopRetentionSweep();
    firstTimer = setTimeout(() => { void tick(client); }, FIRST_SWEEP_DELAY_MS);
    firstTimer.unref?.();
    timer = setInterval(() => { void tick(client); }, exports.RETENTION_SWEEP_INTERVAL_MS);
    timer.unref?.();
}
function stopRetentionSweep() {
    if (firstTimer)
        clearTimeout(firstTimer);
    if (timer)
        clearInterval(timer);
    firstTimer = timer = null;
}
