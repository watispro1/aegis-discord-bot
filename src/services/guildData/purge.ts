/**
 * Deletes everything Aegis keeps about one server, store by store.
 *
 * Idempotent: every step deletes by guild ID, so running it again after a
 * partial failure finishes the job and reports zero for stores already clean.
 * One failing store does not stop the others; the pending-purge record (the
 * `last` store) is kept until a run succeeds everywhere, so the retention
 * sweep retries.
 */
import type { AegisDbEngine } from "../../database/aegisDb/engine";
import { getAegisDbEngine } from "../../database/aegisDb";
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
import {
  AEGIS_GUILD_COLLECTIONS, MEMORY_GUILD_STORES, MONGO_GUILD_STORES, mongoModel,
  type GuildModel, type MemoryStoreName, type MongoGuildStore,
} from "./registry";

/** `left`: Aegis was removed from the server. `request`: the owner asked for deletion. */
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

/** AegisDB engine surface the purge needs. */
export type AegisEngineLike = Pick<AegisDbEngine, "prefixScan" | "delete">;

export interface PurgeDeps {
  model(name: string): GuildModel;
  aegis(): AegisEngineLike | null;
  memory: Record<MemoryStoreName, (guildId: string) => number | Promise<number>>;
  cancelTask(id: string): boolean;
  cancelGiveaway(messageId: string): boolean;
}

export function defaultPurgeDeps(): PurgeDeps {
  return {
    model: mongoModel,
    aegis: getAegisDbEngine,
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
    },
  };
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err)).slice(0, 300);

async function cancelTimers(store: MongoGuildStore, model: GuildModel, guildId: string, deps: PurgeDeps): Promise<void> {
  if (store.timers === "scheduler") {
    for (const id of await model.distinct("_id", { guildId })) deps.cancelTask(String(id));
  } else if (store.timers === "giveaway") {
    for (const id of await model.distinct("messageId", { guildId })) deps.cancelGiveaway(String(id));
  }
}

async function purgeMongoStore(store: MongoGuildStore, guildId: string, deps: PurgeDeps): Promise<StoreResult> {
  try {
    const model = deps.model(store.model);
    await cancelTimers(store, model, guildId, deps);
    const res = await model.deleteMany({ guildId });
    return { store: store.model, deleted: res.deletedCount ?? 0 };
  } catch (err) {
    return { store: store.model, deleted: 0, error: errorText(err) };
  }
}

/** Deletes every AegisDB key whose second segment is the guild ID. */
export function purgeAegisDb(engine: AegisEngineLike, guildId: string): number {
  let deleted = 0;
  for (const col of AEGIS_GUILD_COLLECTIONS) {
    for (const [key] of engine.prefixScan(col, "")) {
      if (key.split(":")[1] === guildId && engine.delete(col, key)) deleted++;
    }
  }
  return deleted;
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

/** Deletes every record Aegis holds for `guildId`. Never throws; failures are in the report. */
export async function purgeGuildData(guildId: string, reason: PurgeReason, deps: PurgeDeps = defaultPurgeDeps()): Promise<PurgeReport> {
  if (!/^\d{15,22}$/.test(guildId)) throw new Error("Invalid guild ID");
  const stores: StoreResult[] = [...await runMemory("before", guildId, deps)];

  for (const store of MONGO_GUILD_STORES) {
    if (store.last) continue;
    if (store.keepOnLeave && reason === "left") {
      stores.push({ store: store.model, deleted: 0, skipped: "kept when Aegis leaves; deleted on request" });
      continue;
    }
    stores.push(await purgeMongoStore(store, guildId, deps));
  }

  try {
    const engine = deps.aegis();
    stores.push(engine ? { store: "aegisdb", deleted: purgeAegisDb(engine, guildId) } : { store: "aegisdb", deleted: 0, skipped: "not running in this process" });
  } catch (err) {
    stores.push({ store: "aegisdb", deleted: 0, error: errorText(err) });
  }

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
