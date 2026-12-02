"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TtlCache = void 0;
/**
 * Small in-memory cache with a time-to-live, a size bound, and request
 * coalescing: concurrent misses for one key share a single load.
 *
 * Used for per-guild settings that are read on hot paths (every message or
 * reaction) and change rarely. Writers call `delete(key)` after saving, so a
 * change is visible at once in this process; the TTL bounds staleness for
 * anything that writes around the service functions.
 */
class TtlCache {
    ttlMs;
    maxEntries;
    now;
    entries = new Map();
    loading = new Map();
    /** Bumped by delete/clear so a load that started before a write cannot repopulate stale data. */
    generation = new Map();
    constructor(ttlMs, maxEntries = 10_000, now = Date.now) {
        this.ttlMs = ttlMs;
        this.maxEntries = maxEntries;
        this.now = now;
    }
    get(key) {
        const hit = this.entries.get(key);
        if (!hit)
            return undefined;
        if (this.now() >= hit.expiresAt) {
            this.entries.delete(key);
            return undefined;
        }
        return hit.value;
    }
    /** Remove all entries that have already expired. Called lazily to bound staleness. */
    prune() {
        const now = this.now();
        let removed = 0;
        for (const [key, entry] of this.entries) {
            if (now >= entry.expiresAt) {
                this.entries.delete(key);
                removed++;
            }
        }
        return removed;
    }
    set(key, value) {
        this.entries.delete(key);
        this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
        if (this.entries.size > this.maxEntries) {
            // Try to clear expired entries first before evicting valid ones.
            if (this.entries.size > Math.floor(this.maxEntries * 0.9))
                this.prune();
            if (this.entries.size > this.maxEntries) {
                const oldest = this.entries.keys().next().value;
                if (oldest !== undefined)
                    this.entries.delete(oldest);
            }
        }
    }
    delete(key) {
        this.entries.delete(key);
        this.loading.delete(key);
        this.generation.set(key, (this.generation.get(key) ?? 0) + 1);
    }
    clear() {
        this.entries.clear();
        this.loading.clear();
        this.generation = new Map();
    }
    get size() {
        return this.entries.size;
    }
    /** Cached value, or the result of `load()` (stored unless the key was deleted meanwhile). */
    async getOrLoad(key, load) {
        const cached = this.get(key);
        if (cached !== undefined)
            return cached;
        const inflight = this.loading.get(key);
        if (inflight)
            return inflight;
        const startGen = this.generation.get(key) ?? 0;
        const promise = load()
            .then((value) => {
            if ((this.generation.get(key) ?? 0) === startGen)
                this.set(key, value);
            return value;
        })
            .finally(() => {
            if (this.loading.get(key) === promise)
                this.loading.delete(key);
        });
        this.loading.set(key, promise);
        return promise;
    }
}
exports.TtlCache = TtlCache;
