"use strict";
/**
 * Discord's content-scanning flags on attachments and embeds, and the rules
 * for what Aegis does when it reposts media Discord has flagged.
 *
 * discord.js and discord-api-types do not name these bits yet, so they are
 * defined here and read from the raw values: `attachment.flags.bitfield`
 * keeps unknown bits, and `embed.data.flags` is the raw API value.
 * Scanning can finish after a message is sent, so the flags may only appear
 * in a later message update. Attachments resolved from an interaction
 * (an attachment command option) never carry them.
 *
 * Pure: no Discord or Mongo calls, so every rule is unit-tested directly.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.embedIsFlagged = exports.attachmentIsFlagged = exports.DEFAULT_MEDIA_SAFETY = exports.MEDIA_SAFETY_MODES = exports.MEDIA_SCAN_FLAGS = void 0;
exports.normalizeMediaSafety = normalizeMediaSafety;
exports.mediaFlagReasons = mediaFlagReasons;
exports.attachmentFlagReasons = attachmentFlagReasons;
exports.embedFlagReasons = embedFlagReasons;
exports.summarizeFlaggedMedia = summarizeFlaggedMedia;
exports.reasonsText = reasonsText;
exports.hiddenMediaLine = hiddenMediaLine;
exports.spoilerMediaLine = spoilerMediaLine;
exports.guardModeFor = guardModeFor;
exports.channelIsNsfw = channelIsNsfw;
exports.mediaUrlKey = mediaUrlKey;
exports.mediaSafetySummary = mediaSafetySummary;
/** Bits shared by attachment flags and embed flags. */
exports.MEDIA_SCAN_FLAGS = {
    explicit: 1 << 4,
    gore: 1 << 6,
    self_harm: 1 << 7,
};
const REASON_ORDER = ["explicit", "gore", "self_harm"];
const REASON_LABELS = {
    explicit: "explicit",
    gore: "gore",
    self_harm: "self-harm",
};
exports.MEDIA_SAFETY_MODES = ["placeholder", "spoiler"];
exports.DEFAULT_MEDIA_SAFETY = { enabled: true, mode: "placeholder" };
function normalizeMediaSafety(value) {
    const o = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return {
        enabled: o.enabled !== false,
        mode: o.mode === "spoiler" ? "spoiler" : "placeholder",
    };
}
/** Which scanning reasons a raw flags value carries, in a fixed order. */
function mediaFlagReasons(flags) {
    if (flags === null || flags === undefined)
        return [];
    const bits = typeof flags === "bigint" ? Number(flags & 0xffffffffn) : flags;
    if (!Number.isFinite(bits))
        return [];
    return REASON_ORDER.filter(r => (bits & exports.MEDIA_SCAN_FLAGS[r]) !== 0);
}
function attachmentFlagReasons(a) {
    const f = a.flags;
    if (f === null || f === undefined)
        return [];
    return mediaFlagReasons(typeof f === "object" ? f.bitfield : f);
}
function embedFlagReasons(e) {
    return mediaFlagReasons(e.data?.flags ?? e.flags ?? null);
}
const attachmentIsFlagged = (a) => attachmentFlagReasons(a).length > 0;
exports.attachmentIsFlagged = attachmentIsFlagged;
const embedIsFlagged = (e) => embedFlagReasons(e).length > 0;
exports.embedIsFlagged = embedIsFlagged;
/** What media on a message Discord flagged. */
function summarizeFlaggedMedia(message) {
    const list = "values" in message.attachments && typeof message.attachments.values === "function"
        ? [...message.attachments.values()]
        : [...message.attachments];
    const found = new Set();
    const attachments = [];
    const embeds = [];
    list.forEach((a, i) => {
        const r = attachmentFlagReasons(a);
        if (r.length) {
            attachments.push(i);
            r.forEach(x => found.add(x));
        }
    });
    message.embeds.forEach((e, i) => {
        const r = embedFlagReasons(e);
        if (r.length) {
            embeds.push(i);
            r.forEach(x => found.add(x));
        }
    });
    const reasons = REASON_ORDER.filter(r => found.has(r));
    return { flagged: reasons.length > 0, reasons, attachments, embeds };
}
/** "explicit", "explicit and gore", "explicit, gore and self-harm". */
function reasonsText(reasons) {
    const words = REASON_ORDER.filter(r => reasons.includes(r)).map(r => REASON_LABELS[r]);
    if (words.length <= 1)
        return words[0] ?? "unsafe";
    return `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`;
}
/** The line shown where flagged media would have been. */
function hiddenMediaLine(reasons, name) {
    const what = name ? `${cleanName(name)} hidden` : "Image hidden";
    return `${what}: flagged by Discord as ${reasonsText(reasons)}`;
}
/** A link kept behind a spoiler, for spoiler mode. */
function spoilerMediaLine(reasons, name, url) {
    return `||[${cleanName(name)}](${url})|| (flagged by Discord as ${reasonsText(reasons)})`;
}
function cleanName(name) {
    return name.replace(/[[\]()|`\n]/g, "_").slice(0, 80) || "file";
}
/**
 * How a repost should treat flagged media: null when it is reposted as today
 * (guard off, or the target channel is age-restricted), else the mode.
 */
function guardModeFor(config, targetIsNsfw) {
    const c = normalizeMediaSafety(config);
    if (!c.enabled || targetIsNsfw)
        return null;
    return c.mode;
}
/** A channel's age restriction; a thread takes its parent's. DMs are never age-restricted. */
function channelIsNsfw(channel) {
    if (!channel || typeof channel !== "object")
        return false;
    const c = channel;
    const thread = typeof c.isThread === "function" ? c.isThread() : false;
    if (thread)
        return c.parent?.nsfw === true;
    return c.nsfw === true;
}
/** A URL without its query string, so a re-signed CDN link still matches. */
function mediaUrlKey(url) {
    return (url ?? "").split(/[?#]/)[0];
}
/** One line describing the setting, for /config, /diagnostics and the overview. */
function mediaSafetySummary(config) {
    const c = normalizeMediaSafety(config);
    if (!c.enabled)
        return "Off: media Discord flagged is reposted as is";
    return c.mode === "spoiler"
        ? "On: flagged media is reposted only as a spoilered link outside age-restricted channels"
        : "On: flagged media is replaced with a note outside age-restricted channels";
}
