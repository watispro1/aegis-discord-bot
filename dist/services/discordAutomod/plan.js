"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.IMPERSONATION_KEYWORDS = exports.INVITE_PATTERN = exports.DEFAULT_CUSTOM_MESSAGE = exports.DEFAULT_PRESETS = exports.RECOMMENDED_KINDS = exports.KIND_LABELS = exports.RULE_PREFIX = exports.LIMITS = exports.PRESET = exports.EVENT = exports.ACTION = exports.TRIGGER = exports.NATIVE_KINDS = void 0;
exports.triggerLimit = triggerLimit;
exports.defaultNativeSettings = defaultNativeSettings;
exports.normalizeNativeSettings = normalizeNativeSettings;
exports.toKeyword = toKeyword;
exports.buildNativePlan = buildNativePlan;
exports.NATIVE_KINDS = ["presets", "spam", "mentions", "invites", "words", "profile"];
exports.TRIGGER = { keyword: 1, spam: 3, preset: 4, mentionSpam: 5, memberProfile: 6 };
exports.ACTION = { block: 1, alert: 2, timeout: 3, blockInteraction: 4 };
exports.EVENT = { messageSend: 1, memberUpdate: 2 };
/** Discord keyword presets. */
exports.PRESET = { profanity: 1, sexualContent: 2, slurs: 3 };
exports.LIMITS = {
    keywordRules: 6,
    keywords: 1000,
    keywordLength: 60,
    keywordAllowList: 100,
    exemptRoles: 20,
    exemptChannels: 50,
    timeoutSeconds: 2_419_200,
    customMessage: 150,
};
/** How many rules of each trigger type Discord allows in one server. */
function triggerLimit(triggerType) {
    return triggerType === exports.TRIGGER.keyword ? exports.LIMITS.keywordRules : 1;
}
/** Every rule Aegis creates starts with this, so staff can tell them apart in Server Settings. */
exports.RULE_PREFIX = "Aegis: ";
exports.KIND_LABELS = {
    presets: "Harmful language (Discord's profanity, sexual content and slur lists)",
    spam: "Suspected spam (Discord's spam detection)",
    mentions: "Mention spam and mention raids",
    invites: "Invite links to other servers",
    words: "Your blocked words",
    profile: "Member names (blocked words and staff impersonation in names)",
};
/** What `/automod discord setup` creates: everything except the member-name rule, which can lock members out until they rename. */
exports.RECOMMENDED_KINDS = {
    presets: true, spam: true, mentions: true, invites: true, words: true, profile: false,
};
exports.DEFAULT_PRESETS = [exports.PRESET.profanity, exports.PRESET.sexualContent, exports.PRESET.slurs];
exports.DEFAULT_CUSTOM_MESSAGE = "This message was blocked by the server's AutoMod.";
function defaultNativeSettings() {
    return { active: false, kinds: { ...exports.RECOMMENDED_KINDS }, presets: [...exports.DEFAULT_PRESETS], customMessage: null };
}
/** Clean a stored record (or a partial one) into settings. */
function normalizeNativeSettings(raw) {
    const base = defaultNativeSettings();
    const kinds = { ...base.kinds };
    for (const k of exports.NATIVE_KINDS)
        if (typeof raw?.kinds?.[k] === "boolean")
            kinds[k] = raw.kinds[k];
    const presets = Array.isArray(raw?.presets)
        ? [...new Set(raw.presets.map(Number).filter(p => p === 1 || p === 2 || p === 3))].sort()
        : base.presets;
    const message = typeof raw?.customMessage === "string" ? raw.customMessage.trim().slice(0, exports.LIMITS.customMessage) : "";
    return { active: raw?.active === true, kinds, presets, customMessage: message || null };
}
/** Invite links on Discord's own domains; Rust regex, case-insensitive. */
exports.INVITE_PATTERN = String.raw `(?i)(discord(app)?\.com/invite|discord\.gg|dsc\.gg)/[a-z0-9-]+`;
/** Names that pretend to be Discord or its staff, for the member-name rule. */
exports.IMPERSONATION_KEYWORDS = [
    "*discord staff*", "*discord support*", "*discord moderator*", "*discord admin*", "*trust and safety*", "*system message*",
];
/** Which Aegis rule supplies each native rule's own exemptions and action. */
const SOURCE_RULE = {
    presets: "words", spam: "spam", mentions: "mentions", invites: "invites", words: "words", profile: null,
};
/** A blocked word as a Discord keyword: Aegis matches anywhere in a message, so it gets wildcards on both sides. */
function toKeyword(word) {
    const w = word.trim().toLowerCase();
    if (!w || w.includes("*"))
        return null;
    const keyword = `*${w}*`;
    return keyword.length <= exports.LIMITS.keywordLength ? keyword : null;
}
/** Split into chunks of `size`. */
function chunk(list, size) {
    const out = [];
    for (let i = 0; i < list.length; i += size)
        out.push(list.slice(i, i + size));
    return out;
}
const unique = (ids) => [...new Set(ids)];
function exemptions(config, kind, facts, capped) {
    const source = SOURCE_RULE[kind];
    const rule = source ? config[source] : null;
    const configured = unique([...config.exemptRoleIds, ...(rule?.exemptRoleIds ?? [])]);
    const allRoles = unique([...configured, ...facts.staffRoleIds]);
    const allChannels = kind === "profile" ? [] : unique([...config.exemptChannelIds, ...(rule?.exemptChannelIds ?? [])]);
    const roles = allRoles.slice(0, exports.LIMITS.exemptRoles);
    const channels = allChannels.slice(0, exports.LIMITS.exemptChannels);
    if (capped) {
        const add = (message) => capped.set(message, [...(capped.get(message) ?? []), kind]);
        const droppedConfigured = configured.slice(exports.LIMITS.exemptRoles);
        const droppedStaff = allRoles.length - roles.length - droppedConfigured.length;
        if (droppedConfigured.length) {
            add(`Discord allows ${exports.LIMITS.exemptRoles} exempt roles per rule, so these exempt roles are not exempt there: ${droppedConfigured.map(id => `<@&${id}>`).join(", ")}.`);
        }
        if (droppedStaff > 0)
            add(`${droppedStaff} staff role(s) were left out of Discord's ${exports.LIMITS.exemptRoles}-role exemption list to keep your configured exemptions.`);
        if (allChannels.length > channels.length) {
            add(`Discord allows ${exports.LIMITS.exemptChannels} exempt channels per rule, so ${allChannels.length - channels.length} exempt channel(s) were left out.`);
        }
    }
    return { roles, channels };
}
/** One note per distinct cap problem, naming the rules it affects. */
function capNotes(capped) {
    return [...capped].map(([message, kinds]) => {
        const names = unique(kinds).map(k => exports.KIND_LABELS[k].split(" (")[0]);
        return `${names.join(", ")}: ${message}`;
    });
}
function messageActions(config, kind, facts, message) {
    const actions = [{ type: exports.ACTION.block, metadata: { custom_message: message } }];
    if (facts.alertChannelId)
        actions.push({ type: exports.ACTION.alert, metadata: { channel_id: facts.alertChannelId } });
    const source = SOURCE_RULE[kind];
    const canTimeout = kind === "words" || kind === "invites" || kind === "mentions";
    if (canTimeout && source && config[source].action === "timeout" && facts.botCanTimeout) {
        const seconds = Math.max(60, Math.min(config.timeoutMinutes * 60, exports.LIMITS.timeoutSeconds));
        actions.push({ type: exports.ACTION.timeout, metadata: { duration_seconds: seconds } });
    }
    return actions;
}
function rule(slot, kind, name, trigger, metadata, actions, ex, event = exports.EVENT.messageSend) {
    return {
        slot, kind,
        body: {
            name: `${exports.RULE_PREFIX}${name}`.slice(0, 100),
            event_type: event, trigger_type: trigger, trigger_metadata: metadata,
            actions, enabled: true, exempt_roles: ex.roles, exempt_channels: ex.channels,
        },
    };
}
/** The native rules Aegis wants in a server. Rules are ordered presets, spam, mentions, invites, words, profile. */
function buildNativePlan(config, settings, facts) {
    const rules = [];
    const notes = [];
    if (!settings.active)
        return { rules, notes };
    const message = settings.customMessage ?? exports.DEFAULT_CUSTOM_MESSAGE;
    const on = settings.kinds;
    const capped = new Map();
    if (on.presets && settings.presets.length) {
        rules.push(rule("presets", "presets", "Harmful language", exports.TRIGGER.preset, { presets: [...settings.presets], allow_list: [] }, messageActions(config, "presets", facts, message), exemptions(config, "presets", facts, capped)));
    }
    if (on.spam) {
        rules.push(rule("spam", "spam", "Suspected spam", exports.TRIGGER.spam, {}, messageActions(config, "spam", facts, message), exemptions(config, "spam", facts, capped)));
    }
    if (on.mentions) {
        const limit = Math.max(1, Math.min(50, config.mentions.threshold));
        rules.push(rule("mentions", "mentions", "Mention spam", exports.TRIGGER.mentionSpam, { mention_total_limit: limit, mention_raid_protection_enabled: true }, messageActions(config, "mentions", facts, message), exemptions(config, "mentions", facts, capped)));
    }
    let keywordRules = 0;
    if (on.invites) {
        const codes = unique([...facts.ownInviteCodes, ...config.invites.allowedCodes].map(c => c.toLowerCase()));
        const allow = codes.flatMap(c => [`*discord.gg/${c}`, `*/invite/${c}`]).filter(k => k.length <= exports.LIMITS.keywordLength);
        if (allow.length > exports.LIMITS.keywordAllowList)
            notes.push(`Only the first ${exports.LIMITS.keywordAllowList / 2} allowed invite codes fit in Discord's invite rule.`);
        rules.push(rule("invites", "invites", "Invite links", exports.TRIGGER.keyword, { keyword_filter: [], regex_patterns: [exports.INVITE_PATTERN], allow_list: allow.slice(0, exports.LIMITS.keywordAllowList) }, messageActions(config, "invites", facts, message), exemptions(config, "invites", facts, capped)));
        keywordRules++;
    }
    const keywords = unique(config.words.list.map(toKeyword).filter((k) => k !== null));
    const skipped = config.words.list.length - config.words.list.filter(w => toKeyword(w) !== null).length;
    if (skipped > 0)
        notes.push(`${skipped} blocked word(s) were left out of Discord's rules: longer than ${exports.LIMITS.keywordLength - 2} characters or containing "*".`);
    if (on.words && keywords.length) {
        const room = exports.LIMITS.keywordRules - keywordRules;
        const parts = chunk(keywords, exports.LIMITS.keywords);
        if (parts.length > room)
            notes.push(`Only ${room * exports.LIMITS.keywords} blocked words fit in Discord's ${room} remaining keyword rules.`);
        parts.slice(0, room).forEach((part, i) => {
            const name = parts.length > 1 ? `Blocked words (${i + 1})` : "Blocked words";
            rules.push(rule(`words-${i + 1}`, "words", name, exports.TRIGGER.keyword, { keyword_filter: part, regex_patterns: [], allow_list: [] }, messageActions(config, "words", facts, message), exemptions(config, "words", facts, capped)));
        });
    }
    else if (on.words) {
        notes.push("No blocked words are saved yet, so there is no blocked-words rule. Add words with /automod words add, then sync.");
    }
    if (on.profile) {
        const names = unique([...exports.IMPERSONATION_KEYWORDS, ...keywords]).slice(0, exports.LIMITS.keywords);
        const actions = [{ type: exports.ACTION.blockInteraction }];
        if (facts.alertChannelId)
            actions.push({ type: exports.ACTION.alert, metadata: { channel_id: facts.alertChannelId } });
        rules.push(rule("profile", "profile", "Member names", exports.TRIGGER.memberProfile, { keyword_filter: names, regex_patterns: [], allow_list: [] }, actions, exemptions(config, "profile", facts, capped), exports.EVENT.memberUpdate));
    }
    notes.push(...capNotes(capped));
    if (!facts.alertChannelId)
        notes.push("No log channel is set, so Discord blocks without posting an alert. Set one with /config logging.");
    const wantsTimeout = ["words", "invites", "mentions"].some(k => on[k] && config[k].action === "timeout");
    if (wantsTimeout && !facts.botCanTimeout)
        notes.push("Aegis lacks Moderate Members, so the native rules block messages but can't time members out.");
    return { rules, notes };
}
