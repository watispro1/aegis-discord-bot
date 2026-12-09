/**
 * Pure builders for the server activity log entries (edits, bulk deletes,
 * role and nickname changes, voice moves, channel changes). The gateway
 * handlers in bot/events/serverLogs.ts only gather the inputs.
 */
import { formatDurationLong } from "../utils/duration";
import { formatNumber, plural } from "../utils/format";
import type { APIEmbedField, EmbedData } from "discord.js";
import { codeBlock, truncate } from "../utils/safeText";

type LogEmbed = Omit<EmbedData, "timestamp">;

const ts = (ms: number) => `<t:${Math.floor(ms / 1000)}:f>`;

/**
 * The words removed and added between two versions of a message, for the
 * "What changed" line. Uses the longest common run of words at the start and
 * end, which is what an edit to fix a typo or add a sentence looks like.
 */
export function wordDiff(before: string, after: string): { removed: string; added: string } {
  const a = before.split(/\s+/).filter(Boolean);
  const b = after.split(/\s+/).filter(Boolean);
  let start = 0;
  while (start < a.length && start < b.length && a[start] === b[start]) start++;
  let endA = a.length;
  let endB = b.length;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) { endA--; endB--; }
  return { removed: a.slice(start, endA).join(" "), added: b.slice(start, endB).join(" ") };
}

export function editLogEmbed(input: {
  authorTag: string;
  authorId: string;
  channelId: string;
  url: string;
  before: string | null;
  after: string;
  /** The edited message's ID, shown in the footer so it can be copied. */
  messageId?: string;
}): LogEmbed {
  const fields: APIEmbedField[] = [];
  if (input.before === null) {
    fields.push({ name: "Before", value: "*Not cached (sent before Thalor last restarted)*" });
  } else {
    fields.push({ name: "Before", value: codeBlock(input.before || "[no text]", 1024) });
    const diff = wordDiff(input.before, input.after);
    const parts = [diff.removed && `Removed: ${truncate(diff.removed, 200)}`, diff.added && `Added: ${truncate(diff.added, 200)}`].filter(Boolean);
    if (parts.length) fields.push({ name: "What changed", value: codeBlock(parts.join("\n"), 600) });
  }
  fields.push({ name: "After", value: codeBlock(input.after || "[no text]", 1024) });
  return {
    title: "✏️ Message Edited",
    color: 0xF1C40F,
    description: `**Author:** ${input.authorTag} (<@${input.authorId}>)\n**Channel:** <#${input.channelId}> · [Jump to message](${input.url})`,
    fields,
    footer: { text: `User ID: ${input.authorId}${input.messageId ? ` · Message ID: ${input.messageId}` : ""}` },
  };
}

export interface TranscriptLine {
  createdAt: number;
  authorTag: string | null;
  authorId: string | null;
  content: string;
  attachments: number;
}

/** Plain-text transcript for the bulk-delete log attachment, oldest first. */
export function bulkDeleteTranscript(channelName: string, lines: readonly TranscriptLine[], maxBytes = 1_000_000): string {
  const header = `Bulk delete in #${channelName}: ${plural(lines.length, "message")}\n\n`;
  const out = [header];
  let size = header.length;
  for (const l of [...lines].sort((x, y) => x.createdAt - y.createdAt)) {
    const who = l.authorTag ? `${l.authorTag} (${l.authorId})` : "Unknown author (not cached)";
    const extra = l.attachments ? ` [${plural(l.attachments, "attachment")}]` : "";
    const row = `[${new Date(l.createdAt).toISOString()}] ${who}: ${l.content.replace(/\r?\n/g, "\n    ")}${extra}\n`;
    if (size + row.length > maxBytes) { out.push("... transcript cut to fit Discord's file size limit\n"); break; }
    out.push(row);
    size += row.length;
  }
  return out.join("");
}

export function bulkDeleteEmbed(input: { channelId: string; total: number; cached: number; authors: number }): LogEmbed {
  const uncached = input.total - input.cached;
  return {
    title: "🧹 Messages Bulk Deleted",
    color: 0xE74C3C,
    description: [
      `**Channel:** <#${input.channelId}>`,
      `**Messages:** ${formatNumber(input.total)}${uncached ? ` (${formatNumber(uncached)} not cached, so their text is missing)` : ""}`,
      `**Authors:** ${formatNumber(input.authors)}`,
      input.cached ? "The attached file has the text of every cached message." : "",
    ].filter(Boolean).join("\n"),
    footer: { text: `Channel ID: ${input.channelId}` },
  };
}

export interface MemberChange {
  added: string[];
  removed: string[];
  nickname: { before: string | null; after: string | null } | null;
}

