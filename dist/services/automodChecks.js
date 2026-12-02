"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DuplicateTracker = void 0;
exports.blockedWordHit = blockedWordHit;
exports.hasLink = hasLink;
exports.linkHosts = linkHosts;
exports.hostAllowed = hostAllowed;
exports.blockedLinkHost = blockedLinkHost;
exports.inviteCodes = inviteCodes;
exports.blockedInvite = blockedInvite;
exports.emojiCount = emojiCount;
exports.isZalgo = isZalgo;
exports.emojiOrZalgo = emojiOrZalgo;
exports.duplicateKey = duplicateKey;
exports.capsOrFlood = capsOrFlood;
exports.textMentionCount = textMentionCount;
exports.previewAutomod = previewAutomod;
const LINK_REGEX = /https?:\/\/[^\s]+/i;
const ZERO_WIDTH = /[\u200B-\u200D\uFEFF\u00AD]/g;
/** Map common visually-similar Unicode characters to ASCII equivalents before word-checking. */
const HOMOGLYPH_MAP = {
    "\u0430": "a", "\u04b1": "u", "\u03b5": "e", "\u0456": "i", "\u043e": "o",
    "\u0501": "d", "\u0455": "s", "\u03bd": "v", "\u0442": "t", "\u0440": "r",
    "\u0441": "c", "\u03c1": "p", "\u0282": "s", "\u026a": "i",
};
function normalizeHomoglyphs(s) {
    return s.split("").map(c => HOMOGLYPH_MAP[c] ?? c).join("");
}
/** A blocked word or phrase appears in the message (case-insensitive, zero-width characters ignored). */
function blockedWordHit(list, content) {
    const raw = content.toLowerCase();
    const normalized = raw.replace(ZERO_WIDTH, "");
    const homoglyphed = normalizeHomoglyphs(normalized);
    for (const w of list) {
        const needle = w.toLowerCase().trim();
        if (needle && (raw.includes(needle) || normalized.includes(needle) || homoglyphed.includes(needle)))
            return needle;
    }
    return null;
}
function hasLink(content) {
    return LINK_REGEX.test(content);
}
/** Brackets, quotes and commas never belong to a hostname, so the host ends at the first one. */
const HOST_END = /[()[\]{}'",;!*|`].*$/;
/** Sentence punctuation left at the end of a link. */
const TRAILING_PUNCTUATION = /[.:_~]+$/;
/**
 * Hostnames of every http(s) link in the text, lowercased, without "www.".
 * A backslash ends the host the way a slash does, because browsers open
 * `https://evil.example\.youtube.com` as a link to evil.example.
 */
function linkHosts(content) {
    return [...content.replace(ZERO_WIDTH, "").matchAll(/https?:\/\/([^\s/\\?#<>]+)/gi)]
        .map(m => m[1].toLowerCase()
        .replace(/^[^@]*@/, "")
        .replace(HOST_END, "")
        .replace(TRAILING_PUNCTUATION, "")
        .replace(/:\d*$/, "")
        .replace(/^www\./, "")
        .replace(/\.$/, ""))
        .filter(Boolean);
}
/** Whether a host is one of the allowed domains or a subdomain of one. */
function hostAllowed(host, allowedDomains) {
    return allowedDomains.some(d => host === d || host.endsWith(`.${d}`));
}
/** The first link whose host is not allow-listed, or null when every link is allowed (or there are none). */
function blockedLinkHost(content, allowedDomains = []) {
    return linkHosts(content).find(h => !hostAllowed(h, allowedDomains)) ?? null;
}
const INVITE_REGEX = /(?:https?:\/\/)?(?:www\.)?(?:discord(?:app)?\.com\/invite|discord\.gg|dsc\.gg)\/([a-z0-9-]{2,32})/gi;
/** Discord invite codes in the text, with zero-width characters stripped first so "disc\u200Bord.gg" still counts. */
function inviteCodes(content) {
    return [...content.replace(ZERO_WIDTH, "").matchAll(INVITE_REGEX)].map(m => m[1]);
}
/**
 * The first invite code that is neither allow-listed nor the server's own
 * vanity code, or null. Invite codes are case-sensitive ("abc" and "ABC" are
 * different invites), so the allowlist matches exactly; vanity URLs are not,
 * so the vanity code matches in any case.
 */
function blockedInvite(content, allowedCodes = [], vanityCode = null) {
    const allowed = new Set(allowedCodes);
    const vanity = vanityCode?.toLowerCase() ?? null;
    return inviteCodes(content).find(code => !allowed.has(code) && code.toLowerCase() !== vanity) ?? null;
}
const CUSTOM_EMOJI = /<a?:\w{2,32}:\d{17,20}>/g;
const PICTOGRAPHIC = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** Custom emoji plus Unicode emoji, counting a joined sequence (family, flag, skin tone) once. */
function emojiCount(content) {
    const custom = content.match(CUSTOM_EMOJI)?.length ?? 0;
    let unicode = 0;
    for (const { segment } of segmenter.segment(content.replace(CUSTOM_EMOJI, " "))) {
        if (PICTOGRAPHIC.test(segment))
            unicode++;
    }
    return custom + unicode;
}
/**
 * "Zalgo" text: four or more combining diacritical marks stacked on one
 * character. Scripts that use combining marks normally (Vietnamese, Hindi,
 * Thai) stay well under that.
 */
function isZalgo(content) {
    return /[\u0300-\u036F\u0483-\u0489\u1AB0-\u1AFF\u1DC0-\u1DFF\u20D0-\u20FF\uFE20-\uFE2F]{4,}/.test(content);
}
/** "Emoji Spam", "Zalgo Text" or null. */
function emojiOrZalgo(content, rule) {
    if (rule.zalgo && isZalgo(content))
        return "Zalgo Text";
    if (emojiCount(content) > rule.maxEmoji)
        return "Emoji Spam";
    return null;
}
/** Text compared by the duplicate-message rule: case, spacing and zero-width characters ignored. */
function duplicateKey(content) {
    return content.replace(ZERO_WIDTH, "").toLowerCase().replace(/\s+/g, " ").trim();
}
/**
 * Counts identical messages per member inside a sliding window. Kept in
 * memory and bounded; a restart simply starts the count again.
 *
 * Bounded two ways: the map never holds more than `maxKeys` members (least
 * recently used dropped first), and at most once per `sweepEveryMs` every
 * member whose last message is older than `maxWindowMs` (the longest window
 * `/automod duplicates` accepts, 600 s) is dropped, so members who stop
 * talking do not sit in memory until the size cap pushes them out.
 */
class DuplicateTracker {
    maxKeys;
    sweepEveryMs;
    maxWindowMs;
    seen = new Map();
    lastSweep = 0;
    constructor(maxKeys = 5000, sweepEveryMs = 60_000, maxWindowMs = 10 * 60_000) {
        this.maxKeys = maxKeys;
        this.sweepEveryMs = sweepEveryMs;
        this.maxWindowMs = maxWindowMs;
    }
    /** Record a message and return how many times this exact text was sent inside the window (including this one). */
    record(memberKey, content, windowMs, now = Date.now()) {
        this.sweep(now);
        const text = duplicateKey(content);
        if (!text)
            return 0;
        const prev = this.seen.get(memberKey);
        const times = prev && prev.text === text ? prev.times.filter(t => t > now - windowMs) : [];
        times.push(now);
        this.seen.delete(memberKey);
        this.seen.set(memberKey, { text, times });
        while (this.seen.size > this.maxKeys) {
            const oldest = this.seen.keys().next().value;
            if (oldest === undefined)
                break;
            this.seen.delete(oldest);
        }
        return times.length;
    }
    get size() {
        return this.seen.size;
    }
    sweep(now) {
        if (now - this.lastSweep < this.sweepEveryMs)
            return;
        this.lastSweep = now;
        const cutoff = now - this.maxWindowMs;
        for (const [key, entry] of this.seen) {
            const last = entry.times[entry.times.length - 1];
            if (last === undefined || last <= cutoff)
                this.seen.delete(key);
        }
    }
}
exports.DuplicateTracker = DuplicateTracker;
/** "Excessive Caps" (8+ letters, at least `threshold`% capitals), "Character Flood" (5+ of one character in a row) or null. */
function capsOrFlood(content, threshold) {
    const letters = content.match(/[a-z]/gi) ?? [];
    const uppercase = letters.filter(letter => letter === letter.toUpperCase()).length;
    const percentage = letters.length ? (uppercase / letters.length) * 100 : 0;
    if (letters.length >= 8 && percentage >= (threshold ?? 70))
        return "Excessive Caps";
    if (/(.)\1{4,}/i.test(content))
        return "Character Flood";
    return null;
}
/** Pings written in message text: distinct users, distinct roles, and @everyone/@here once. */
function textMentionCount(content) {
    const users = new Set([...content.matchAll(/<@!?(\d{17,20})>/g)].map(m => m[1]));
    const roles = new Set([...content.matchAll(/<@&(\d{17,20})>/g)].map(m => m[1]));
    return users.size + roles.size + (/@(everyone|here)\b/.test(content) ? 1 : 0);
}
/**
 * What automod would do with this text for a member with no exempt role, in
 * a channel that isn't exempt. Message spam is rate-based and can't be judged
 * from one message; the Trust Score link exception is not applied either.
 */
function previewAutomod(config, content, vanityCode = null) {
    const hits = [];
    const off = [];
    const consider = (enabled, hit) => {
        if (!hit)
            return;
        if (enabled)
            hits.push(hit);
        else
            off.push(hit.label);
    };
    const word = config.words.list.length ? blockedWordHit(config.words.list, content) : null;
    consider(config.words.enabled, word ? { rule: "words", label: "Blocked words", action: config.words.action, detail: `matches “${word}”` } : null);
    const pings = textMentionCount(content);
    consider(config.mentions.enabled, pings >= config.mentions.threshold
        ? { rule: "mentions", label: "Mention spam", action: config.mentions.action, detail: `${pings} mentions (acts at ${config.mentions.threshold})` }
        : null);
    if (config.invites) {
        const invite = blockedInvite(content, config.invites.allowedCodes, vanityCode);
        consider(config.invites.enabled, invite ? { rule: "invites", label: "Invites", action: config.invites.action, detail: `invite \`${invite}\` is not allowed` } : null);
    }
    const allowed = "allowedDomains" in config.links ? config.links.allowedDomains : [];
    const host = blockedLinkHost(content, allowed);
    consider(config.links.enabled, host ? { rule: "links", label: "Links", action: config.links.action, detail: allowed.length ? `${host} is not on the allowed list` : "contains a link" } : null);
    const caps = capsOrFlood(content, config.caps?.threshold);
    consider(Boolean(config.caps?.enabled), caps
        ? { rule: "caps", label: caps === "Excessive Caps" ? "Capitals" : "Character flood", action: config.caps.action, detail: caps === "Excessive Caps" ? `at least ${config.caps.threshold}% capitals` : "5 or more of one character in a row" }
        : null);
    if (config.emoji) {
        const e = emojiOrZalgo(content, config.emoji);
        consider(config.emoji.enabled, e
            ? { rule: "emoji", label: e === "Zalgo Text" ? "Zalgo text" : "Emoji spam", action: config.emoji.action, detail: e === "Zalgo Text" ? "stacked combining marks" : `more than ${config.emoji.maxEmoji} emoji` }
            : null);
    }
    return { hits, offButWouldMatch: off, acting: hits[0] ?? null };
}
