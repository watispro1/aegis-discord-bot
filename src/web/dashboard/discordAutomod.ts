/**
 * What the dashboard needs for the Discord AutoMod card, behind an interface
 * so route tests can pass a fake. The live version reads the stored state and
 * runs set up / sync / remove through the same service as /automod discord.
 */
import type { Client } from "discord.js";
import { botCanManageGuild } from "../../services/discordAutomod/discordApi";
import { KIND_LABELS, NATIVE_KINDS } from "../../services/discordAutomod/plan";
import { runNativeForGuild, type NativeOp, type NativeOutcome } from "../../services/discordAutomod/service";
import { mongoNativeStore } from "../../services/discordAutomod/store";
import type { DiscordAutomodCardState } from "./views/discordAutomodCard";

export interface DiscordAutomodDashboard {
  card(guildId: string): Promise<DiscordAutomodCardState | null>;
  run(guildId: string, op: NativeOp, actor: { id: string; name: string }): Promise<NativeOutcome>;
}

/** The lines shown under the card after a button press. Pure. */
export function outcomeLines(outcome: NativeOutcome, op: NativeOp): string[] {
  if (!outcome.result) return [outcome.message ?? "Nothing was changed."];
  const r = outcome.result;
  const done = op === "remove" ? "Removed Thalor's Discord AutoMod rules." : op === "setup" ? "Discord AutoMod is set up." : "Discord AutoMod rules synced.";
  return [
    outcome.ok ? done : `Stopped part way: ${outcome.message ?? "Discord refused a change."}`,
    `Created ${r.created}, updated ${r.updated}, removed ${r.deleted}, unchanged ${r.unchanged}.`,
    ...r.notes.slice(0, 6),
  ];
}

export function liveDiscordAutomod(client: Client): DiscordAutomodDashboard {
  return {
    async card(guildId) {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) return null;
      const state = await mongoNativeStore.get(guildId);
      return {
        botCanManage: botCanManageGuild(guild),
        active: state.settings.active,
        ruleCount: Object.keys(state.ruleIds).length,
        kinds: NATIVE_KINDS.filter(k => state.settings.kinds[k]).map(k => KIND_LABELS[k]),
        lastSyncAt: state.lastSyncAt,
        lastError: state.lastError,
      };
    },
    async run(guildId, op, actor) {
      const guild = client.guilds.cache.get(guildId);
      if (!guild) return { ok: false, message: "Thalor is not in this server." };
      return runNativeForGuild(client, guild, { op, actor, source: "dashboard" });
    },
  };
}
