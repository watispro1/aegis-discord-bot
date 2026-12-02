"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXEMPT_ROLE_ABOVE_VIEWER_ERROR = exports.RULE_EXEMPTIONS_MAX = exports.EXEMPTION_RULE_LABELS = exports.EXEMPTION_RULES = exports.parseInviteList = exports.parseDomainList = exports.ALLOWED_INVITES_TEXT_MAX = exports.ALLOWED_DOMAINS_TEXT_MAX = exports.ALLOWED_LIST_MAX_COUNT = exports.ALLOWED_INVITE_LINE_MAX = exports.ALLOWED_DOMAIN_LINE_MAX = exports.AUTOMOD_BOUNDS = exports.AUTOMOD_WORDS_TEXT_MAX = exports.AUTOMOD_WORDS_MAX_COUNT = exports.AUTOMOD_WORD_MAX = exports.AUTOMOD_WORD_MIN = exports.AUTOMOD_ACTIONS = void 0;
exports.listCap = listCap;
exports.parseWordList = parseWordList;
exports.parseAutomod = parseAutomod;
exports.isExemptionRule = isExemptionRule;
exports.parseRuleExemptions = parseRuleExemptions;
/**
 * Automod form validation: the rules, the blocked word list, the global
 * exemptions, and one rule's own exemptions (the per-rule form).
 */
const formFields_1 = require("./formFields");
const automod_1 = require("../../services/automod");
const premium_1 = require("../../config/premium");
const premiumLimits_1 = require("../../services/premiumLimits");
exports.AUTOMOD_ACTIONS = ["delete", "warn", "timeout"];
exports.AUTOMOD_WORD_MIN = 2;
exports.AUTOMOD_WORD_MAX = 100;
/** Blocked words on a free server; Premium raises it (PREMIUM_LIMITS.automodWords). */
exports.AUTOMOD_WORDS_MAX_COUNT = premium_1.PREMIUM_LIMITS.automodWords.free;
/**
 * Longest blocked-word text the dashboard accepts: the largest list any server
 * may keep (the Premium cap, of 100-character entries) plus a CRLF line break
 * after each one. The per-server count is checked after parsing.
 */
exports.AUTOMOD_WORDS_TEXT_MAX = (0, premium_1.maxLimitValue)("automodWords") * (exports.AUTOMOD_WORD_MAX + 2);
/**
 * The cap a submitted list is held to: the server's limit, or the saved
 * list's length when that is longer (a server whose Premium ended keeps what
 * it saved and can still edit other settings, but can't grow the list).
 */
function listCap(key, premium, savedLength = 0) {
    return Math.max((0, premium_1.limitValue)(key, premium), savedLength);
}
function tooMany(key, cap, premium, noun, count) {
    return `Keep the list to ${(0, premium_1.num)(cap)} ${noun} or fewer (it has ${(0, premium_1.num)(count)}).${premium ? "" : (0, premiumLimits_1.premiumUpsell)(key, cap)}`;
}
/**
 * The blocked word list as typed: one word or phrase per line.
 * Same rules as `/automod words add`: trimmed, lower-cased, 2 to 100
 * characters. Duplicates are dropped silently.
 */
function parseWordList(raw, cap = exports.AUTOMOD_WORDS_MAX_COUNT, premium = false) {
    const entries = raw.replace(/\r\n/g, "\n").split("\n").map(w => w.trim().toLowerCase()).filter(Boolean);
    const list = [];
    for (const word of entries) {
        if (word.length < exports.AUTOMOD_WORD_MIN || word.length > exports.AUTOMOD_WORD_MAX) {
            return { list, error: `Each blocked word must be ${exports.AUTOMOD_WORD_MIN} to ${exports.AUTOMOD_WORD_MAX} characters ("${word.slice(0, 30)}" is ${word.length}).` };
        }
        if (!list.includes(word))
            list.push(word);
    }
    if (list.length > cap)
        return { list, error: tooMany("automodWords", cap, premium, "words", list.length) };
    return { list, error: null };
}
/** Same bounds as the /automod limit subcommands and normalizeAutomodConfig. */
exports.AUTOMOD_BOUNDS = {
    mentions: { min: 2, max: 50 },
    spamMessages: { min: 2, max: 30 },
    spamWindow: { min: 2, max: 60 },
    duplicatesRepeats: { min: 2, max: 10 },
    duplicatesWindow: { min: 10, max: 600 },
    caps: { min: 50, max: 100 },
    emoji: { min: 3, max: 50 },
    timeout: { min: 1, max: automod_1.MAX_AUTOMOD_TIMEOUT_MINUTES },
};
/** Allowed-list fields: what one line may be before cleaning (the slash options' max lengths). */
exports.ALLOWED_DOMAIN_LINE_MAX = 253;
exports.ALLOWED_INVITE_LINE_MAX = 100;
exports.ALLOWED_LIST_MAX_COUNT = automod_1.MAX_ALLOWLIST;
exports.ALLOWED_DOMAINS_TEXT_MAX = (0, premium_1.maxLimitValue)("automodAllowlist") * (exports.ALLOWED_DOMAIN_LINE_MAX + 2);
exports.ALLOWED_INVITES_TEXT_MAX = (0, premium_1.maxLimitValue)("automodAllowlist") * (exports.ALLOWED_INVITE_LINE_MAX + 2);
const DOMAIN_LIST = { clean: automod_1.cleanDomain, lineMax: exports.ALLOWED_DOMAIN_LINE_MAX, textMax: exports.ALLOWED_DOMAINS_TEXT_MAX, noun: "domain", example: "youtube.com" };
const INVITE_LIST = { clean: automod_1.cleanInviteCode, lineMax: exports.ALLOWED_INVITE_LINE_MAX, textMax: exports.ALLOWED_INVITES_TEXT_MAX, noun: "invite", example: "discord.gg/partner", caseSensitive: true };
/**
 * An allowed list as typed: one entry per line, each cleaned the same way as
 * /automod links allow and /automod invites allow (so pasted URLs work).
 * Duplicates are dropped the way the slash commands compare them: domains
 * ignoring case, invite codes exactly.
 */
