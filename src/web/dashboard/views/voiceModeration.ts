/**
 * "Mod log and /voice" on the Logging settings page (dashboard 3.2.0).
 * Read-only: says where moderation actions (including /voice disconnect,
 * move, mute, deafen and moveall) are posted, whether voice activity is
 * logged, and which of the optional voice permissions Thalor's role has, so
 * a moderator can see why a /voice action would fail before trying it.
 */
import { escapeHtml as esc } from "../../pages";
import type { ChannelOption } from "../botView";
import type { SettingsSnapshot } from "../data";
import { isLogCategoryOn } from "../../../services/logCategories";
import type { GuildContext } from "./layout";

/** Which optional voice permissions Thalor's role has in the server (null: unknown). */
export interface VoicePermissions {
  move: boolean;
  mute: boolean;
  deafen: boolean;
}

export type LogRoute =
  | { state: "off"; why: "logging-off" | "category-off" | "no-channel" }
  | { state: "on"; channelId: string; channelName: string | null; override: boolean };

export interface VoiceModerationState {
  modLog: LogRoute;
  voiceActivity: LogRoute;
  perms: VoicePermissions | null;
}

/** Where one log category is posted, from the saved logging settings. Pure. */
export function logRoute(
  guild: SettingsSnapshot["guild"],
  key: string,
  channels: readonly ChannelOption[],
): LogRoute {
  if (!guild.loggingEnabled) return { state: "off", why: "logging-off" };
  if (!isLogCategoryOn(guild.logCategories, key)) return { state: "off", why: "category-off" };
  const override = guild.logChannels?.[key] || "";
  const channelId = override || guild.loggingChannelId || "";
  if (!channelId) return { state: "off", why: "no-channel" };
  return {
    state: "on",
    channelId,
    channelName: channels.find((c) => c.id === channelId)?.name ?? null,
    override: Boolean(override),
  };
}

export function voiceModerationState(
  snapshot: SettingsSnapshot,
  channels: readonly ChannelOption[],
  perms: VoicePermissions | null,
): VoiceModerationState {
  return {
    modLog: logRoute(snapshot.guild, "modActions", channels),
    voiceActivity: logRoute(snapshot.guild, "voiceEvents", channels),
    perms,
  };
}

const OFF_TEXT: Record<Extract<LogRoute, { state: "off" }>["why"], string> = {
  "logging-off": "Off: logging is switched off for this server.",
  "category-off": "Off: this event type is unticked below.",
  "no-channel": "Off: no log channel is picked.",
};

function routeText(r: LogRoute): string {
  if (r.state === "off") return esc(OFF_TEXT[r.why]);
  const where = r.channelName
    ? `<code class="inline">#${esc(r.channelName)}</code>`
    : `a channel Thalor cannot see (<code class="inline">${esc(r.channelId)}</code>)`;
  return `Posted to ${where}${r.override ? " (its own channel)" : ""}.`;
}

function pill(on: boolean, onLabel: string, offLabel: string): string {
  return `<span class="status-pill ${on ? "on" : "off"}">${esc(on ? onLabel : offLabel)}</span>`;
}

/** The voice permissions Thalor is missing, with the subcommands each one blocks. Pure. */
export function missingVoicePermissions(
  p: VoicePermissions,
): Array<{ name: string; blocks: string }> {
  const out: Array<{ name: string; blocks: string }> = [];
  if (!p.move) out.push({ name: "Move Members", blocks: "/voice disconnect, move and moveall" });
  if (!p.mute) out.push({ name: "Mute Members", blocks: "/voice mute" });
  if (!p.deafen) out.push({ name: "Deafen Members", blocks: "/voice deafen" });
  return out;
}

export function voiceModerationPanel(ctx: GuildContext, s: VoiceModerationState): string {
  const dash = `/dashboard/${esc(ctx.guild.id)}`;
  const missing = s.perms ? missingVoicePermissions(s.perms) : [];
  const permsRow =
    s.perms === null
      ? `<span class="status-pill off">Unknown</span> <span class="muted">Thalor could not read its own permissions in this server right now.</span>`
      : missing.length
        ? `<span class="status-pill off">${missing.length} missing</span> <span class="muted">Give Thalor's role ${missing.map((m) => `<strong>${esc(m.name)}</strong> (for <code class="inline">${esc(m.blocks)}</code>)`).join(", ")}. The rest of /voice works without ${missing.length === 1 ? "it" : "them"}.</span>`
        : `<span class="status-pill on">All set</span> <span class="muted">Thalor can move, mute and deafen members.</span>`;
  return `<section class="panel-card voice-mod" aria-labelledby="voice-mod-h" id="voice-moderation">
    <h2 class="section-title" id="voice-mod-h">Mod log and /voice</h2>
    <p class="muted">Every moderation action, including <a href="/commands#cmd-voice"><code class="inline">/voice</code></a> disconnect, move, mute, deafen and moveall, is posted under <strong>Moderation actions</strong>. Warnings, timeouts, kicks and bans are also kept as cases on <a href="${dash}/cases">Cases</a>; /voice actions are not cases, so the mod log is their only record.</p>
    <dl class="voice-mod-list">
      <div><dt>Mod log</dt><dd>${pill(s.modLog.state === "on", "On", "Off")} <span class="muted">${routeText(s.modLog)}</span></dd></div>
      <div><dt>Voice activity log</dt><dd>${pill(s.voiceActivity.state === "on", "On", "Off")} <span class="muted">${routeText(s.voiceActivity)}${s.voiceActivity.state === "off" ? ` Joins, leaves and moves are off by default; <a href="#f-cat_voiceEvents">tick Voice activity</a> to log them.` : ""}</span></dd></div>
      <div><dt>Thalor's voice permissions</dt><dd>${permsRow}</dd></div>
    </dl>
  </section>`;
}