/** What changed on a member, or null when nothing we log did. */
export function memberChanges(
  before: { roleIds: readonly string[]; nickname: string | null } | null,
  after: { roleIds: readonly string[]; nickname: string | null },
): MemberChange | null {
  if (!before) return null; // uncached old member: we cannot tell what changed
  const added = after.roleIds.filter(id => !before.roleIds.includes(id));
  const removed = before.roleIds.filter(id => !after.roleIds.includes(id));
  const nickname = before.nickname !== after.nickname ? { before: before.nickname, after: after.nickname } : null;
  return added.length || removed.length || nickname ? { added, removed, nickname } : null;
}

export function roleChangeEmbed(userTag: string, userId: string, change: MemberChange): LogEmbed | null {
  if (!change.added.length && !change.removed.length) return null;
  const list = (ids: string[]) => truncate(ids.map(id => `<@&${id}>`).join(" "), 1000);
  return {
    title: "🎭 Roles Updated",
    color: 0x9B59B6,
    description: `**Member:** ${userTag} (<@${userId}>)`,
    fields: [
      ...(change.added.length ? [{ name: "Added", value: list(change.added) }] : []),
      ...(change.removed.length ? [{ name: "Removed", value: list(change.removed) }] : []),
    ],
    footer: { text: `User ID: ${userId}` },
  };
}

export function nicknameChangeEmbed(userTag: string, userId: string, change: MemberChange): LogEmbed | null {
  if (!change.nickname) return null;
  const show = (n: string | null) => (n ? truncate(n, 100) : "*none*");
  return {
    title: "🏷️ Nickname Changed",
    color: 0x3498DB,
    description: `**Member:** ${userTag} (<@${userId}>)\n**Before:** ${show(change.nickname.before)}\n**After:** ${show(change.nickname.after)}`,
    footer: { text: `User ID: ${userId}` },
  };
}

export type VoiceMove = { kind: "join"; to: string } | { kind: "leave"; from: string } | { kind: "move"; from: string; to: string };

/**
 * The voice change to log. A channel `isHidden` says Thalor can't see is left
 * out, so moving into one reads as leaving and nothing names it.
 */
export function voiceMove(rawFrom: string | null, rawTo: string | null, isHidden: (id: string) => boolean = () => false): VoiceMove | null {
  const fromId = rawFrom && !isHidden(rawFrom) ? rawFrom : null;
  const toId = rawTo && !isHidden(rawTo) ? rawTo : null;
  if (!fromId && toId) return { kind: "join", to: toId };
  if (fromId && !toId) return { kind: "leave", from: fromId };
  if (fromId && toId && fromId !== toId) return { kind: "move", from: fromId, to: toId };
  return null; // mute, deafen, stream or video toggles
}

export function voiceEmbed(userTag: string, userId: string, move: VoiceMove, nowMs = Date.now()): LogEmbed {
  const who = `${userTag} (<@${userId}>)`;
  const footer = { text: `User ID: ${userId}` };
  if (move.kind === "join") return { title: "🔊 Joined Voice", color: 0x57F287, description: `${who} joined <#${move.to}> at ${ts(nowMs)}`, footer };
  if (move.kind === "leave") return { title: "🔇 Left Voice", color: 0xE67E22, description: `${who} left <#${move.from}> at ${ts(nowMs)}`, footer };
  return { title: "🔀 Moved Voice Channel", color: 0x3498DB, description: `${who} moved from <#${move.from}> to <#${move.to}> at ${ts(nowMs)}`, footer };
}

export interface ChannelSnapshot {
  id: string;
  name: string;
  type: string;
  topic?: string | null;
  nsfw?: boolean;
  rateLimitPerUser?: number;
  parentId?: string | null;
}

/** Lines describing what changed on a channel, empty when nothing we log did (permission edits, position shuffles). */
export function channelChanges(before: ChannelSnapshot, after: ChannelSnapshot): string[] {
  const lines: string[] = [];
  if (before.name !== after.name) lines.push(`**Name:** #${truncate(before.name, 100)} → #${truncate(after.name, 100)}`);
  if ((before.topic ?? "") !== (after.topic ?? "")) lines.push(`**Topic:** ${truncate(before.topic || "none", 200)} → ${truncate(after.topic || "none", 200)}`);
  if (Boolean(before.nsfw) !== Boolean(after.nsfw)) lines.push(`**Age-restricted:** ${after.nsfw ? "on" : "off"}`);
  const rate = (s: number | undefined) => (s ? formatDurationLong(s) : "off");
  if ((before.rateLimitPerUser ?? 0) !== (after.rateLimitPerUser ?? 0)) lines.push(`**Slowmode:** ${rate(before.rateLimitPerUser)} → ${rate(after.rateLimitPerUser)}`);
  if ((before.parentId ?? null) !== (after.parentId ?? null)) lines.push(`**Category:** ${before.parentId ? `<#${before.parentId}>` : "none"} → ${after.parentId ? `<#${after.parentId}>` : "none"}`);
  return lines;
}

/** "GuildText" → "Text", "GuildAnnouncement" → "Announcement", "PublicThread" → "Public thread". Pure. */
export function channelTypeLabel(type: string): string {
  const t = type.replace(/^Guild/, "");
  return t.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/ (\w)/g, (_m, c: string) => ` ${c.toLowerCase()}`) || type;
}

