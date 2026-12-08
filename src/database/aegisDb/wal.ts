/**
 * Write-Ahead Log (WAL) and snapshot persistence for AegisDB.
 *
 * Files use `ts-` names (kept for compatibility with existing data
 * directories). Appends are fsynced in small batches; snapshots are written to a
 * temp file, fsynced, renamed, and the directory fsynced before the WAL is cut.
 */
import fs from "node:fs";
import path from "node:path";
import type { CollectionName, WalEntry } from "./types";
import { logger } from "../../utils/logger";

export const TS_WAL_FILE = "ts-wal.jsonl";
export const TS_SNAPSHOT_FILE = "ts-snapshot.json";
export const TS_LOCK_FILE = "ts-aegis-db.lock";
/** A single WAL line longer than this is treated as corruption. */
export const MAX_WAL_LINE_BYTES = 16 * 1024 * 1024;
/** How long an append may wait for its fsync (batched with its neighbours). */
const SYNC_DELAY_MS = 20;

const OPS = new Set(["put", "delete"]);

function isWalEntry(v: unknown): v is WalEntry {
  if (!v || typeof v !== "object") return false;
  const e = v as Record<string, unknown>;
  return OPS.has(e.op as string) && typeof e.col === "string" && typeof e.key === "string" &&
    (e.op === "delete" || e.val !== undefined);
}

export function fsyncDir(dir: string): void {
  let fd: number | null = null;
  try {
    fd = fs.openSync(dir, "r");
    fs.fsyncSync(fd);
  } catch {
    // Not supported on every platform (e.g. Windows); the rename is still atomic.
  } finally {
    if (fd !== null) fs.closeSync(fd);
  }
}

export interface ReplayResult {
  entries: WalEntry[];
  /** Bytes up to the end of the last complete (newline-terminated) line. */
  validBytes: number;
  fileBytes: number;
  /** 1-based line numbers of complete lines that were malformed and skipped. */
  badLines: number[];
}

/**
 * Parses a JSON-lines WAL.
 *
 * Only a torn final line (bytes after the last newline, from a crash mid-write)
 * ends the parse; `validBytes` stops before it. A complete line that is
 * oversized, not JSON, or not a WAL entry is real corruption in the middle of
 * the log: it is recorded in `badLines` and skipped, and every later entry is
 * still returned, so one bad record never silently drops the writes after it.
 */
export function parseWal(buf: Buffer): ReplayResult {
  const entries: WalEntry[] = [];
  const badLines: number[] = [];
  let offset = 0;
  let lineNo = 0;
  while (offset < buf.length) {
    const nl = buf.indexOf(0x0a, offset);
    if (nl === -1) break; // torn tail: the final line never got its newline
    lineNo++;
    const start = offset;
    offset = nl + 1;
    if (nl - start > MAX_WAL_LINE_BYTES) {
      badLines.push(lineNo);
      continue;
    }
    const line = buf.toString("utf8", start, nl).trim();
    if (!line) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      badLines.push(lineNo);
      continue;
    }
    if (!isWalEntry(parsed)) {
      badLines.push(lineNo);
      continue;
    }
    entries.push(parsed);
  }
  return { entries, validBytes: offset, fileBytes: buf.length, badLines };
}

/** Writes `content` to `file` atomically: temp file, fsync, rename, fsync the directory. */
export function writeFileAtomic(file: string, content: string): void {
  const tmp = `${file}.tmp`;
  const fd = fs.openSync(tmp, "w");
  try {
    fs.writeSync(fd, content);
    fs.fsyncSync(fd);
  } finally {
    fs.closeSync(fd);
  }
  fs.renameSync(tmp, file);
  fsyncDir(path.dirname(file));
}

export class WalStorage {
  private dir: string;
  private walPath: string;
  private snapshotPath: string;
  private fd: number | null = null;
  private syncTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(dir: string) {
    this.dir = dir;
    this.walPath = path.join(dir, TS_WAL_FILE);
    this.snapshotPath = path.join(dir, TS_SNAPSHOT_FILE);
    fs.mkdirSync(this.dir, { recursive: true });
  }

