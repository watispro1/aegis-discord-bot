/**
 * The retention sweep: deletes rows older than the windows the privacy page
 * promises, and runs server deletions that are due.
 *
 * Most Mongo collections also have a TTL index for the same window; the sweep
 * does not rely on it, because a TTL index only works once it has been built
 * and nothing else checks that it was. AegisDB has no TTL at all, and the
 * watchlist has no index on its expiry, so the sweep is what enforces those.
 */
import type { Client } from "discord.js";
import { getAegisDbEngine } from "../../database/aegisDb";
import { aegisGuildIds, sweepAegisRetention } from "../../database/aegisDb/guildData";
import { logger } from "../../utils/logger";
import { queueMissingGuilds, runDuePurges } from "./departures";
import { configuredAegisRemote, summarizePurge, type AegisEngineLike, type AegisRemote } from "./purge";
import { MONGO_GUILD_STORES, mongoModel, type GuildModel } from "./registry";

const DAY_MS = 86_400_000;
export const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60_000;
const FIRST_SWEEP_DELAY_MS = 2 * 60_000;

export interface SweepDeps {
  model(name: string): GuildModel;
  aegis(): AegisEngineLike | null;
  /** Used when there is no in-process engine. Leave out for no external AegisDB. */
  aegisRemote?(): AegisRemote | null;
}

const defaultSweepDeps = (): SweepDeps => ({ model: mongoModel, aegis: getAegisDbEngine, aegisRemote: configuredAegisRemote });

export interface SweepResult {
  store: string;
  deleted: number;
  error?: string;
}

/** One pass over every documented window. Never throws. */
export async function sweepRetention(nowMs = Date.now(), deps: SweepDeps = defaultSweepDeps()): Promise<SweepResult[]> {
  const out: SweepResult[] = [];
  for (const store of MONGO_GUILD_STORES) {
    if (!store.retention) continue;
    const cutoff = new Date(nowMs - store.retention.days * DAY_MS);
    try {
      const res = await deps.model(store.model).deleteMany({ [store.retention.field]: { $lt: cutoff } });
      out.push({ store: store.model, deleted: res.deletedCount ?? 0 });
    } catch (err) {
      out.push({ store: store.model, deleted: 0, error: err instanceof Error ? err.message : String(err) });
    }
  }
  try {
    const engine = deps.aegis();
    const remote = engine ? null : deps.aegisRemote?.() ?? null;
    if (engine) out.push(...sweepAegisRetention(engine, nowMs));
    else if (remote) {
      const res = await remote.sweepRetention();
      if (res) out.push(...res.results);
      else out.push({ store: "aegisdb", deleted: 0, error: "the external AegisDB does not support the retention sweep; update it" });
    }
  } catch (err) {
    out.push({ store: "aegisdb", deleted: 0, error: err instanceof Error ? err.message : String(err) });
  }
  return out;
}

let firstTimer: ReturnType<typeof setTimeout> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;

/**
 * Every server ID with data in a store the purge clears, so a server that
 * only has, say, moderation cases and never saved settings is found too.
 * Skips the stores a leave deletion keeps or that only record the deletion.
 */
export async function storedGuildIds(deps: SweepDeps = defaultSweepDeps()): Promise<string[]> {
  const ids = new Set<string>();
  for (const store of MONGO_GUILD_STORES) {
    if (store.keepOnLeave || store.last) continue;
    for (const id of await deps.model(store.model).distinct("guildId", {})) if (id) ids.add(String(id));
  }
  const engine = deps.aegis();
  if (engine) for (const id of aegisGuildIds(engine)) ids.add(id);
  return [...ids];
}

/**
 * Runs `reconcile` until it succeeds once. A failed run (say the database was
 * down at startup) is tried again on the next sweep instead of being dropped.
 */
export function onceUntilSuccess(reconcile: () => Promise<void>): () => Promise<void> {
  let done = false;
  return async () => {
    if (done) return;
    await reconcile();
    done = true;
  };
}

let reconcileOffline: (() => Promise<void>) | null = null;

async function tick(client: Client): Promise<void> {
  if (running) return;
  running = true;
  try {
    const swept = await sweepRetention();
    const removed = swept.filter(s => s.deleted > 0 || s.error);
    if (removed.length) logger.info(`Retention sweep: ${removed.map(s => s.error ? `${s.store} failed (${s.error})` : `${s.store} ${s.deleted}`).join(", ")}`);
    if (!client.isReady()) return;
    reconcileOffline ??= onceUntilSuccess(async () => {
      const queued = await queueMissingGuilds(id => client.guilds.cache.has(id), client.guilds.cache.size, () => storedGuildIds());
      if (queued) logger.info(`Queued data deletion for ${queued} server(s) Aegis is no longer in.`);
    });
    await reconcileOffline().catch(err => logger.warn("Offline departure check failed; retrying on the next sweep:", err));
    const due = await runDuePurges(id => client.guilds.cache.has(id));
    for (const id of due.cancelled) logger.info(`Data deletion for ${id} cancelled: Aegis is back in that server.`);
    for (const r of due.purged) logger.info(`Deleted data for ${r.guildId} (${r.reason}): ${summarizePurge(r)}`);
  } catch (err) {
    logger.warn("Retention sweep failed:", err);
  } finally {
    running = false;
  }
}

/** Starts the sweep: once shortly after startup, then every six hours. Safe to call twice. */
export function startRetentionSweep(client: Client): void {
  stopRetentionSweep();
  firstTimer = setTimeout(() => { void tick(client); }, FIRST_SWEEP_DELAY_MS);
  firstTimer.unref?.();
  timer = setInterval(() => { void tick(client); }, RETENTION_SWEEP_INTERVAL_MS);
  timer.unref?.();
}

export function stopRetentionSweep(): void {
  if (firstTimer) clearTimeout(firstTimer);
  if (timer) clearInterval(timer);
  firstTimer = timer = null;
}