export function channelEmbed(kind: "create" | "delete" | "update", channel: ChannelSnapshot, changes: string[] = []): LogEmbed {
  const title = { create: "📌 Channel Created", delete: "🗑️ Channel Deleted", update: "🛠️ Channel Updated" }[kind];
  const color = { create: 0x57F287, delete: 0xE74C3C, update: 0xF1C40F }[kind];
  const ref = kind === "delete" ? `#${truncate(channel.name, 100)}` : `<#${channel.id}> (#${truncate(channel.name, 100)})`;
  return {
    title,
    color,
    description: [`**Channel:** ${ref}`, `**Type:** ${channelTypeLabel(channel.type)}`, ...(channel.parentId && kind !== "update" ? [`**Category:** <#${channel.parentId}>`] : []), ...changes].join("\n"),
    footer: { text: `Channel ID: ${channel.id}` },
  };
}

const NO_ATTACH_NOTE = "*Thalor can't attach files in this log channel (Attach Files is off), so the file was left out.*";

/**
 * Whether a log entry's files can go out, and its description to match. A
 * channel without Attach Files would refuse the whole message, so the entry
 * is sent without the file and says why.
 */
export function logAttachmentPlan(description: string, fileCount: number, canAttach: boolean): { description: string; attach: boolean } {
  if (fileCount === 0) return { description, attach: false };
  if (canAttach) return { description, attach: true };
  const kept = description.split("\n").filter(line => !/attached file/i.test(line)).join("\n");
  return { description: `${truncate(kept, 4096 - NO_ATTACH_NOTE.length - 1)}\n${NO_ATTACH_NOTE}`, attach: false };
}

/**
 * A log embed that Discord will accept: title, description, field names and
 * values, and the footer cut to their limits, at most 25 fields, and the
 * Thalor footer when none was set. Without this, one long reason made Discord
 * refuse the whole entry and the log was silently lost. Pure.
 */
export function fitLogEmbed<T extends { title?: string; description?: string; fields?: readonly { name: string; value: string; inline?: boolean }[]; footer?: { text: string } }>(embed: T): T {
  const out: T = { ...embed };
  if (out.title) out.title = truncate(out.title, 256);
  if (out.description) out.description = truncate(out.description, 4096);
  if (out.fields) {
    out.fields = out.fields.slice(0, 25).map(f => ({
      ...f,
      name: truncate(f.name || "\u200b", 256),
      value: truncate(f.value || "\u200b", 1024),
    }));
  }
  out.footer = out.footer?.text ? { ...out.footer, text: truncate(out.footer.text, 2048) } : { text: "Thalor" };
  // Discord also caps the whole embed at 6000 characters; trim the description first.
  const size = (out.title?.length ?? 0) + (out.description?.length ?? 0) + (out.footer?.text.length ?? 0)
    + (out.fields ?? []).reduce((n, f) => n + f.name.length + f.value.length, 0);
  if (size > 6000 && out.description) out.description = truncate(out.description, Math.max(200, out.description.length - (size - 6000)));
  return out;
}

/**
 * The "Message Deleted" entry: author with ID, channel, when it was sent, a
 * link to the conversation around it, attachments, and the text. Pure.
 */
export function deleteLogEmbed(input: {
  guildId: string;
  channelId: string;
  messageId: string;
  author: { tag: string; id: string } | null;
  content: string | null;
  createdAt: number | null;
  attachments: string[];
}): LogEmbed {
  const around = `https://discord.com/channels/${input.guildId}/${input.channelId}/${input.messageId}`;
  const files = input.attachments.length
    ? `**Attachments:** ${truncate(input.attachments.map(n => n.replace(/[[\]`]/g, "")).join(", "), 300)}`
    : "";
  return {
    title: "🗑️ Message Deleted",
    color: 0xE74C3C,
    description: [
      `**Author:** ${input.author ? `${input.author.tag} (<@${input.author.id}>)` : "Unknown (message was not cached)"}`,
      `**Channel:** <#${input.channelId}> · [Jump to where it was](${around})`,
      input.createdAt ? `**Sent:** ${ts(input.createdAt)}` : "",
      files,
      input.content ? `\n**Content:**\n${codeBlock(input.content, 920)}` : "",
    ].filter(Boolean).join("\n"),
    footer: { text: `${input.author ? `User ID: ${input.author.id} · ` : ""}Message ID: ${input.messageId}` },
  };
}
