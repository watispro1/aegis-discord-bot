"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_EXEMPTIONS = exports.MAX_AUTOMOD_TIMEOUT_MINUTES = exports.DEFAULT_AUTOMOD_TIMEOUT_MINUTES = exports.MAX_ALLOWLIST = exports.AUTOMOD_RULE_SHORT_LABELS = exports.AUTOMOD_RULE_KEYS = void 0;
exports.enabledAutomodRules = enabledAutomodRules;
exports.cleanIdList = cleanIdList;
exports.clampInt = clampInt;
exports.cleanDomain = cleanDomain;
exports.cleanInviteCode = cleanInviteCode;
exports.mergeAutomodConfig = mergeAutomodConfig;
exports.normalizeAutomodConfig = normalizeAutomodConfig;
exports.forgetAutomodConfig = forgetAutomodConfig;
exports.getAutomodConfig = getAutomodConfig;
exports.onAutomodConfigSaved = onAutomodConfigSaved;
exports.updateAutomodConfig = updateAutomodConfig;
const mongo_1 = require("../database/mongo");
const ttlCache_1 = require("../utils/ttlCache");
const premium_1 = require("../config/premium");
exports.AUTOMOD_RULE_KEYS = ["words", "links", "mentions", "spam", "caps", "invites", "duplicates", "emoji"];
/** Short rule names for status lines. */
exports.AUTOMOD_RULE_SHORT_LABELS = {
    words: "Words", links: "Links", mentions: "Mentions", spam: "Spam",
    caps: "Caps", invites: "Invites", duplicates: "Duplicates", emoji: "Emoji",
};
/** The rules switched on, in AUTOMOD_RULE_KEYS order. Rules missing from `config` count as off. */
function enabledAutomodRules(config) {
    return exports.AUTOMOD_RULE_KEYS.filter(key => config[key]?.enabled === true);
}
/** Most allowed domains or invite codes one rule keeps on a free server; Premium raises it (PREMIUM_LIMITS.automodAllowlist). */
exports.MAX_ALLOWLIST = premium_1.PREMIUM_LIMITS.automodAllowlist.free;
/** Most any server keeps, so a list saved under Premium survives a read after it lapses. */
const MAX_ALLOWLIST_STORED = (0, premium_1.maxLimitValue)("automodAllowlist");
/** Default and bounds for the timeout automod hands out, in minutes (up to 7 days). */
exports.DEFAULT_AUTOMOD_TIMEOUT_MINUTES = 5;
exports.MAX_AUTOMOD_TIMEOUT_MINUTES = 10_080;
/** Most roles or channels one rule (or the global list) may exempt. */
exports.MAX_EXEMPTIONS = 25;
const DEFAULT_CONFIG = {
    words: { enabled: false, action: "delete", list: [] },
    links: { enabled: false, action: "delete", allowedDomains: [] },
    mentions: { enabled: false, action: "timeout", threshold: 5 },
    spam: { enabled: false, action: "timeout", maxMessages: 5, windowSeconds: 5 },
    caps: { enabled: false, action: "delete", threshold: 80 },
    invites: { enabled: false, action: "delete", allowedCodes: [] },
    duplicates: { enabled: false, action: "delete", maxRepeats: 3, windowSeconds: 60 },
    emoji: { enabled: false, action: "delete", maxEmoji: 10, zalgo: true },
    timeoutMinutes: exports.DEFAULT_AUTOMOD_TIMEOUT_MINUTES,
    exemptRoleIds: [],
    exemptChannelIds: [],
};
const SNOWFLAKE = /^\d{17,20}$/;
/** Distinct snowflake IDs, capped. */
function cleanIdList(value, max = exports.MAX_EXEMPTIONS) {
    if (!Array.isArray(value))
        return [];
    return [...new Set(value.map(String).filter(id => SNOWFLAKE.test(id)))].slice(0, max);
}
const ACTIONS = new Set(["delete", "warn", "timeout"]);
function normalizeRule(rule, fallback) {
    const merged = { ...fallback, ...(rule ?? {}) };
    return {
        ...merged,
        enabled: merged.enabled === true,
        action: ACTIONS.has(String(merged.action)) ? merged.action : fallback.action,
        exemptRoleIds: cleanIdList(merged.exemptRoleIds),
        exemptChannelIds: cleanIdList(merged.exemptChannelIds),
    };
}
/** A whole number clamped to [min, max], or the fallback when the value is not a finite number. */
function clampInt(value, min, max, fallback) {
    return typeof value === "number" && Number.isFinite(value) ? Math.max(min, Math.min(max, Math.round(value))) : fallback;
}
const DOMAIN = /^(?=.{3,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
/**
 * Turn what a moderator typed ("https://www.YouTube.com/watch", "*.github.io")
 * into a bare lowercase domain, or null when it is not one.
 */
function cleanDomain(raw) {
    if (typeof raw !== "string")
        return null;
    let d = raw.trim().toLowerCase().replace(/^[a-z][a-z0-9+.-]*:\/\//, "").replace(/^\*\./, "");
    d = d.split(/[/?#:]/)[0].replace(/^www\./, "").replace(/\.$/, "");
    return DOMAIN.test(d) ? d : null;
}
const INVITE_CODE = /^[a-z0-9-]{2,32}$/i;
/** An invite code from a code or a full invite URL, or null. Codes are case-sensitive on Discord, so case is kept. */
function cleanInviteCode(raw) {
    if (typeof raw !== "string")
        return null;
    const code = raw.trim().replace(/^(?:https?:\/\/)?(?:www\.)?(?:discord(?:app)?\.com\/invite|discord\.gg)\//i, "").split(/[/?#]/)[0];
    return INVITE_CODE.test(code) ? code : null;
}
function cleanList(value, clean) {
    if (!Array.isArray(value))
        return [];
    return [...new Set(value.map(clean).filter((v) => v !== null))].slice(0, MAX_ALLOWLIST_STORED);
}
/**
 * Apply a partial change to a saved config. Rules are merged field by field,
 * so a caller that only knows some fields (the dashboard form, a preset)
 * never wipes the rest, such as per-rule exemptions, caps or the global
 * exemption lists.
 */
function mergeAutomodConfig(current, patch) {
    const out = { ...current };
    for (const key of exports.AUTOMOD_RULE_KEYS) {
        if (patch[key])
            out[key] = { ...current[key], ...patch[key] };
    }
    if (patch.timeoutMinutes !== undefined)
        out.timeoutMinutes = patch.timeoutMinutes;
    if (patch.exemptRoleIds)
        out.exemptRoleIds = patch.exemptRoleIds;
    if (patch.exemptChannelIds)
        out.exemptChannelIds = patch.exemptChannelIds;
    return normalizeAutomodConfig(current.guildId, out);
}
function normalizeWordsRule(rule) {
    const normalized = normalizeRule(rule, DEFAULT_CONFIG.words);
    return {
        ...normalized,
        list: Array.isArray(rule?.list)
            ? rule.list.map(item => String(item).trim().toLowerCase()).filter(Boolean)
            : DEFAULT_CONFIG.words.list,
    };
}
function normalizeMentionsRule(rule) {
    const normalized = normalizeRule(rule, DEFAULT_CONFIG.mentions);
    const thresholdValue = typeof rule?.threshold === "number" && Number.isFinite(rule.threshold)
        ? Number(rule.threshold)
        : DEFAULT_CONFIG.mentions.threshold;
    return {
        ...normalized,
        threshold: Math.max(1, Math.min(50, thresholdValue)),
    };
}
function normalizeSpamRule(rule) {
    const normalized = normalizeRule(rule, DEFAULT_CONFIG.spam);
    const maxMessages = typeof rule?.maxMessages === "number" && Number.isFinite(rule.maxMessages)
        ? Math.max(2, Math.min(30, rule.maxMessages))
        : DEFAULT_CONFIG.spam.maxMessages;
    const windowSeconds = typeof rule?.windowSeconds === "number" && Number.isFinite(rule.windowSeconds)
        ? Math.max(2, Math.min(60, rule.windowSeconds))
        : DEFAULT_CONFIG.spam.windowSeconds;
    return { ...normalized, maxMessages, windowSeconds };
}
function normalizeCapsRule(rule) {
    const normalized = normalizeRule(rule, DEFAULT_CONFIG.caps);
    const threshold = typeof rule?.threshold === "number" && Number.isFinite(rule.threshold)
        ? Math.max(50, Math.min(100, Math.round(rule.threshold)))
        : DEFAULT_CONFIG.caps.threshold;
    return { ...normalized, threshold };
}
function normalizeLinksRule(rule) {
    return { ...normalizeRule(rule, DEFAULT_CONFIG.links), allowedDomains: cleanList(rule?.allowedDomains, cleanDomain) };
}
function normalizeInvitesRule(rule) {
    return { ...normalizeRule(rule, DEFAULT_CONFIG.invites), allowedCodes: cleanList(rule?.allowedCodes, cleanInviteCode) };
}
function normalizeDuplicatesRule(rule) {
    const d = DEFAULT_CONFIG.duplicates;
    return {
        ...normalizeRule(rule, d),
        maxRepeats: clampInt(rule?.maxRepeats, 2, 10, d.maxRepeats),
        windowSeconds: clampInt(rule?.windowSeconds, 10, 600, d.windowSeconds),
    };
}
function normalizeEmojiRule(rule) {
    const d = DEFAULT_CONFIG.emoji;
    return { ...normalizeRule(rule, d), maxEmoji: clampInt(rule?.maxEmoji, 3, 50, d.maxEmoji), zalgo: rule?.zalgo !== false };
}
function normalizeAutomodConfig(guildId, source) {
    const config = source ?? {};
    return {
        guildId,
        words: normalizeWordsRule(config.words),
        links: normalizeLinksRule(config.links),
        mentions: normalizeMentionsRule(config.mentions),
        spam: normalizeSpamRule(config.spam),
        caps: normalizeCapsRule(config.caps),
        invites: normalizeInvitesRule(config.invites),
        duplicates: normalizeDuplicatesRule(config.duplicates),
        emoji: normalizeEmojiRule(config.emoji),
        timeoutMinutes: clampInt(config.timeoutMinutes, 1, exports.MAX_AUTOMOD_TIMEOUT_MINUTES, exports.DEFAULT_AUTOMOD_TIMEOUT_MINUTES),
        exemptRoleIds: cleanIdList(config.exemptRoleIds, 100),
        exemptChannelIds: cleanIdList(config.exemptChannelIds, 100),
    };
}
/**
 * Read on every message, so cached. Saves through updateAutomodConfig refresh
 * the entry at once; the TTL only bounds edits made around this module.
 */
const automodCache = new ttlCache_1.TtlCache(60_000);
async function loadAutomodConfig(guildId) {
    const doc = await mongo_1.AutomodModel.findOne({ guildId }).lean();
    if (!doc)
        return normalizeAutomodConfig(guildId);
    const { _id, __v, ...config } = doc;
    return normalizeAutomodConfig(guildId, config);
}
/** Drops the cached automod settings for one server, after its data is deleted. */
function forgetAutomodConfig(guildId) {
    automodCache.delete(guildId);
}
async function getAutomodConfig(guildId) {
    return structuredClone(await automodCache.getOrLoad(guildId, () => loadAutomodConfig(guildId)));
}
const savedListeners = [];
/** Called after every saved automod change (the Discord AutoMod auto-sync listens here). */
function onAutomodConfigSaved(listener) {
    savedListeners.push(listener);
    return () => {
        const i = savedListeners.indexOf(listener);
        if (i >= 0)
            savedListeners.splice(i, 1);
    };
}
async function updateAutomodConfig(guildId, config) {
    const normalized = mergeAutomodConfig(await getAutomodConfig(guildId), config);
    automodCache.delete(guildId);
    await mongo_1.AutomodModel.updateOne({ guildId }, { $set: normalized }, { upsert: true });
    automodCache.delete(guildId);
    automodCache.set(guildId, structuredClone(normalized));
    for (const listener of savedListeners) {
        try {
            listener(guildId);
        }
        catch { /* a listener never blocks a save */ }
    }
    return normalized;
}
