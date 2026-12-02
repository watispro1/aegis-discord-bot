"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DirLock = exports.DirLockError = void 0;
/**
 * Exclusive lock on an AegisDB data directory, so two processes (or two
 * engines in one process) never replay and append to the same files.
 *
 * Node has no flock(), so the lock is a file created with O_EXCL that records
 * who holds it. A lock left behind by a process that is gone (a crash, or a
 * container restart that reused the same PID) is detected and taken over.
 */
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
function readTrimmed(file) {
    try {
        return node_fs_1.default.readFileSync(file, "utf8").trim();
    }
    catch {
        return null;
    }
}
function processStart(pid) {
    const stat = readTrimmed(`/proc/${pid}/stat`);
    if (!stat)
        return null;
    // Field 22 (starttime); the command name in field 2 may contain spaces, so split after ")".
    const fields = stat.slice(stat.lastIndexOf(")") + 2).split(" ");
    return fields[19] ?? null;
}
function currentOwner() {
    return {
        pid: process.pid,
        start: processStart(process.pid),
        boot: readTrimmed("/proc/sys/kernel/random/boot_id"),
    };
}
function ownerAlive(owner) {
    if (!Number.isInteger(owner.pid) || owner.pid <= 0)
        return false;
    const boot = readTrimmed("/proc/sys/kernel/random/boot_id");
    if (owner.boot && boot) {
        if (owner.boot !== boot)
            return false;
        const start = processStart(owner.pid);
        return start !== null && start === owner.start;
    }
    try {
        process.kill(owner.pid, 0);
        return true;
    }
    catch (err) {
        return err.code === "EPERM";
    }
}
class DirLockError extends Error {
    constructor(dir, holder) {
        super(`AegisDB data directory ${dir} is locked by process ${holder}`);
        this.name = "DirLockError";
    }
}
exports.DirLockError = DirLockError;
class DirLock {
    file;
    owner;
    released = false;
    constructor(file, owner) {
        this.file = file;
        this.owner = owner;
    }
    static acquire(dir, fileName) {
        node_fs_1.default.mkdirSync(dir, { recursive: true });
        const file = node_path_1.default.join(dir, fileName);
        const me = currentOwner();
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                const fd = node_fs_1.default.openSync(file, "wx");
                node_fs_1.default.writeSync(fd, JSON.stringify(me));
                node_fs_1.default.fsyncSync(fd);
                node_fs_1.default.closeSync(fd);
                return new DirLock(file, me);
            }
            catch (err) {
                if (err.code !== "EEXIST")
                    throw err;
            }
            let holder;
            try {
                holder = JSON.parse(node_fs_1.default.readFileSync(file, "utf8"));
            }
            catch {
                holder = null; // unreadable or half-written: treat as stale
            }
            if (holder && ownerAlive(holder))
                throw new DirLockError(dir, holder.pid);
            node_fs_1.default.rmSync(file, { force: true });
        }
        throw new Error(`AegisDB could not acquire lock ${file}`);
    }
    release() {
        if (this.released)
            return;
        this.released = true;
        try {
            const holder = JSON.parse(node_fs_1.default.readFileSync(this.file, "utf8"));
            if (holder.pid === this.owner.pid && holder.start === this.owner.start)
                node_fs_1.default.rmSync(this.file, { force: true });
        }
        catch {
            // already gone
        }
    }
}
exports.DirLock = DirLock;
