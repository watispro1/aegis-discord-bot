"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.WalStorage = exports.MAX_WAL_LINE_BYTES = exports.TS_LOCK_FILE = exports.TS_SNAPSHOT_FILE = exports.TS_WAL_FILE = void 0;
exports.fsyncDir = fsyncDir;
exports.parseWal = parseWal;
/**
 * Write-Ahead Log (WAL) and snapshot persistence for AegisDB.
 *
 * Files use `ts-` names (kept for compatibility with existing data
 * directories). Appends are fsynced in small batches; snapshots are written to a
 * temp file, fsynced, renamed, and the directory fsynced before the WAL is cut.
 */
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const logger_1 = require("../../utils/logger");
exports.TS_WAL_FILE = "ts-wal.jsonl";
exports.TS_SNAPSHOT_FILE = "ts-snapshot.json";
exports.TS_LOCK_FILE = "ts-aegis-db.lock";
/** A single WAL line longer than this is treated as corruption. */
exports.MAX_WAL_LINE_BYTES = 16 * 1024 * 1024;
/** How long an append may wait for its fsync (batched with its neighbours). */
const SYNC_DELAY_MS = 20;
const OPS = new Set(["put", "delete"]);
function isWalEntry(v) {
    if (!v || typeof v !== "object")
        return false;
    const e = v;
    return OPS.has(e.op) && typeof e.col === "string" && typeof e.key === "string" &&
        (e.op === "delete" || e.val !== undefined);
}
function fsyncDir(dir) {
    let fd = null;
    try {
        fd = node_fs_1.default.openSync(dir, "r");
        node_fs_1.default.fsyncSync(fd);
    }
    catch {
        // Not supported on every platform (e.g. Windows); the rename is still atomic.
    }
    finally {
        if (fd !== null)
            node_fs_1.default.closeSync(fd);
    }
}
/** Parses a JSON-lines WAL, stopping at the first torn, oversized, or malformed line. */
function parseWal(buf) {
    const entries = [];
    let offset = 0;
    while (offset < buf.length) {
        const nl = buf.indexOf(0x0a, offset);
        if (nl === -1)
            break; // torn tail: the final line never got its newline
        if (nl - offset > exports.MAX_WAL_LINE_BYTES)
            break;
        const line = buf.toString("utf8", offset, nl).trim();
        if (line) {
            let parsed;
            try {
                parsed = JSON.parse(line);
            }
            catch {
                break;
            }
            if (!isWalEntry(parsed))
                break;
            entries.push(parsed);
        }
        offset = nl + 1;
    }
    return { entries, validBytes: offset, fileBytes: buf.length };
}
class WalStorage {
    dir;
    walPath;
    snapshotPath;
    fd = null;
    syncTimer = null;
    constructor(dir) {
        this.dir = dir;
        this.walPath = node_path_1.default.join(dir, exports.TS_WAL_FILE);
        this.snapshotPath = node_path_1.default.join(dir, exports.TS_SNAPSHOT_FILE);
        node_fs_1.default.mkdirSync(this.dir, { recursive: true });
    }
    openFd() {
        if (this.fd === null)
            this.fd = node_fs_1.default.openSync(this.walPath, "a");
        return this.fd;
    }
    append(entry) {
        const fd = this.openFd();
        node_fs_1.default.writeSync(fd, JSON.stringify(entry) + "\n");
        if (!this.syncTimer) {
            this.syncTimer = setTimeout(() => this.flush(), SYNC_DELAY_MS);
            this.syncTimer.unref?.();
        }
    }
    /** fsyncs every append made so far. */
    flush() {
        if (this.syncTimer) {
            clearTimeout(this.syncTimer);
            this.syncTimer = null;
        }
        if (this.fd === null)
            return;
        try {
            node_fs_1.default.fdatasyncSync(this.fd);
        }
        catch (err) {
            logger_1.logger.error("AegisDB WAL fsync failed:", err);
        }
    }
    /** Replays the WAL and truncates it at the last intact line. */
    replay() {
        if (!node_fs_1.default.existsSync(this.walPath))
            return [];
        const result = parseWal(node_fs_1.default.readFileSync(this.walPath));
        if (result.validBytes < result.fileBytes) {
            logger_1.logger.warn(`AegisDB WAL has ${result.fileBytes - result.validBytes} unreadable trailing byte(s) after ${result.entries.length} entr(ies); truncating.`);
            node_fs_1.default.truncateSync(this.walPath, result.validBytes);
            const fd = node_fs_1.default.openSync(this.walPath, "r+");
            try {
                node_fs_1.default.fsyncSync(fd);
            }
            finally {
                node_fs_1.default.closeSync(fd);
            }
        }
        return result.entries;
    }
    loadSnapshot() {
        if (!node_fs_1.default.existsSync(this.snapshotPath))
            return null;
        const content = node_fs_1.default.readFileSync(this.snapshotPath, "utf8");
        // A snapshot only ever appears via an atomic rename, so a parse failure is
        // real corruption: refuse to start rather than silently start empty.
        return JSON.parse(content);
    }
    saveSnapshot(data) {
        node_fs_1.default.mkdirSync(this.dir, { recursive: true });
        this.flush();
        const tmp = `${this.snapshotPath}.tmp`;
        const fd = node_fs_1.default.openSync(tmp, "w");
        try {
            node_fs_1.default.writeSync(fd, JSON.stringify(data));
            node_fs_1.default.fsyncSync(fd);
        }
        finally {
            node_fs_1.default.closeSync(fd);
        }
        node_fs_1.default.renameSync(tmp, this.snapshotPath);
        fsyncDir(this.dir);
        // Only now is the WAL redundant. Compaction runs synchronously, so no
        // append can land between the in-memory copy and this truncate.
        if (this.fd !== null) {
            node_fs_1.default.closeSync(this.fd);
            this.fd = null;
        }
        if (node_fs_1.default.existsSync(this.walPath)) {
            node_fs_1.default.truncateSync(this.walPath, 0);
            const walFd = node_fs_1.default.openSync(this.walPath, "r+");
            try {
                node_fs_1.default.fsyncSync(walFd);
            }
            finally {
                node_fs_1.default.closeSync(walFd);
            }
        }
    }
    walSizeBytes() {
        try {
            if (this.fd !== null)
                return node_fs_1.default.fstatSync(this.fd).size;
            if (node_fs_1.default.existsSync(this.walPath))
                return node_fs_1.default.statSync(this.walPath).size;
        }
        catch {
            // ignore
        }
        return 0;
    }
    close() {
        this.flush();
        if (this.fd !== null) {
            node_fs_1.default.closeSync(this.fd);
            this.fd = null;
        }
    }
}
exports.WalStorage = WalStorage;
