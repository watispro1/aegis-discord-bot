"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AegisDbEngine = exports.VALID_COLLECTIONS = void 0;
/**
 * In-memory BTreeMap/Map database engine with WAL durability.
 */
const wal_1 = require("./wal");
const dirLock_1 = require("./dirLock");
const logger_1 = require("../../utils/logger");
exports.VALID_COLLECTIONS = [
    "guild_configs",
    "cases",
    "warnings",
    "economy",
    "starboard",
    "tickets",
    "reminders",
    "counters",
    "case_refs",
];
class AegisDbEngine {
    collections = new Map();
    wal;
    startedAt = Date.now();
    autoCompactTimer = null;
    lock;
    closed = false;
    /** Throws DirLockError when another live engine holds `dataPath`. */
    constructor(dataPath = "./data/aegis-db") {
        this.lock = dirLock_1.DirLock.acquire(dataPath, wal_1.TS_LOCK_FILE);
        try {
            this.wal = new wal_1.WalStorage(dataPath);
            for (const name of exports.VALID_COLLECTIONS) {
                this.collections.set(name, new Map());
            }
            this.recover();
        }
        catch (err) {
            this.lock.release();
            throw err;
        }
        this.startAutoCompact();
    }
    recover() {
        // 1. Load snapshot
        const snap = this.wal.loadSnapshot();
        if (snap) {
            for (const [colName, entries] of Object.entries(snap)) {
                const col = this.collections.get(colName);
                if (col && typeof entries === "object" && entries !== null) {
                    for (const [key, val] of Object.entries(entries)) {
                        col.set(key, val);
                    }
                }
            }
        }
        // 2. Replay WAL entries
        const entries = this.wal.replay();
        for (const e of entries) {
            const col = this.collections.get(e.col);
            if (!col)
                continue;
            if (e.op === "put" && e.val !== undefined) {
                col.set(e.key, e.val);
            }
            else if (e.op === "delete") {
                col.delete(e.key);
            }
        }
        logger_1.logger.debug(`AegisDB recovered ${this.totalDocuments()} document(s) from snapshot + ${entries.length} WAL op(s).`);
    }
    startAutoCompact() {
        // Auto-compact every 5 minutes
        this.autoCompactTimer = setInterval(() => {
            try {
                this.compact();
            }
            catch (err) {
                logger_1.logger.debug("AegisDB auto-compact error:", err);
            }
        }, 5 * 60_000);
        if (this.autoCompactTimer.unref)
            this.autoCompactTimer.unref();
    }
    get(colName, key) {
        const col = this.collections.get(colName);
        return col?.get(key) ?? null;
    }
    put(colName, key, val) {
        if (this.closed)
            throw new Error("AegisDB engine is closed");
        const col = this.collections.get(colName);
        if (!col)
            throw new Error(`Unknown collection: ${colName}`);
        col.set(key, val);
        const entry = { ts: Date.now(), op: "put", col: colName, key, val };
        this.wal.append(entry);
    }
    /**
     * Atomically adds `by` to a numeric value (missing counts as 0), logs the
     * new value to the WAL, and returns it. Atomic because the engine is
     * single-writer (the data-directory lock) and this runs without yielding.
     */
    increment(colName, key, by = 1) {
        const current = this.get(colName, key);
        const next = (typeof current === "number" && Number.isFinite(current) ? current : 0) + by;
        this.put(colName, key, next);
        return next;
    }
    delete(colName, key) {
        if (this.closed)
            throw new Error("AegisDB engine is closed");
        const col = this.collections.get(colName);
        if (!col)
            return false;
        const deleted = col.delete(key);
        if (deleted) {
            const entry = { ts: Date.now(), op: "delete", col: colName, key };
            this.wal.append(entry);
        }
        return deleted;
    }
    prefixScan(colName, prefix) {
        const col = this.collections.get(colName);
        if (!col)
            return [];
        const results = [];
        for (const [key, val] of col.entries()) {
            if (key.startsWith(prefix)) {
                results.push([key, val]);
            }
        }
        return results;
    }
    compact() {
        const data = {};
        for (const [name, col] of this.collections.entries()) {
            const records = {};
            for (const [k, v] of col.entries()) {
                records[k] = v;
            }
            data[name] = records;
        }
        this.wal.saveSnapshot(data);
        return { status: "success", message: "compacted" };
    }
    totalDocuments() {
        let count = 0;
        for (const col of this.collections.values()) {
            count += col.size;
        }
        return count;
    }
    stats() {
        const collectionsObj = {};
        for (const [name, col] of this.collections.entries()) {
            collectionsObj[name] = col.size;
        }
        return {
            status: "ok",
            service: "aegis-db",
            engine: "typescript-native",
            total_documents: this.totalDocuments(),
            collections_count: this.collections.size,
            collections: collectionsObj,
            wal_size_bytes: this.wal.walSizeBytes(),
            uptime_seconds: Math.floor((Date.now() - this.startedAt) / 1000),
        };
    }
    isClosed() {
        return this.closed;
    }
    /** Checkpoints, closes the WAL, and releases the data-directory lock. Idempotent. */
    close() {
        if (this.closed)
            return;
        if (this.autoCompactTimer) {
            clearInterval(this.autoCompactTimer);
            this.autoCompactTimer = null;
        }
        try {
            this.compact();
        }
        catch (err) {
            logger_1.logger.error("AegisDB final compaction failed (WAL kept for replay):", err);
        }
        this.closed = true;
        this.wal.close();
        this.lock.release();
    }
}
exports.AegisDbEngine = AegisDbEngine;