function parseAllowList(raw, spec, cap, premium) {
    if (raw.length > spec.textMax)
        return { list: [], error: `The allowed ${spec.noun} list is too long. Keep it to ${(0, premium_1.num)(cap)} entries.` };
    const entries = raw.replace(/\r\n/g, "\n").split("\n").map(line => line.trim()).filter(Boolean);
    const list = [];
    for (const line of entries) {
        const cleaned = line.length <= spec.lineMax ? spec.clean(line) : null;
        if (!cleaned)
            return { list, error: `"${line.slice(0, 40)}" doesn't look like ${spec.noun === "invite" ? "an invite" : "a domain"}. Use one per line, like ${spec.example}.` };
        const same = (v) => (spec.caseSensitive ? v === cleaned : v.toLowerCase() === cleaned.toLowerCase());
        if (!list.some(same))
            list.push(cleaned);
    }
    if (list.length > cap)
        return { list, error: tooMany("automodAllowlist", cap, premium, `${spec.noun}s`, list.length) };
    return { list, error: null };
}
const parseDomainList = (raw, cap = exports.ALLOWED_LIST_MAX_COUNT, premium = false) => parseAllowList(raw, DOMAIN_LIST, cap, premium);
exports.parseDomainList = parseDomainList;
const parseInviteList = (raw, cap = exports.ALLOWED_LIST_MAX_COUNT, premium = false) => parseAllowList(raw, INVITE_LIST, cap, premium);
exports.parseInviteList = parseInviteList;
function allowList(body, key, parse, errors) {
    const raw = body?.[key];
    const r = parse(typeof raw === "string" ? raw : "");
    if (r.error)
        errors.add(key, r.error);
    return r.list;
}
function automodAction(body, key, errors) {
    const raw = (0, formFields_1.field)(body, key);
    if (exports.AUTOMOD_ACTIONS.includes(raw))
        return raw;
    errors.add(key, "Pick delete, warn or timeout.");
    return "delete";
}
function parseAutomod(body, ctx, previous = { exemptRoleIds: [], exemptChannelIds: [] }) {
    const errors = new formFields_1.Errors();
    const premium = ctx.premium === true;
    const wordCap = listCap("automodWords", premium, previous.words?.list?.length);
    const domainCap = listCap("automodAllowlist", premium, previous.links?.allowedDomains?.length);
    const inviteCap = listCap("automodAllowlist", premium, previous.invites?.allowedCodes?.length);
    const rawWords = typeof body?.words_list === "string" ? body.words_list : "";
    const words = rawWords.length > exports.AUTOMOD_WORDS_TEXT_MAX
        ? { list: [], error: `The blocked word list is too long. Keep it to ${(0, premium_1.num)(wordCap)} words of up to ${exports.AUTOMOD_WORD_MAX} characters.` }
        : parseWordList(rawWords, wordCap, premium);
    if (words.error)
        errors.add("words_list", words.error);
    const b = exports.AUTOMOD_BOUNDS;
    const value = {
        words: { enabled: (0, formFields_1.checkbox)(body, "words_enabled"), action: automodAction(body, "words_action", errors), list: words.list },
        links: {
            enabled: (0, formFields_1.checkbox)(body, "links_enabled"),
            action: automodAction(body, "links_action", errors),
            allowedDomains: allowList(body, "links_allowedDomains", raw => (0, exports.parseDomainList)(raw, domainCap, premium), errors),
        },
        invites: {
            enabled: (0, formFields_1.checkbox)(body, "invites_enabled"),
            action: automodAction(body, "invites_action", errors),
            allowedCodes: allowList(body, "invites_allowedCodes", raw => (0, exports.parseInviteList)(raw, inviteCap, premium), errors),
        },
        mentions: {
            enabled: (0, formFields_1.checkbox)(body, "mentions_enabled"),
            action: automodAction(body, "mentions_action", errors),
            threshold: (0, formFields_1.integer)(body, "mentions_threshold", b.mentions.min, b.mentions.max, "Mention limit", errors),
        },
        spam: {
            enabled: (0, formFields_1.checkbox)(body, "spam_enabled"),
            action: automodAction(body, "spam_action", errors),
            maxMessages: (0, formFields_1.integer)(body, "spam_maxMessages", b.spamMessages.min, b.spamMessages.max, "Message limit", errors),
            windowSeconds: (0, formFields_1.integer)(body, "spam_windowSeconds", b.spamWindow.min, b.spamWindow.max, "Time window", errors),
        },
        duplicates: {
            enabled: (0, formFields_1.checkbox)(body, "duplicates_enabled"),
            action: automodAction(body, "duplicates_action", errors),
            maxRepeats: (0, formFields_1.integer)(body, "duplicates_maxRepeats", b.duplicatesRepeats.min, b.duplicatesRepeats.max, "Identical messages allowed", errors),
            windowSeconds: (0, formFields_1.integer)(body, "duplicates_windowSeconds", b.duplicatesWindow.min, b.duplicatesWindow.max, "Duplicate time window", errors),
        },
        caps: {
            enabled: (0, formFields_1.checkbox)(body, "caps_enabled"),
            action: automodAction(body, "caps_action", errors),
            threshold: (0, formFields_1.integer)(body, "caps_threshold", b.caps.min, b.caps.max, "Capitals percentage", errors),
        },
        emoji: {
            enabled: (0, formFields_1.checkbox)(body, "emoji_enabled"),
            action: automodAction(body, "emoji_action", errors),
            maxEmoji: (0, formFields_1.integer)(body, "emoji_maxEmoji", b.emoji.min, b.emoji.max, "Emoji allowed", errors),
            zalgo: (0, formFields_1.checkbox)(body, "emoji_zalgo"),
        },
        timeoutMinutes: (0, formFields_1.integer)(body, "timeoutMinutes", b.timeout.min, b.timeout.max, "Timeout length", errors),
        exemptRoleIds: (0, formFields_1.pickedIds)(body, "exempt_roles", id => ctx.roles.has(id), previous.exemptRoleIds, "exempt roles", errors),
        exemptChannelIds: (0, formFields_1.pickedIds)(body, "exempt_channels", id => ctx.textChannelIds.has(id), previous.exemptChannelIds, "exempt channels", errors),
    };
    return (0, formFields_1.finish)(errors, value);
}
/** The rules that can carry their own exemptions, as the per-rule form posts them. */
exports.EXEMPTION_RULES = ["words", "links", "invites", "mentions", "spam", "duplicates", "caps", "emoji"];
exports.EXEMPTION_RULE_LABELS = {
    words: "Blocked words", links: "Links", invites: "Invites", mentions: "Mention spam", spam: "Message spam",
    duplicates: "Duplicate messages", caps: "Capitals", emoji: "Emoji and zalgo",
};
/** Same cap as /automod exempt: 25 roles and 25 channels per rule. */
exports.RULE_EXEMPTIONS_MAX = 25;
function isExemptionRule(value) {
    return typeof value === "string" && exports.EXEMPTION_RULES.includes(value);
}
/**
 * Shown when a viewer adds or removes a role at or above their own highest
 * role. Exempting such a role changes how automod treats people above them,
 * so it follows the same rule as handing a role out.
 */
