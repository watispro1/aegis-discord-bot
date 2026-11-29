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
import { logger } from "../../utils/logger";
import { queueMissingGuilds, runDuePurges } from "./departures";
import { summarizePurge, type AegisEngineLike } from "./purge";
import { AEGIS_RETENTION, MONGO_GUILD_STORES, mongoModel, type GuildModel } from "./registry";

const DAY_MS = 86_400_000;
export const RETENTION_SWEEP_INTERVAL_MS = 6 * 60 * 60_000;
const FIRST_SWEEP_DELAY_MS = 2 * 60_000;

export interface SweepDeps {
  model(name: string): GuildModel;
  aegis(): AegisEngineLike | null;
}

export interface SweepResult {
  store: string;
  deleted: number;
  error?: string;
}

/** Deletes the AegisDB case and warning copies past their window, and the case references that pointed at them. */
export function sweepAegisDb(engine: AegisEngineLike, nowMs: number): SweepResult[] {
  const out: SweepResult[] = [];
  const goneCases = new Set<string>();
  for (const [col, rule] of Object.entries(AEGIS_RETENTION) as [keyof typeof AEGIS_RETENTION, { field: string; days: number }][]) {
    const cutoff = nowMs - rule.days * DAY_MS;
    let deleted = 0;
    for (const [key, value] of engine.prefixScan(col, "")) {
      const at = (value as Record<string, unknown> | null)?.[rule.field];
      if (typeof at !== "number" || at >= cutoff) continue;
      if (!engine.delete(col, key)) continue;
      deleted++;
      if (col === "cases") goneCases.add(key.split(":").slice(1, 3).join(":"));
    }
    out.push({ store: `aegisdb:${col}`, deleted });
  }
  let refs = 0;
  for (const [key, value] of engine.prefixScan("case_refs", "")) {
    const guildId = key.split(":")[1];
    if (goneCases.has(`${guildId}:${String(value)}`) && engine.delete("case_refs", key)) refs++;
  }
  out.push({ store: "aegisdb:case_refs", deleted: refs });
  return out;
}

/** One pass over every documented window. Never throws. */
export async function sweepRetention(nowMs = Date.now(), deps: SweepDeps = { model: mongoModel, aegis: getAegisDbEngine }): Promise<SweepResult[]> {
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
    if (engine) out.push(...sweepAegisDb(engine, nowMs));
  } catch (err) {
    out.push({ store: "aegisdb", deleted: 0, error: err instanceof Error ? err.message : String(err) });
  }
  return out;
}

let firstTimer: ReturnType<typeof setTimeout> | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let running = false;
let reconciled = false;

async function savedGuildIds(): Promise<string[]> {
  return (await mongoModel("GuildConfig").distinct("guildId", {})).map(String);
}

async function tick(client: Client): Promise<void> {
  if (running) return;
  running = true;
  try {
    const swept = await sweepRetention();
    const removed = swept.filter(s => s.deleted > 0 || s.error);
    if (removed.length) logger.info(`Retention sweep: ${removed.map(s => s.error ? `${s.store} failed (${s.error})` : `${s.store} ${s.deleted}`).join(", ")}`);
    if (!client.isReady()) return;
    if (!reconciled) {
      reconciled = true;
      const queued = await queueMissingGuilds(id => client.guilds.cache.has(id), client.guilds.cache.size, savedGuildIds);
      if (queued) logger.info(`Queued data deletion for ${queued} server(s) Aegis is no longer in.`);
    }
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
