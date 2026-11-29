/**
 * Server deletion and retention inside AegisDB.
 *
 * These run wherever the engine lives: in the bot's own process, or in an
 * external AegisDB server reached over HTTP (AEGIS_BACKEND_URL), which calls
 * them from its `/api/guilds/:guildId/data` and `/api/db/retention` routes.
 */
import type { AegisDbEngine } from "./engine";
import type { CollectionName } from "./types";

/** The engine surface these functions need, so tests can pass a fake. */
export type AegisEngineLike = Pick<AegisDbEngine, "prefixScan" | "delete">;

export interface AegisSweepResult {
  store: string;
  deleted: number;
}

const DAY_MS = 86_400_000;
const YEAR = 365;

/** AegisDB collections. Every key is `<kind>:<guildId>[:...]`, so the purge matches on the second segment. */
export const AEGIS_GUILD_COLLECTIONS: readonly CollectionName[] = [
  "guild_configs", "cases", "warnings", "economy", "starboard", "tickets", "reminders", "counters", "case_refs",
];

/** AegisDB copies with a documented window: the same year as their Mongo originals. */
export const AEGIS_RETENTION: Readonly<Partial<Record<CollectionName, { field: string; days: number }>>> = {
  cases: { field: "created_at", days: YEAR },
  warnings: { field: "created_at", days: YEAR },
};

/** Deletes every AegisDB key whose second segment is the guild ID. Returns how many went. */
export function purgeAegisGuild(engine: AegisEngineLike, guildId: string): number {
  let deleted = 0;
  for (const col of AEGIS_GUILD_COLLECTIONS) {
    for (const [key] of engine.prefixScan(col, "")) {
      if (key.split(":")[1] === guildId && engine.delete(col, key)) deleted++;
    }
  }
  return deleted;
}

/** Guild IDs that have at least one AegisDB key. */
export function aegisGuildIds(engine: Pick<AegisDbEngine, "prefixScan">): string[] {
  const ids = new Set<string>();
  for (const col of AEGIS_GUILD_COLLECTIONS) {
    for (const [key] of engine.prefixScan(col, "")) {
      const id = key.split(":")[1];
      if (id) ids.add(id);
    }
  }
  return [...ids];
}

/** Deletes the case and warning copies past their window, and the case references that pointed at them. */
export function sweepAegisRetention(engine: AegisEngineLike, nowMs: number): AegisSweepResult[] {
  const out: AegisSweepResult[] = [];
  const goneCases = new Set<string>();
  for (const [col, rule] of Object.entries(AEGIS_RETENTION) as [CollectionName, { field: string; days: number }][]) {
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