exports.EXEMPT_ROLE_ABOVE_VIEWER_ERROR = "One of those roles is equal to or above your highest role, so you can't change its exemption. Ask someone above it (or the server owner).";
/**
 * One rule's exemption lists from the per-rule form. Each ID must be a role or
 * text channel Aegis can see, or one already on the list (so an exemption set
 * with /automod on a channel the picker does not show is kept). Roles at or
 * above the viewer's highest role may stay as they are but can't be added or
 * removed by that viewer.
 */
function parseRuleExemptions(body, ctx, saved) {
    const errors = new formFields_1.Errors();
    const ruleRaw = (0, formFields_1.field)(body, "rule");
    if (!isExemptionRule(ruleRaw)) {
        errors.add("rule", "Pick one of the automod rules.");
        return (0, formFields_1.finish)(errors, { rule: "words", exemptRoleIds: [], exemptChannelIds: [] });
    }
    const savedRoles = saved.exemptRoleIds ?? [];
    const savedChannels = saved.exemptChannelIds ?? [];
    const exemptRoleIds = (0, formFields_1.pickedIds)(body, "roles", id => ctx.roles.has(id), savedRoles, "roles", errors, exports.RULE_EXEMPTIONS_MAX);
    const exemptChannelIds = (0, formFields_1.pickedIds)(body, "channels", id => ctx.textChannelIds.has(id), savedChannels, "channels", errors, exports.RULE_EXEMPTIONS_MAX);
    const changed = [...exemptRoleIds.filter(id => !savedRoles.includes(id)), ...savedRoles.filter(id => !exemptRoleIds.includes(id))];
    if (changed.some(id => ctx.roles.get(id)?.aboveViewer))
        errors.add("roles", exports.EXEMPT_ROLE_ABOVE_VIEWER_ERROR);
    return (0, formFields_1.finish)(errors, { rule: ruleRaw, exemptRoleIds, exemptChannelIds });
}
