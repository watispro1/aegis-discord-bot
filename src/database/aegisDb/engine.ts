/**
 * In-memory BTreeMap/Map database engine with WAL durability.
 */
import { TS_LOCK_FILE, WalStorage } from "./wal";
import { DirLock } from "./dirLock";
import type { CollectionName, WalEntry } from "./types";
import { logger } from "../../utils/logger";

export const VALID_COLLECTIONS: readonly CollectionName[] = [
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

/**
 * The guild a key belongs to: its second `:`-separated segment. Every key is
 * `<kind>:<guildId>[:...]` (see guildData.ts), so this is the per-guild index key.
 */
export function guildOfKey(key: string): string | null {
  const first = key.indexOf(":");
  if (first < 0) return null;
  const second = key.indexOf(":", first + 1);
  const id = second < 0 ? key.slice(first + 1) : key.slice(first + 1, second);
  return id || null;
}

/** A scan prefix the guild index can answer: `<kind>:<guildId>:` (or longer). */
function guildOfPrefix(prefix: string): string | null {
  const first = prefix.indexOf(":");
  if (first < 0) return null;
  const second = prefix.indexOf(":", first + 1);
  return second < 0 ? null : prefix.slice(first + 1, second) || null;
}

export class AegisDbEngine {
  private collections = new Map<CollectionName, Map<string, unknown>>();
  /**
   * Per-collection guild index: guildId -> the keys stored for it. Lets a
   * guild-scoped scan (listCases, the leaderboard, a server purge) read only
   * that guild's keys instead of every key in the collection.
   */
  private byGuild = new Map<CollectionName, Map<string, Set<string>>>();
  private wal: WalStorage;
  private startedAt = Date.now();
  private autoCompactTimer: ReturnType<typeof setInterval> | null = null;
  private lock: DirLock;
  private closed = false;

  /** Throws DirLockError when another live engine holds `dataPath`. */
  constructor(dataPath = "./data/aegis-db") {
    this.lock = DirLock.acquire(dataPath, TS_LOCK_FILE);
    try {
      this.wal = new WalStorage(dataPath);
      for (const name of VALID_COLLECTIONS) {
        this.collections.set(name, new Map());
        this.byGuild.set(name, new Map());
      }
      this.recover();
    } catch (err) {
      this.lock.release();
      throw err;
    }
    this.startAutoCompact();
  }

  private recover(): void {
    // 1. Load snapshot
    const snap = this.wal.loadSnapshot();
    if (snap) {
      for (const [colName, entries] of Object.entries(snap)) {
        const col = this.collections.get(colName as CollectionName);
        if (col && typeof entries === "object" && entries !== null) {
          for (const [key, val] of Object.entries(entries)) {
            col.set(key, val);
            this.indexAdd(colName as CollectionName, key);
          }
        }
      }
    }

    // 2. Replay WAL entries
    const entries = this.wal.replay();
    for (const e of entries) {
      const col = this.collections.get(e.col);
      if (!col) continue;
      if (e.op === "put" && e.val !== undefined) {
        col.set(e.key, e.val);
        this.indexAdd(e.col, e.key);
      } else if (e.op === "delete") {
        if (col.delete(e.key)) this.indexRemove(e.col, e.key);
      }
    }

    logger.debug(`AegisDB recovered ${this.totalDocuments()} document(s) from snapshot + ${entries.length} WAL op(s).`);
  }

  private indexAdd(colName: CollectionName, key: string): void {
    const guild = guildOfKey(key);
    const index = this.byGuild.get(colName);
    if (!guild || !index) return;
    let keys = index.get(guild);
    if (!keys) index.set(guild, (keys = new Set()));
    keys.add(key);
  }

  private indexRemove(colName: CollectionName, key: string): void {
    const guild = guildOfKey(key);
    const keys = guild ? this.byGuild.get(colName)?.get(guild) : undefined;
    if (!keys) return;
    keys.delete(key);
    if (keys.size === 0) this.byGuild.get(colName)!.delete(guild!);
  }

  private startAutoCompact(): void {
    // Auto-compact every 5 minutes
    this.autoCompactTimer = setInterval(() => {
      try {
        this.autoCompact();
      } catch (err) {
        logger.debug("AegisDB auto-compact error:", err);
      }
    }, 5 * 60_000);
    if (this.autoCompactTimer.unref) this.autoCompactTimer.unref();
  }

  /**
   * The periodic compaction. Skipped when the WAL is empty: nothing changed
   * since the last snapshot, so writing another one would only rotate a good
   * older snapshot out for an identical copy. Returns whether it compacted.
   */
  autoCompact(): boolean {
    if (this.closed || this.wal.walSizeBytes() === 0) return false;
    this.compact();
    return true;
  }

  get(colName: CollectionName, key: string): unknown | null {
    const col = this.collections.get(colName);
    return col?.get(key) ?? null;
  }

  put(colName: CollectionName, key: string, val: unknown): void {
    if (this.closed) throw new Error("AegisDB engine is closed");
    const col = this.collections.get(colName);
    if (!col) throw new Error(`Unknown collection: ${colName}`);
    col.set(key, val);
    this.indexAdd(colName, key);
    const entry: WalEntry = { ts: Date.now(), op: "put", col: colName, key, val };
    this.wal.append(entry);
  }

  /**
   * Atomically adds `by` to a numeric value (missing counts as 0), logs the
   * new value to the WAL, and returns it. Atomic because the engine is
   * single-writer (the data-directory lock) and this runs without yielding.
   */
  increment(colName: CollectionName, key: string, by = 1): number {
    const current = this.get(colName, key);
    const next = (typeof current === "number" && Number.isFinite(current) ? current : 0) + by;
    this.put(colName, key, next);
    return next;
  }

  delete(colName: CollectionName, key: string): boolean {
    if (this.closed) throw new Error("AegisDB engine is closed");
    const col = this.collections.get(colName);
    if (!col) return false;
    const deleted = col.delete(key);
    if (deleted) {
      this.indexRemove(colName, key);
      const entry: WalEntry = { ts: Date.now(), op: "delete", col: colName, key };
      this.wal.append(entry);
    }
    return deleted;
  }

  /**
   * Every [key, value] whose key starts with `prefix`. A guild-scoped prefix
   * (`case:<guildId>:`) reads only that guild's keys from the index; any other
   * prefix scans the collection. Results are a copy, safe to delete while iterating.
   */
  prefixScan(colName: CollectionName, prefix: string): Array<[string, unknown]> {
    const col = this.collections.get(colName);
    if (!col) return [];
    const results: Array<[string, unknown]> = [];
    const guild = guildOfPrefix(prefix);
    if (guild) {
      for (const key of this.byGuild.get(colName)?.get(guild) ?? []) {
        if (key.startsWith(prefix)) results.push([key, col.get(key)]);
      }
      return results;
    }
    for (const [key, val] of col.entries()) {
      if (key.startsWith(prefix)) {
        results.push([key, val]);
      }
    }
    return results;
  }

  /** Every key stored for one guild in a collection (from the index, no scan). */
  guildKeys(colName: CollectionName, guildId: string): string[] {
    return [...(this.byGuild.get(colName)?.get(guildId) ?? [])];
  }

  /** Guild IDs with at least one key in any collection (from the index, no scan). */
  guildIds(): string[] {
    const ids = new Set<string>();
    for (const index of this.byGuild.values()) for (const id of index.keys()) ids.add(id);
    return [...ids];
  }

  /**
   * Writes a snapshot and cuts the WAL. The collections are streamed to disk
   * record by record (see snapshots.ts), so compaction no longer builds a copy
   * of the whole database plus one giant JSON string in memory.
   */
  compact(): { status: string; message: string } {
    this.wal.saveSnapshot(this.collections);
    return { status: "success", message: "compacted" };
  }

  totalDocuments(): number {
    let count = 0;
    for (const col of this.collections.values()) {
      count += col.size;
    }
    return count;
  }

  stats(): Record<string, unknown> {
    const collectionsObj: Record<string, number> = {};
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

  isClosed(): boolean {
    return this.closed;
  }

  /** Checkpoints, closes the WAL, and releases the data-directory lock. Idempotent. */
  close(): void {
    if (this.closed) return;
    if (this.autoCompactTimer) {
      clearInterval(this.autoCompactTimer);
      this.autoCompactTimer = null;
    }
    try {
      this.compact();
    } catch (err) {
      logger.error("AegisDB final compaction failed (WAL kept for replay):", err);
    }
    this.closed = true;
    this.wal.close();
    this.lock.release();
  }
}
