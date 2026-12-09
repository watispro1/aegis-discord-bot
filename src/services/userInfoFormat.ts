/**
 * Pure formatting for /userinfo and the User Info context menu. Kept apart
 * from the command so the rules (who sees what, how records are cut to fit)
 * are unit-tested.
 */
import { truncate } from "../utils/safeText";

export interface RecordEntry {
  _id: string;
  action: string;
  reason: string;
  moderatorId: string;
  revoked?: boolean;
  createdAt: Date | string | number;
}

/** A reason that cannot break inline formatting or run over one line. */
export function inlineReason(reason: string | null | undefined, max = 90): string {
  const flat = String(reason ?? "").replace(/[\r\n]+/g, " ").replace(/`/g, "ʹ").trim();
  return truncate(flat || "No reason given", max);
}

/** One record line: full ID (works with /case view), action, reason, moderator, when. Mentions never ping (allowedMentions is empty). */
export function recordLine(entry: RecordEntry): string {
  const ts = Math.floor(new Date(entry.createdAt).getTime() / 1000);
  const id = `\`${String(entry._id)}\``;
  const action = entry.action.toUpperCase();
  const body = `${id} **${action}** · ${inlineReason(entry.reason)} · <@${entry.moderatorId}> · <t:${ts}:R>`;
  return entry.revoked ? `~~${body}~~ *(undone)*` : body;
}

/** Lines joined under `max` characters with a "+N more" tail when they did not all fit. */
export function fitRecordLines(lines: readonly string[], max = 4000, moreHint = ""): string {
  const out: string[] = [];
  let used = 0;
  for (const line of lines) {
    if (used + line.length + 1 > max - 80) break;
    out.push(line);
    used += line.length + 1;
  }
  const left = lines.length - out.length;
  if (left > 0) out.push(`…and ${left} more${moreHint ? `. ${moreHint}` : ""}`);
  return out.join("\n");
}

/**
 * Whether the reply is private. The right-click menu and moderators' views
 * (which carry warnings, cases and the Trust Score) are always private; anyone
 * else may ask for a private reply.
 */
export function userInfoEphemeral(input: { viewerIsMod: boolean; contextMenu: boolean; requested: boolean | null }): boolean {
  if (input.contextMenu || input.viewerIsMod) return true;
  return input.requested ?? false;
}

/** "3 active · 1 undone" style summary of warnings. */
export function warningSummary(warnings: ReadonlyArray<{ revoked?: boolean }>): string {
  const undone = warnings.filter(w => w.revoked).length;
  const active = warnings.length - undone;
  return `**${active}** active${undone ? ` · ${undone} undone` : ""}`;
}

/** The bits of a member's presence /userinfo shows (structural, so tests need no discord.js objects). */
export interface PresenceLike {
  status?: string | null;
  activities?: ReadonlyArray<{ type: number; name: string; state?: string | null }> | null;
}

export interface InfoField {
  name: string;
  value: string;
  inline: boolean;
}

const STATUS_EMOJI: Record<string, string> = { online: "🟢", idle: "🌙", dnd: "🔴", offline: "⚫" };
/** discord.js ActivityType values: Playing 0, Streaming 1, Listening 2, Watching 3, Custom 4, Competing 5. */
const ACTIVITY_LABEL: Record<number, string> = { 0: "Playing", 1: "Streaming", 2: "Listening to", 3: "Watching", 5: "Competing in" };
const CUSTOM_ACTIVITY = 4;

/**
 * Status and activity fields for /userinfo, or none at all when there is no
 * presence data. Thalor does not request the GuildPresences intent, so Discord
 * sends no presences and these fields are normally left out instead of
 * showing every member as "Offline".
 */
export function presenceFields(presence: PresenceLike | null | undefined): InfoField[] {
  if (!presence || !presence.status) return [];
  const status = presence.status;
  const fields: InfoField[] = [
    { name: "🏷️ Status", value: `${STATUS_EMOJI[status] ?? "⚫"} ${status.charAt(0).toUpperCase() + status.slice(1)}`, inline: true },
  ];
  const activity = presence.activities?.[0];
  if (activity) {
    const text = activity.type === CUSTOM_ACTIVITY ? (activity.state ?? activity.name) : `${ACTIVITY_LABEL[activity.type] ?? ""} **${activity.name}**`.trim();
    fields.push({ name: "🎮 Activity", value: truncate(text, 1024), inline: false });
  }
  return fields;
}
