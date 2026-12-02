"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODMAIL_CLOSE_CONFIRM = exports.MODMAIL_CLOSE_BUTTON = exports.MODMAIL_REPLY_MODAL = exports.MODMAIL_REPLY_BUTTON = exports.MODMAIL_PICK_ID = exports.SlidingLimiter = exports.RELAY_MENTIONS = exports.DEFAULT_MODMAIL_CONFIG = exports.DEFAULT_CLOSE = exports.DEFAULT_GREETING = exports.MODMAIL_REPLY_MAX = exports.MODMAIL_ATTACHMENT_MAX_BYTES = exports.MODMAIL_TRANSCRIPT_TTL_DAYS = exports.MODMAIL_MAX_TRANSCRIPT = exports.MODMAIL_SNIPPET_MAX = exports.MODMAIL_SNIPPET_NAME = exports.MODMAIL_MAX_SNIPPETS = exports.MODMAIL_PREFIX_MAX = exports.MODMAIL_MAX_BLOCKED = void 0;
exports.normalizeModmailConfig = normalizeModmailConfig;
exports.modmailReady = modmailReady;
exports.isBlocked = isBlocked;
exports.withBlocked = withBlocked;
exports.isModmailStaff = isModmailStaff;
exports.openingMentions = openingMentions;
exports.attachmentLines = attachmentLines;
exports.relayBody = relayBody;
exports.stripRelayPrefix = stripRelayPrefix;
exports.staffSignature = staffSignature;
exports.transcriptText = transcriptText;
exports.transcriptExpiry = transcriptExpiry;
exports.routeDm = routeDm;
exports.snippetNameProblem = snippetNameProblem;
exports.threadName = threadName;
/**
 * ModMail: pure rules (config, rate limits, relay formatting, transcripts).
 * No Discord or Mongo here, so every rule is unit-tested directly.
 * The Discord side lives in modmailService.ts.
 */
const premium_1 = require("../config/premium");
const embedSpec_1 = require("./embedSpec");
const mediaSafetyRepost_1 = require("./mediaSafetyRepost");
const SNOWFLAKE = /^\d{17,20}$/;
exports.MODMAIL_MAX_BLOCKED = 1000;
exports.MODMAIL_PREFIX_MAX = 8;
/** Free cap on snippets per server; Aegis Premium raises it (src/config/premium.ts). */
exports.MODMAIL_MAX_SNIPPETS = premium_1.PREMIUM_LIMITS.modmailSnippets.free;
exports.MODMAIL_SNIPPET_NAME = /^[a-z0-9][a-z0-9_-]{0,31}$/;
exports.MODMAIL_SNIPPET_MAX = 1800;
/** Transcript lines kept per ticket. */
exports.MODMAIL_MAX_TRANSCRIPT = 500;
/** Transcripts are deleted this long after the ticket closes. */
exports.MODMAIL_TRANSCRIPT_TTL_DAYS = premium_1.PREMIUM_LIMITS.modmailTranscriptDays.free;
/** Largest attachment relayed as a link (Discord's default upload cap). */
exports.MODMAIL_ATTACHMENT_MAX_BYTES = 25 * 1024 * 1024;
exports.MODMAIL_REPLY_MAX = 1800;
const plain = (title, description) => ({
    title, description, color: 0x5865f2, authorName: null, footerText: null, imageUrl: null, thumbnailUrl: null, fields: [],
});
exports.DEFAULT_GREETING = plain("Message received", "Thanks for reaching out to the **{server}** staff. A moderator will reply here soon. Every message you send in this DM is passed on.");
exports.DEFAULT_CLOSE = plain("Conversation closed", "The **{server}** staff closed this conversation. Send another message any time to open a new one.");
exports.DEFAULT_MODMAIL_CONFIG = {
    enabled: false, channelId: null, staffRoleId: null, pingStaff: false, relayPrefix: "=",
    anonymousByDefault: false, greeting: null, closeMessage: null, blockedUserIds: [],
};
function normalizeModmailConfig(value) {
    const o = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    const id = (v) => (typeof v === "string" && SNOWFLAKE.test(v) ? v : null);
    const prefix = typeof o.relayPrefix === "string" ? o.relayPrefix.replace(/[\s\u0000-\u001f]/g, "").slice(0, exports.MODMAIL_PREFIX_MAX) : exports.DEFAULT_MODMAIL_CONFIG.relayPrefix;
    const blocked = Array.isArray(o.blockedUserIds) ? [...new Set(o.blockedUserIds.filter((x) => typeof x === "string" && SNOWFLAKE.test(x)))].slice(0, exports.MODMAIL_MAX_BLOCKED) : [];
    return {
        enabled: o.enabled === true,
        channelId: id(o.channelId),
        staffRoleId: id(o.staffRoleId),
        pingStaff: o.pingStaff === true,
        relayPrefix: prefix,
        anonymousByDefault: o.anonymousByDefault === true,
        greeting: (0, embedSpec_1.normalizeEmbedSpec)(o.greeting),
        closeMessage: (0, embedSpec_1.normalizeEmbedSpec)(o.closeMessage),
        blockedUserIds: blocked,
    };
}
/** Whether ModMail can take tickets: on, with a channel. */
function modmailReady(c) {
    return c.enabled && Boolean(c.channelId);
}
function isBlocked(c, userId) {
    return c.blockedUserIds.includes(userId);
}
function withBlocked(c, userId, blocked) {
    const rest = c.blockedUserIds.filter(id => id !== userId);
    return { ...c, blockedUserIds: blocked ? [userId, ...rest].slice(0, exports.MODMAIL_MAX_BLOCKED) : rest };
}
/** Staff check: Manage Server, or the configured staff role. */
function isModmailStaff(c, member) {
    return member.manageGuild || (Boolean(c.staffRoleId) && member.roleIds.includes(c.staffRoleId));
}
/** allowedMentions for the thread's opening message: the staff role only, and only when asked. */
function openingMentions(c) {
    return { parse: [], roles: c.pingStaff && c.staffRoleId ? [c.staffRoleId] : [], users: [] };
}
/** Relay messages never ping anyone. */
exports.RELAY_MENTIONS = { parse: [], users: [], roles: [], repliedUser: false };
/* Rate limits */
/** Sliding-window limiter keyed by user. In memory: a restart only resets the window. */
class SlidingLimiter {
    max;
    windowMs;
    maxKeys;
    hits = new Map();
    constructor(max, windowMs, maxKeys = 50_000) {
        this.max = max;
        this.windowMs = windowMs;
        this.maxKeys = maxKeys;
    }
    /** Records a hit and says whether it is allowed. */
    take(key, now = Date.now()) {
        const recent = (this.hits.get(key) ?? []).filter(t => now - t < this.windowMs);
        if (recent.length >= this.max) {
            this.hits.set(key, recent);
            return false;
        }
        recent.push(now);
        this.hits.delete(key);
        this.hits.set(key, recent);
        if (this.hits.size > this.maxKeys)
            this.hits.delete(this.hits.keys().next().value);
        return true;
    }
}
exports.SlidingLimiter = SlidingLimiter;
/**
 * Attachment lines for a relay: links up to the size cap, a note for anything
 * larger. With a media-safety mode, a flagged attachment gets a placeholder
 * (or a spoilered link in spoiler mode) instead of its link.
 */
