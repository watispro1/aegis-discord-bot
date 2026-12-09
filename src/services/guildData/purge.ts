/**
 * Deletes everything Thalor keeps about one server, store by store.
 *
 * Idempotent: every step deletes by guild ID, so running it again after a
 * partial failure finishes the job and reports zero for stores already clean.
 * One failing store does not stop the others; the pending-purge record (the
 * `last` store) is kept until a run succeeds everywhere, so the retention
 * sweep retries.
 */
import { aegisDbEnabled, externalBackendUrl, getAegisDbEngine } from "../../database/aegisDb";
import { purgeAegisGuild, type AegisEngineLike, type AegisSweepResult } from "../../database/aegisDb/guildData";
import { getAegisDbClient } from "../../database/aegisDbClient";
import { dropMirrorJobsForGuild } from "../aegisMirror";
import { dropGuildActivity } from "../memberActivity";
import { cancelGuildRechecks } from "../lowTrustSync";
import { invalidateGuildConfig } from "../configuration";
import { forgetAutomodConfig } from "../automod";
import { forgetAutoResponders } from "../autoResponderService";
import { forgetStarboardConfig } from "../starboard";
import { clearTrustCache } from "../trustService";
import { syncActiveWatches } from "../watchlistCache";
import { cancelTask } from "../schedulerRunner";
import { cancelGiveawayTimer } from "../giveawayService";
import { aegisFramework } from "../../framework/aegis";
import { forgetChannelFeatures } from "../channelFeatureMemory";
import {
  AEGIS_GUILD_COLLECTIONS, MEMORY_GUILD_STORES, MONGO_GUILD_STORES, mongoModel,
  type GuildModel, type MemoryStoreName, type MongoGuildStore,
} from "./registry";

/** `left`: Thalor was removed from the server. `request`: the owner asked for deletion. */
export type PurgeReason = "left" | "request";

export interface StoreResult {
  store: string;
  deleted: number;
  error?: string;
  skipped?: string;
}

export interface PurgeReport {
  guildId: string;
  reason: PurgeReason;
  complete: boolean;
  total: number;
  stores: StoreResult[];
}

export type { AegisEngineLike };

/**
 * An external AegisDB server (AEGIS_BACKEND_URL). Each call answers null when
 * the server does not know the route, which counts as a failure so the
 * deletion stays queued.
 */
export interface AegisRemote {
  purgeGuild(guildId: string): Promise<{ deleted: number } | null>;
  sweepRetention(): Promise<{ results: AegisSweepResult[] } | null>;
}

/** The external AegisDB this process writes to, or null when it uses the in-process engine. */
export function configuredAegisRemote(): AegisRemote | null {
  return externalBackendUrl() ? getAegisDbClient() : null;
}

export interface PurgeDeps {
  model(name: string): GuildModel;
  aegis(): AegisEngineLike | null;
  /** Used when there is no in-process engine. Leave out for no external AegisDB. */
  aegisRemote?(): AegisRemote | null;
  memory: Record<MemoryStoreName, (guildId: string) => number | Promise<number>>;
  cancelTask(id: string): boolean;
  cancelGiveaway(messageId: string): boolean;
}

export function defaultPurgeDeps(): PurgeDeps {
  return {
    model: mongoModel,
    aegis: getAegisDbEngine,
    aegisRemote: configuredAegisRemote,
    cancelTask,
    cancelGiveaway: cancelGiveawayTimer,
    memory: {
      mirror: dropMirrorJobsForGuild,
      activity: dropGuildActivity,
      lowTrust: cancelGuildRechecks,
      configCache: (g) => { invalidateGuildConfig(g); return 0; },
      automodCache: (g) => { forgetAutomodConfig(g); return 0; },
      responderCache: (g) => { forgetAutoResponders(g); return 0; },
      starboardCache: (g) => { forgetStarboardConfig(g); return 0; },
      trustCache: (g) => { clearTrustCache(g); return 0; },
      watchlistCache: async () => { await syncActiveWatches(); return 0; },
      // Through the framework's write queue: waits for a settings save already on its way, then clears the cache.
      frameworkCache: (g) => aegisFramework.config.reset(g),
      channelFeatureCache: forgetChannelFeatures,
    },
  };
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 300);

