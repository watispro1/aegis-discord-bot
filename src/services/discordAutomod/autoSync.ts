/**
 * Keeps a server's Discord AutoMod rules in step with its Thalor automod
 * settings. Every save (slash command, dashboard, preset, settings import)
 * goes through updateAutomodConfig, which tells this module; a sync then runs
 * once the edits stop for DEBOUNCE_MS, and only in servers that turned the
 * native rules on. A run that hits the service's cooldown is tried again a
 * few times, then left for the next change or a manual /automod discord sync.
 * When Thalor leaves a server its stored rule IDs are dropped (see below).
 */
import { Events, type Client } from "discord.js";
import { onAutomodConfigSaved } from "../automod";
import { logger } from "../../utils/logger";
import { runNativeForGuild, type NativeOutcome, type NativeRequest } from "./service";
import { forgetRulesOnLeave, mongoNativeStore, type NativeStore } from "./store";

export const DEBOUNCE_MS = 10_000;
export const MAX_ATTEMPTS = 3;

export interface AutoSyncDeps {
  store: NativeStore;
  /** Runs the sync for one server; null when Thalor is not in it any more. */
  run(guildId: string, req: NativeRequest): Promise<NativeOutcome | null>;
  /** Thalor's own user, named as the actor in the audit log. */
  actor(): { id: string; name: string };
  setTimer?: (fn: () => void, ms: number) => unknown;
  clearTimer?: (handle: unknown) => void;
}

export interface AutoSyncer {
  /** A server's automod settings changed: sync after the debounce. */
  schedule(guildId: string): void;
  /** Drop a pending sync (Thalor left the server). */
  cancel(guildId: string): void;
  /** Drop every pending sync (process shutdown). */
  cancelAll(): void;
  /** Servers with a sync waiting (tests). */
  pending(): string[];
}

export function createAutoSyncer(deps: AutoSyncDeps): AutoSyncer {
  const timers = new Map<string, unknown>();
  const setTimer = deps.setTimer ?? ((fn, ms) => {
    const t = setTimeout(fn, ms);
    t.unref?.();
    return t;
  });
  const clearTimer = deps.clearTimer ?? (h => clearTimeout(h as ReturnType<typeof setTimeout>));

  const queue = (guildId: string, attempt: number, delay: number) => {
    const old = timers.get(guildId);
    if (old !== undefined) clearTimer(old);
    timers.set(guildId, setTimer(() => {
      timers.delete(guildId);
      void fire(guildId, attempt);
    }, delay));
  };

  async function fire(guildId: string, attempt: number): Promise<void> {
    try {
      const state = await deps.store.get(guildId);
      if (!state.settings.active) return;
      const outcome = await deps.run(guildId, { op: "sync", actor: deps.actor(), source: "auto" });
      if (outcome?.refused === "busy" && attempt < MAX_ATTEMPTS && !timers.has(guildId)) {
        queue(guildId, attempt + 1, DEBOUNCE_MS);
      } else if (outcome && !outcome.ok && outcome.refused !== "busy") {
        logger.info(`Automatic Discord AutoMod sync in ${guildId} did not finish: ${outcome.message ?? "unknown reason"}`);
      }
    } catch (err) {
      logger.warn(`Automatic Discord AutoMod sync failed in ${guildId}:`, err);
    }
  }

  return {
    schedule: guildId => queue(guildId, 1, DEBOUNCE_MS),
    cancel(guildId) {
      const t = timers.get(guildId);
      if (t !== undefined) clearTimer(t);
      timers.delete(guildId);
    },
    cancelAll() {
      for (const t of timers.values()) clearTimer(t);
      timers.clear();
    },
    pending: () => [...timers.keys()],
  };
}

let live: AutoSyncer | null = null;

/** Wire automatic syncs to the live client. Called once at startup. */
export function startNativeAutoSync(client: Client): AutoSyncer {
  if (live) return live;
  live = createAutoSyncer({
    store: mongoNativeStore,
    run: async (guildId, req) => {
      const guild = client.guilds.cache.get(guildId);
      return guild ? runNativeForGuild(client, guild, req) : null;
    },
    actor: () => ({ id: client.user?.id ?? "0", name: "Thalor (automod settings changed)" }),
  });
  const syncer = live;
  onAutomodConfigSaved(guildId => syncer.schedule(guildId));
  // Discord keeps the rules Thalor made after Thalor is removed, and a bot that
  // has left can't delete them. Stop syncing and drop the stored rule IDs now;
  // the rest of the record goes with the server's data after the grace period.
  client.on(Events.GuildDelete, guild => {
    if (!guild.available) return;
    syncer.cancel(guild.id);
    forgetRulesOnLeave(mongoNativeStore, guild.id)
      .catch(err => logger.warn(`Could not clear Discord AutoMod state for ${guild.id}:`, err));
  });
  return syncer;
}

/** Drop a pending automatic sync for a server Thalor left. */
export function cancelNativeAutoSync(guildId: string): void {
  live?.cancel(guildId);
}

/** Cancel every pending automatic sync timer during graceful shutdown. */
export function stopNativeAutoSync(): void {
  live?.cancelAll();
  live = null;
}
