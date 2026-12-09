/**
 * Rotated AegisDB snapshots: `ts-snapshot.<ts>.json`, newest three kept.
 *
 * Every compaction writes a new file (temp, fsync, rename, fsync dir) and then
 * prunes the oldest. Loading tries the newest first and falls back to older
 * ones, so one damaged snapshot no longer stops the bot or loses everything.
 * The legacy single `ts-snapshot.json` is read as the oldest candidate and
 * removed once three rotated snapshots exist.
 */
import fs from "node:fs";
import path from "node:path";
import type { CollectionName } from "./types";
import { logger } from "../../utils/logger";
import { writeChunksAtomic } from "./atomicFile";

export type SnapshotData = Record<CollectionName, Record<string, unknown>>;
/** What a snapshot is written from: plain objects, or the engine's live maps. */
export type SnapshotSource =
  | SnapshotData
  | ReadonlyMap<string, ReadonlyMap<string, unknown>>;

function entriesOf<V>(v: ReadonlyMap<string, V> | Record<string, V>): Iterable<[string, V]> {
  return v instanceof Map ? v.entries() : Object.entries(v as Record<string, V>);
}

/**
 * The snapshot as JSON text in pieces, one record at a time. Joined, the pieces
 * equal `JSON.stringify` of the same data (a record whose value is undefined is
 * left out, as JSON.stringify does), so the files read back exactly as before.
 */
export function* snapshotJsonChunks(data: SnapshotSource): Generator<string> {
  yield "{";
  let firstCol = true;
  const collections: ReadonlyMap<string, ReadonlyMap<string, unknown> | Record<string, unknown>> | SnapshotData = data;
  for (const [name, records] of entriesOf<ReadonlyMap<string, unknown> | Record<string, unknown>>(collections)) {
    yield `${firstCol ? "" : ","}${JSON.stringify(name)}:{`;
    firstCol = false;
    let firstRec = true;
    for (const [key, value] of entriesOf<unknown>(records)) {
      const json = JSON.stringify(value);
      if (json === undefined) continue;
      yield `${firstRec ? "" : ","}${JSON.stringify(key)}:${json}`;
      firstRec = false;
    }
    yield "}";
  }
  yield "}";
}

export const LEGACY_SNAPSHOT_FILE = "ts-snapshot.json";
export const SNAPSHOTS_KEPT = 3;
const ROTATED = /^ts-snapshot\.(\d+)\.json$/;

export function snapshotFileName(ts: number): string {
  return `ts-snapshot.${ts}.json`;
}

interface Candidate {
  file: string;
  /** Sort key; the legacy file sorts before every rotated one. */
  ts: number;
}

/** Snapshot files in `dir`, newest first. */
export function listSnapshots(dir: string): Candidate[] {
  let names: string[];
  try {
    names = fs.readdirSync(dir);
  } catch {
    return [];
  }
  const out: Candidate[] = [];
  for (const name of names) {
    const m = ROTATED.exec(name);
    if (m) out.push({ file: name, ts: Number(m[1]) });
    else if (name === LEGACY_SNAPSHOT_FILE) out.push({ file: name, ts: -1 });
  }
  return out.sort((a, b) => b.ts - a.ts);
}

function isSnapshotData(v: unknown): v is SnapshotData {
  return !!v && typeof v === "object" && !Array.isArray(v);
}

/**
 * Loads the newest snapshot that parses. Logs an error naming every skipped
 * file when it has to fall back. Returns null when there is no snapshot at all
 * and throws when snapshots exist but none parses (refuse to start empty).
 */
export function loadNewestSnapshot(dir: string): SnapshotData | null {
  const candidates = listSnapshots(dir);
  if (candidates.length === 0) return null;
  const failed: string[] = [];
  for (const c of candidates) {
    try {
      const parsed: unknown = JSON.parse(fs.readFileSync(path.join(dir, c.file), "utf8"));
      if (!isSnapshotData(parsed)) throw new Error("not a snapshot object");
      if (failed.length > 0) {
        logger.error(
          `AegisDB SNAPSHOT FALLBACK: ${failed.join("; ")}. Loaded the older ${c.file} instead; ` +
            `writes made between that snapshot and the newest one may be missing. Damaged file(s) left in place for inspection.`,
        );
      }
      return parsed;
    } catch (err) {
      failed.push(`${c.file} unreadable (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  throw new Error(`AegisDB: no snapshot in ${dir} could be read: ${failed.join("; ")}`);
}

/** Writes a new rotated snapshot and prunes all but the newest SNAPSHOTS_KEPT. */
export function writeRotatedSnapshot(dir: string, data: SnapshotSource, now = Date.now()): string {
  fs.mkdirSync(dir, { recursive: true });
  const existing = listSnapshots(dir);
  // Keep names strictly increasing even when two compactions share a millisecond.
  const ts = Math.max(now, (existing[0]?.ts ?? -1) + 1);
  const file = snapshotFileName(ts);
  writeChunksAtomic(path.join(dir, file), snapshotJsonChunks(data));
  pruneSnapshots(dir);
  return file;
}

function pruneSnapshots(dir: string): void {
  const all = listSnapshots(dir);
  const rotated = all.filter((c) => c.ts >= 0);
  // The legacy file is a fallback only until three rotated snapshots exist.
  const drop = all.slice(SNAPSHOTS_KEPT).concat(rotated.length >= SNAPSHOTS_KEPT ? all.filter((c) => c.ts < 0) : []);
  for (const c of new Set(drop)) {
    try {
      fs.rmSync(path.join(dir, c.file), { force: true });
    } catch (err) {
      logger.warn(`AegisDB: could not remove old snapshot ${c.file}:`, err);
    }
  }
}