function attachmentLines(atts, maxBytes = exports.MODMAIL_ATTACHMENT_MAX_BYTES, guard = null) {
    return atts.slice(0, 10).map(a => {
        const name = a.name.replace(/[\[\]()\n`]/g, "_").slice(0, 80) || "file";
        if (a.size > maxBytes)
            return `📎 ${name} (${(a.size / 1048576).toFixed(1)} MB, too large to relay)`;
        if (!/^https:\/\/(cdn|media)\.discordapp\.(com|net)\//.test(a.url))
            return `📎 ${name} (not relayed: unexpected link)`;
        return (0, mediaSafetyRepost_1.guardedRelayLine)({ ...a, name }, guard) ?? `📎 [${name}](${a.url})`;
    });
}
/** The relayed text: trimmed, capped, with attachment links underneath. */
function relayBody(content, atts, guard = null) {
    const text = content.trim().slice(0, exports.MODMAIL_REPLY_MAX);
    const lines = attachmentLines(atts, exports.MODMAIL_ATTACHMENT_MAX_BYTES, guard);
    return [text, ...lines].filter(Boolean).join("\n").slice(0, 4000) || "*(empty message)*";
}
/** A staff message in a thread that should be relayed, with the prefix removed; null otherwise. */
function stripRelayPrefix(c, content) {
    if (!c.relayPrefix || !content.startsWith(c.relayPrefix))
        return null;
    const rest = content.slice(c.relayPrefix.length).trim();
    return rest ? rest : null;
}
/** How the member sees the reply's author. */
function staffSignature(o) {
    return o.anonymous ? `Staff · ${o.guildName}` : `${o.staffTag} · ${o.guildName}`;
}
function transcriptText(lines, header) {
    const body = lines.map(l => {
        const who = l.fromStaff ? `[staff${l.anonymous ? ", anonymous" : ""}] ${l.authorTag}` : `[member] ${l.authorTag}`;
        return `${l.at.toISOString()} ${who} (${l.authorId}): ${l.content}`;
    });
    return [header, "", ...body].join("\n");
}
function transcriptExpiry(closedAt, days = exports.MODMAIL_TRANSCRIPT_TTL_DAYS) {
    return new Date(closedAt.getTime() + days * 86_400_000);
}
/**
 * Where a DM goes. An open ticket wins; with several open, the member picks.
 * Otherwise a new ticket in the one eligible server, or a pick among several.
 */
function routeDm(openGuildIds, eligibleGuildIds) {
    if (openGuildIds.length === 1)
        return { kind: "relay", guildId: openGuildIds[0] };
    if (openGuildIds.length > 1)
        return { kind: "pick", guildIds: openGuildIds.slice(0, 25), reason: "open" };
    if (eligibleGuildIds.length === 1)
        return { kind: "open", guildId: eligibleGuildIds[0] };
    if (eligibleGuildIds.length > 1)
        return { kind: "pick", guildIds: eligibleGuildIds.slice(0, 25), reason: "new" };
    return { kind: "none" };
}
exports.MODMAIL_PICK_ID = "mm_pick";
exports.MODMAIL_REPLY_BUTTON = "mm_reply";
exports.MODMAIL_REPLY_MODAL = "mm_replymodal";
exports.MODMAIL_CLOSE_BUTTON = "mm_close";
exports.MODMAIL_CLOSE_CONFIRM = "mm_closeyes";
function snippetNameProblem(name) {
    return exports.MODMAIL_SNIPPET_NAME.test(name) ? null : "Snippet names are 1–32 lowercase letters, digits, - or _, starting with a letter or digit.";
}
/** Thread name: the member's name and the last 4 of their ID, Discord-safe. */
function threadName(username, userId) {
    const clean = username.replace(/[^\p{L}\p{N}_.-]/gu, "").slice(0, 80) || "member";
    return `modmail-${clean}-${userId.slice(-4)}`;
}