  private openFd(): number {
    if (this.fd === null) this.fd = fs.openSync(this.walPath, "a");
    return this.fd;
  }

  append(entry: WalEntry): void {
    const fd = this.openFd();
    fs.writeSync(fd, JSON.stringify(entry) + "\n");
    if (!this.syncTimer) {
      this.syncTimer = setTimeout(() => this.flush(), SYNC_DELAY_MS);
      this.syncTimer.unref?.();
    }
  }

  /** fsyncs every append made so far. */
  flush(): void {
    if (this.syncTimer) {
      clearTimeout(this.syncTimer);
      this.syncTimer = null;
    }
    if (this.fd === null) return;
    try {
      fs.fdatasyncSync(this.fd);
    } catch (err) {
      logger.error("AegisDB WAL fsync failed:", err);
    }
  }

  /**
   * Replays the WAL. A torn final line is truncated away. Malformed lines in
   * the middle are corruption: the whole WAL is first copied to
   * `<wal>.corrupt-<timestamp>` for inspection, each bad line is logged as an
   * error and skipped, and the WAL is rewritten without them so later entries
   * are kept and the same lines are not reported again on the next start.
   */
  replay(): WalEntry[] {
    if (!fs.existsSync(this.walPath)) return [];
    const buf = fs.readFileSync(this.walPath);
    const result = parseWal(buf);
    if (result.badLines.length > 0) {
      const backup = `${this.walPath}.corrupt-${Date.now()}`;
      fs.copyFileSync(this.walPath, backup);
      fsyncDir(this.dir);
      logger.error(
        `AegisDB WAL CORRUPTION: ${result.badLines.length} malformed line(s) (line ${result.badLines.join(", ")}) ` +
          `skipped; ${result.entries.length} good entr(ies) kept. Original saved as ${path.basename(backup)}.`,
      );
      const clean = result.entries.map((e) => JSON.stringify(e) + "\n").join("");
      writeFileAtomic(this.walPath, clean);
    } else if (result.validBytes < result.fileBytes) {
      logger.warn(
        `AegisDB WAL has a torn final line (${result.fileBytes - result.validBytes} byte(s)) after ${result.entries.length} entr(ies); truncating it.`,
      );
      fs.truncateSync(this.walPath, result.validBytes);
      const fd = fs.openSync(this.walPath, "r+");
      try { fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    }
    return result.entries;
  }

  loadSnapshot(): Record<CollectionName, Record<string, unknown>> | null {
    if (!fs.existsSync(this.snapshotPath)) return null;
    const content = fs.readFileSync(this.snapshotPath, "utf8");
    // A snapshot only ever appears via an atomic rename, so a parse failure is
    // real corruption: refuse to start rather than silently start empty.
    return JSON.parse(content) as Record<CollectionName, Record<string, unknown>>;
  }

  saveSnapshot(data: Record<CollectionName, Record<string, unknown>>): void {
    fs.mkdirSync(this.dir, { recursive: true });
    this.flush();
    const tmp = `${this.snapshotPath}.tmp`;
    const fd = fs.openSync(tmp, "w");
    try {
      fs.writeSync(fd, JSON.stringify(data));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, this.snapshotPath);
    fsyncDir(this.dir);

    // Only now is the WAL redundant. Compaction runs synchronously, so no
    // append can land between the in-memory copy and this truncate.
    if (this.fd !== null) {
      fs.closeSync(this.fd);
      this.fd = null;
    }
    if (fs.existsSync(this.walPath)) {
      fs.truncateSync(this.walPath, 0);
      const walFd = fs.openSync(this.walPath, "r+");
      try {
        fs.fsyncSync(walFd);
      } finally {
        fs.closeSync(walFd);
      }
    }
  }

  walSizeBytes(): number {
    try {
      if (this.fd !== null) return fs.fstatSync(this.fd).size;
      if (fs.existsSync(this.walPath)) return fs.statSync(this.walPath).size;
    } catch {
      // ignore
    }
    return 0;
  }

  close(): void {
    this.flush();
    if (this.fd !== null) {
      fs.closeSync(this.fd);
      this.fd = null;
    }
  }
}
