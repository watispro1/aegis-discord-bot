"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.updateWatchCache = updateWatchCache;
exports.removeWatchFromCache = removeWatchFromCache;
exports.cachedWatches = cachedWatches;
exports.syncActiveWatches = syncActiveWatches;
exports.startWatchlistSync = startWatchlistSync;
exports.stopWatchlistSync = stopWatchlistSync;
exports.getWatches = getWatches;
/**
 * In-memory cache of active Ghost Watch entries, kept in step with Mongo by a
 * one-minute sync, so message events can skip the database for the members
 * nobody is watching.
 */
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
let activeWatchKeys = new Set(); // key: `${guildId}:${targetId}`
let watchCache = new Map(); // key: `${guildId}:${targetId}`
/**
 * Mutations made while a sync is reading Mongo. The sync's snapshot may
 * predate them, so they are replayed onto the rebuilt cache; without this a
 * watch added during the read was dropped (until the next sync a minute later)
 * and a removed one came back.
 */
let pendingMutations = null;
let syncInFlight = null;
function applyMutation(keys, cache, m) {
    const key = `${m.guildId}:${m.targetId}`;
    const list = cache.get(key) ?? [];
    if (m.kind === "upsert") {
        const idx = list.findIndex(w => w.moderatorId === m.watch.moderatorId);
        if (idx >= 0)
            list[idx] = m.watch;
        else
            list.push(m.watch);
        cache.set(key, list);
        keys.add(key);
        return;
    }
    const filtered = list.filter(w => w.moderatorId !== m.moderatorId);
    if (filtered.length === 0) {
        keys.delete(key);
        cache.delete(key);
    }
    else {
        cache.set(key, filtered);
    }
}
function mutate(m) {
    applyMutation(activeWatchKeys, watchCache, m);
    pendingMutations?.push(m);
}
function updateWatchCache(guildId, targetId, moderatorId, events, expiresAt, alertChannelId = null) {
    mutate({ kind: "upsert", guildId, targetId, watch: { moderatorId, events, expiresAt, alertChannelId } });
}
function removeWatchFromCache(guildId, targetId, moderatorId) {
    mutate({ kind: "remove", guildId, targetId, moderatorId });
}
/** The cached watches for one member (a copy). Exposed for tests and diagnostics. */
function cachedWatches(guildId, targetId) {
    return [...(watchCache.get(`${guildId}:${targetId}`) ?? [])];
}
async function loadActiveWatchRows() {
    const now = new Date();
    const rows = await mongo_1.WatchlistEntryModel.find({
        $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }],
    }).select("guildId targetId moderatorId events expiresAt alertChannelId").limit(10_000).lean();
    return rows;
}
/**
 * Rebuild the cache from Mongo. Concurrent calls share one read. Watches added
 * or removed while the read is in flight are replayed on top of it.
 */
function syncActiveWatches(load = loadActiveWatchRows) {
    if (syncInFlight)
        return syncInFlight;
    syncInFlight = (async () => {
        pendingMutations = [];
        try {
            const entries = await load();
            const keys = new Set();
            const cache = new Map();
            for (const entry of entries) {
                applyMutation(keys, cache, {
                    kind: "upsert",
                    guildId: entry.guildId,
                    targetId: entry.targetId,
                    watch: {
                        moderatorId: entry.moderatorId,
                        events: entry.events,
                        expiresAt: entry.expiresAt ?? null,
                        alertChannelId: entry.alertChannelId ?? null,
                    },
                });
            }
            for (const m of pendingMutations)
                applyMutation(keys, cache, m);
            activeWatchKeys = keys;
            watchCache = cache;
        }
        catch (err) {
            // Keep the cache we have; a failed read must not drop every watch.
            logger_1.logger.warn("Failed to synchronize active ghost watches:", err);
        }
        finally {
            pendingMutations = null;
            syncInFlight = null;
        }
    })();
    return syncInFlight;
}
let syncTimer = null;
/**
 * Start the background sync (prunes expired watches, picks up changes made on
 * other instances). Called once the client is ready; idempotent. Not started
 * on import, so tests and scripts that import this module touch no database.
 */
function startWatchlistSync() {
    if (syncTimer)
        return;
    void syncActiveWatches();
    syncTimer = setInterval(() => {
        void syncActiveWatches();
    }, 60_000);
    syncTimer.unref?.();
}
function stopWatchlistSync() {
    if (syncTimer) {
        clearInterval(syncTimer);
        syncTimer = null;
    }
}
/** Unexpired watches on one member; prunes expired ones from the cache. */
async function getWatches(guildId, targetId) {
    const key = `${guildId}:${targetId}`;
    // Almost nobody is watched, so check the in-memory key set before Mongo.
    if (!activeWatchKeys.has(key)) {
        return [];
    }
    const cached = watchCache.get(key);
    if (cached) {
        const now = Date.now();
        const valid = cached.filter(w => !w.expiresAt || w.expiresAt.getTime() > now);
        if (valid.length !== cached.length) {
            if (valid.length === 0) {
                activeWatchKeys.delete(key);
                watchCache.delete(key);
            }
            else {
                watchCache.set(key, valid);
            }
        }
        return valid;
    }
    return [];
}