async function cancelTimers(store: MongoGuildStore, model: GuildModel, filter: Record<string, unknown>, deps: PurgeDeps): Promise<void> {
  if (store.timers === "scheduler") {
    for (const id of await model.distinct("_id", filter)) deps.cancelTask(String(id));
  } else if (store.timers === "giveaway") {
    for (const id of await model.distinct("messageId", filter)) deps.cancelGiveaway(String(id));
  }
}

async function purgeMongoStore(store: MongoGuildStore, guildId: string, deps: PurgeDeps, reason: PurgeReason = "request"): Promise<StoreResult> {
  try {
    const model = deps.model(store.model);
    const keep = reason === "request" ? store.keepOnRequest : undefined;
    const filter = keep ? { guildId, $nor: [keep.filter] } : { guildId };
    await cancelTimers(store, model, filter, deps);
    const res = await model.deleteMany(filter);
    const kept = keep ? (await model.distinct("_id", { guildId, ...keep.filter })).length : 0;
    return { store: store.model, deleted: res.deletedCount ?? 0, ...(kept ? { skipped: `${kept} ${keep!.reason}` } : {}) };
  } catch (err) {
    return { store: store.model, deleted: 0, error: errorText(err) };
  }
}

/**
 * AegisDB: the in-process engine when this process runs one, otherwise the
 * external server. Skipped only when there is neither.
 */
async function purgeAegisStore(guildId: string, deps: PurgeDeps): Promise<StoreResult> {
  try {
    const engine = deps.aegis();
    if (engine) return { store: "aegisdb", deleted: purgeAegisGuild(engine, guildId) };
    const remote = deps.aegisRemote?.() ?? null;
    if (!remote) return { store: "aegisdb", deleted: 0, skipped: aegisDbEnabled() ? "not running in this process" : "turned off (AEGIS_DB_ENABLED is not true)" };
    const res = await remote.purgeGuild(guildId);
    if (!res) return { store: "aegisdb", deleted: 0, error: "the external AegisDB does not support server deletion; update it" };
    return { store: "aegisdb", deleted: Number(res.deleted) || 0 };
  } catch (err) {
    return { store: "aegisdb", deleted: 0, error: errorText(err) };
  }
}

async function runMemory(when: "before" | "after", guildId: string, deps: PurgeDeps): Promise<StoreResult[]> {
  const out: StoreResult[] = [];
  for (const m of MEMORY_GUILD_STORES.filter(s => s.when === when)) {
    try {
      out.push({ store: `memory:${m.name}`, deleted: await deps.memory[m.name](guildId) });
    } catch (err) {
      out.push({ store: `memory:${m.name}`, deleted: 0, error: errorText(err) });
    }
  }
  return out;
}

/** Deletes every record Thalor holds for `guildId`. Never throws; failures are in the report. */
export async function purgeGuildData(guildId: string, reason: PurgeReason, deps: PurgeDeps = defaultPurgeDeps()): Promise<PurgeReport> {
  if (!/^\d{15,22}$/.test(guildId)) throw new Error("Invalid guild ID");
  const stores: StoreResult[] = [...await runMemory("before", guildId, deps)];

  for (const store of MONGO_GUILD_STORES) {
    if (store.last) continue;
    if (store.keepOnLeave && reason === "left") {
      stores.push({ store: store.model, deleted: 0, skipped: "kept when Thalor leaves; deleted on request" });
      continue;
    }
    stores.push(await purgeMongoStore(store, guildId, deps, reason));
  }

  stores.push(await purgeAegisStore(guildId, deps));

  stores.push(...await runMemory("after", guildId, deps));

  const failed = stores.some(s => s.error);
  for (const store of MONGO_GUILD_STORES.filter(s => s.last)) {
    stores.push(failed ? { store: store.model, deleted: 0, skipped: "kept so the deletion is retried" } : await purgeMongoStore(store, guildId, deps));
  }

  const complete = !stores.some(s => s.error);
  return { guildId, reason, complete, total: stores.reduce((n, s) => n + s.deleted, 0), stores };
}

/** One line per store that had rows or failed, for logs and the owner's reply. */
export function summarizePurge(report: PurgeReport): string {
  const lines = report.stores.filter(s => s.deleted > 0 || s.error).map(s => s.error ? `${s.store}: failed (${s.error})` : `${s.store}: ${s.deleted}`);
  return `${report.complete ? "complete" : "incomplete"}, ${report.total} record(s)${lines.length ? `; ${lines.join(", ")}` : ""}`;
}
