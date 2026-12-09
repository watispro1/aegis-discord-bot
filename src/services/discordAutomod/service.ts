/**
 * Set up, sync and remove a server's Discord-native AutoMod rules, from a
 * slash command or the dashboard. `runNative` holds the logic with every
 * dependency passed in; `runNativeForGuild` wires it to the live client.
 *
 * One run per server at a time, and at most one every COOLDOWN_MS, so a
 * double click or two staff members at once can't race or spam Discord's API.
 */
import type { Client, Guild } from "discord.js";
import { getAutomodConfig, type AutomodConfig } from "../automod";
import { sendGuildLog } from "../logging";
import { logger } from "../../utils/logger";
import { buildNativePlan, RECOMMENDED_KINDS, DEFAULT_PRESETS, LIMITS, type GuildFacts, type NativeKind } from "./plan";
import { applyPlan, removeOwned, type RulesApi, type SyncResult } from "./sync";
import { botCanManageGuild, discordRulesApi, guildFacts, MANAGE_SERVER_HELP } from "./discordApi";
import { mongoNativeStore, type NativeStore } from "./store";

export type NativeOp = "setup" | "sync" | "remove";
export type NativeSource = "command" | "dashboard" | "preset" | "auto";

export interface NativeRequest {
  op: NativeOp;
  actor: { id: string; name: string };
  source: NativeSource;
  /** Setup only: kinds to add or leave out on top of the recommended set. */
  kinds?: Partial<Record<NativeKind, boolean>>;
  /** Setup only: the text shown to a member whose message is blocked. */
  customMessage?: string | null;
}

export interface NativeOutcome {
  ok: boolean;
  /** Why nothing ran (permission, cooldown, not set up). */
  refused?: "missing_permission" | "busy" | "not_set_up";
  message?: string;
  result?: SyncResult;
}

export interface NativeDeps {
  guildId: string;
  botId: string;
  canManageGuild: boolean;
  api: RulesApi;
  store: NativeStore;
  automod: () => Promise<AutomodConfig>;
  facts: () => Promise<GuildFacts>;
  /** Posts the summary to the server's log channel. */
  log?: (title: string, lines: string[]) => Promise<void>;
  now?: () => number;
}

export const COOLDOWN_MS = 15_000;
const running = new Set<string>();
const lastRun = new Map<string, number>();

/** Forget cooldowns (tests). */
export function resetNativeCooldowns(): void {
  running.clear();
  lastRun.clear();
}

const OP_VERB: Record<NativeOp, string> = { setup: "set up", sync: "synced", remove: "removed" };

export async function runNative(deps: NativeDeps, req: NativeRequest): Promise<NativeOutcome> {
  if (!deps.canManageGuild) return { ok: false, refused: "missing_permission", message: MANAGE_SERVER_HELP };
  const now = deps.now?.() ?? Date.now();
  const last = lastRun.get(deps.guildId) ?? 0;
  if (running.has(deps.guildId) || now - last < COOLDOWN_MS) {
    const wait = Math.max(1, Math.ceil((COOLDOWN_MS - (now - last)) / 1000));
    return { ok: false, refused: "busy", message: `Discord AutoMod rules were just changed for this server. Try again in ${wait} seconds.` };
  }
  running.add(deps.guildId);
  try {
    const state = await deps.store.get(deps.guildId);
    if (req.op === "sync" && !state.settings.active) {
      return { ok: false, refused: "not_set_up", message: "Discord AutoMod isn't set up for this server yet. Run `/automod discord setup` first." };
    }
    lastRun.set(deps.guildId, now);
    const reason = `Thalor: Discord AutoMod ${OP_VERB[req.op]} by ${req.actor.name} (${req.actor.id}) via ${req.source}`;

    let result: SyncResult;
    if (req.op === "remove") {
      result = await removeOwned(deps.api, deps.botId, state.ruleIds, reason);
      if (!result.failure) state.settings.active = false;
    } else {
      if (req.op === "setup") {
        state.settings.active = true;
        state.settings.kinds = { ...(state.settings.kinds ?? RECOMMENDED_KINDS), ...(req.kinds ?? {}) };
        if (!state.settings.presets.length) state.settings.presets = [...DEFAULT_PRESETS];
        if (req.customMessage !== undefined) state.settings.customMessage = req.customMessage?.trim().slice(0, LIMITS.customMessage) || null;
      }
      const plan = buildNativePlan(await deps.automod(), state.settings, await deps.facts());
      result = await applyPlan(deps.api, plan, deps.botId, state.ruleIds, reason);
    }

    state.ruleIds = result.ruleIds;
    state.lastSyncAt = new Date(now);
    state.lastSyncBy = req.actor.id;
    state.lastError = result.failure?.message ?? null;
    await deps.store.save(deps.guildId, state);
    await deps.log?.(`Discord AutoMod ${OP_VERB[req.op]}`, [
      `**By:** ${req.actor.name} (<@${req.actor.id}>) via ${req.source}`,
      `**Rules:** ${result.created} created · ${result.updated} updated · ${result.deleted} removed · ${result.unchanged} unchanged`,
      ...(result.failure ? [`**Stopped:** ${result.failure.message}`] : []),
    ]).catch(() => undefined);
    if (result.failure?.kind === "missing_permission") return { ok: false, refused: "missing_permission", message: result.failure.message, result };
    return { ok: !result.failure, result, message: result.failure?.message };
  } finally {
    running.delete(deps.guildId);
  }
}

/** NativeDeps for a live server. */
export function liveNativeDeps(client: Client, guild: Guild): NativeDeps {
  return {
    guildId: guild.id,
    botId: client.user?.id ?? "",
    canManageGuild: botCanManageGuild(guild),
    api: discordRulesApi(client, guild.id),
    store: mongoNativeStore,
    automod: () => getAutomodConfig(guild.id),
    facts: () => guildFacts(guild),
    log: async (title, lines) => {
      await sendGuildLog(client, guild.id, { title, color: 0x5865F2, description: lines.join("\n") }, "modActions");
    },
  };
}

export async function runNativeForGuild(client: Client, guild: Guild, req: NativeRequest): Promise<NativeOutcome> {
  try {
    return await runNative(liveNativeDeps(client, guild), req);
  } catch (err) {
    logger.error(`Discord AutoMod ${req.op} failed in guild ${guild.id}`, err);
    return { ok: false, message: "Couldn't reach Discord or the database just now. Nothing more was changed; try again in a minute." };
  }
}
