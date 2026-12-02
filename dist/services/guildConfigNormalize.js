"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DISCORD_ID = exports.MAX_WARN_EXPIRY_DAYS = exports.MAX_ROLES_PER_PANEL = exports.GOODBYE_MESSAGE_MAX = exports.MODULE_SWITCH_KEYS = void 0;
exports.normalizeModuleSwitches = normalizeModuleSwitches;
exports.normalizeMaxRolesPerPanel = normalizeMaxRolesPerPanel;
exports.normalizeWarnExpiryDays = normalizeWarnExpiryDays;
exports.optionalId = optionalId;
exports.normalizeThresholds = normalizeThresholds;
exports.normalizeLogChannels = normalizeLogChannels;
exports.asRecord = asRecord;
exports.normalizeGuildConfig = normalizeGuildConfig;
exports.guildConfigSetPaths = guildConfigSetPaths;
/**
 * Guild config shape, defaults and normalisers. Pure: no database access, so
 * every rule here is unit-tested directly. Storage, caching and the one-time
 * legacy copy live in configuration.ts, which re-exports everything here.
 */
const ticketTranscript_1 = require("./ticketTranscript");
const embedSpec_1 = require("./embedSpec");
const incidentLogic_1 = require("./incidentLogic");
const trustEngine_1 = require("./trustEngine");
const modmailLogic_1 = require("./modmailLogic");
const digestLogic_1 = require("./digestLogic");
const mediaSafety_1 = require("./mediaSafety");
exports.MODULE_SWITCH_KEYS = ["tickets", "giveaways", "scheduled", "appeals"];
function normalizeModuleSwitches(value) {
    const o = value && typeof value === "object" && !Array.isArray(value) ? value : {};
    return { tickets: o.tickets !== false, giveaways: o.giveaways !== false, scheduled: o.scheduled !== false, appeals: o.appeals !== false };
}
const DEFAULT_CONFIG = {
    prefix: "!",
    language: "en",
    loggingEnabled: false,
    loggingChannelId: null,
    logCategories: null,
    welcomeEnabled: false,
    welcomeChannelId: null,
    welcomeMessage: "Welcome {user} to **{server}**! You are member #{member_count}.",
    welcomeRoleId: null,
    suggestionsChannelId: null,
    escalation: {
        enabled: false,
        thresholds: [],
        warnExpiryDays: null,
    },
    tickets: {
        logChannelId: null,
        autoCloseHours: 48,
        transcriptLogging: true,
    },
    roles: {
        maxRolesPerPanel: 25,
    },
    welcomeEmbed: null,
    goodbyeEnabled: false,
    goodbyeChannelId: null,
    goodbyeMessage: "**{username}** left {server}. We now have {memberCount} members.",
    goodbyeEmbed: null,
    autorespondersEnabled: true,
    onboardingDismissed: false,
    logChannels: null,
    incident: (0, incidentLogic_1.normalizeIncidentConfig)(undefined),
    modules: normalizeModuleSwitches(undefined),
    trust: (0, trustEngine_1.normalizeTrustConfig)(undefined),
    modmail: (0, modmailLogic_1.normalizeModmailConfig)(undefined),
    digest: (0, digestLogic_1.normalizeDigestConfig)(undefined),
    mediaSafety: (0, mediaSafety_1.normalizeMediaSafety)(undefined),
};
exports.GOODBYE_MESSAGE_MAX = 1000;
exports.MAX_ROLES_PER_PANEL = 25;
function normalizeMaxRolesPerPanel(value) {
    const n = Number(value);
    if (!Number.isFinite(n) || n < 1)
        return DEFAULT_CONFIG.roles.maxRolesPerPanel;
    return Math.min(exports.MAX_ROLES_PER_PANEL, Math.floor(n));
}
/** Longest configurable warning expiry; warnings are deleted after a year anyway. */
exports.MAX_WARN_EXPIRY_DAYS = 365;
function normalizeWarnExpiryDays(value) {
    if (value === null || value === undefined)
        return null;
    const days = Number(value);
    return Number.isInteger(days) && days >= 1 && days <= exports.MAX_WARN_EXPIRY_DAYS ? days : null;
}
exports.DISCORD_ID = /^\d{17,20}$/;
const LOG_CATEGORIES = new Set([
    "modActions", "memberJoins", "memberLeaves", "messageEdits",
    "messageDeletes", "roleChanges", "channelEvents", "voiceEvents",
]);
const ESCALATION_ACTIONS = new Set(["timeout", "kick", "ban"]);
function optionalId(value) {
    return value === null || value === undefined ? null : exports.DISCORD_ID.test(String(value)) ? String(value) : null;
}
function normalizeThresholds(value) {
    if (!Array.isArray(value))
        return [];
    return value.slice(0, 20).flatMap((entry) => {
        if (!entry || typeof entry !== "object")
            return [];
        const item = entry;
        const atWarnings = Number(item.atWarnings);
        const action = String(item.action);
        if (!Number.isInteger(atWarnings) || atWarnings < 1 || atWarnings > 100 || !ESCALATION_ACTIONS.has(action))
            return [];
        const duration = Number(item.durationMinutes);
        return [{
                atWarnings,
                action: action,
                ...(action === "timeout" && Number.isInteger(duration) && duration >= 1 && duration <= 28 * 24 * 60
                    ? { durationMinutes: duration }
                    : {}),
            }];
    });
}
function normalizeLogCategories(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    return Object.fromEntries(Object.entries(value)
        .filter(([key, val]) => LOG_CATEGORIES.has(key) && typeof val === "boolean")
        .map(([key, val]) => [key, val]));
}
/** Per-category log channel overrides: known categories and snowflakes only. */
function normalizeLogChannels(value) {
    if (!value || typeof value !== "object" || Array.isArray(value))
        return null;
    const out = Object.fromEntries(Object.entries(value)
        .filter(([key, val]) => LOG_CATEGORIES.has(key) && typeof val === "string" && exports.DISCORD_ID.test(val)));
    return Object.keys(out).length ? out : null;
}
function asRecord(value) {
    return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function normalizeGuildConfig(guildId, source) {
    const config = source ?? {};
    const tickets = asRecord(config.tickets);
    const roles = asRecord(config.roles);
    return {
        guildId,
        prefix: typeof config.prefix === "string" && config.prefix.length <= 16 ? config.prefix : DEFAULT_CONFIG.prefix,
        language: typeof config.language === "string" && config.language.length <= 10 ? config.language : DEFAULT_CONFIG.language,
        loggingEnabled: config.loggingEnabled === true,
        loggingChannelId: optionalId(config.loggingChannelId),
        logCategories: normalizeLogCategories(config.logCategories),
        welcomeEnabled: config.welcomeEnabled === true,
        welcomeChannelId: optionalId(config.welcomeChannelId),
        welcomeMessage: typeof config.welcomeMessage === "string" && config.welcomeMessage.length <= 1000 ? config.welcomeMessage : DEFAULT_CONFIG.welcomeMessage,
        welcomeRoleId: optionalId(config.welcomeRoleId),
        suggestionsChannelId: optionalId(config.suggestionsChannelId),
        escalation: {
            enabled: Boolean(config.escalation && typeof config.escalation === "object" && config.escalation.enabled === true),
            thresholds: normalizeThresholds(config.escalation && typeof config.escalation === "object" ? config.escalation.thresholds : []),
            warnExpiryDays: normalizeWarnExpiryDays(config.escalation && typeof config.escalation === "object" ? config.escalation.warnExpiryDays : null),
        },
        tickets: {
            logChannelId: optionalId(tickets.logChannelId),
            autoCloseHours: (0, ticketTranscript_1.normalizeAutoCloseHours)(tickets.autoCloseHours),
            transcriptLogging: tickets.transcriptLogging !== false,
        },
        roles: {
            maxRolesPerPanel: normalizeMaxRolesPerPanel(roles.maxRolesPerPanel),
        },
        welcomeEmbed: (0, embedSpec_1.normalizeEmbedSpec)(config.welcomeEmbed),
        goodbyeEnabled: config.goodbyeEnabled === true,
        goodbyeChannelId: optionalId(config.goodbyeChannelId),
        goodbyeMessage: typeof config.goodbyeMessage === "string" && config.goodbyeMessage.length <= exports.GOODBYE_MESSAGE_MAX ? config.goodbyeMessage : DEFAULT_CONFIG.goodbyeMessage,
        goodbyeEmbed: (0, embedSpec_1.normalizeEmbedSpec)(config.goodbyeEmbed),
        autorespondersEnabled: config.autorespondersEnabled !== false,
        onboardingDismissed: config.onboardingDismissed === true,
        logChannels: normalizeLogChannels(config.logChannels),
        incident: (0, incidentLogic_1.normalizeIncidentConfig)(config.incident),
        modules: normalizeModuleSwitches(config.modules),
        trust: (0, trustEngine_1.normalizeTrustConfig)(config.trust),
        modmail: (0, modmailLogic_1.normalizeModmailConfig)(config.modmail),
        digest: (0, digestLogic_1.normalizeDigestConfig)(config.digest),
        mediaSafety: (0, mediaSafety_1.normalizeMediaSafety)(config.mediaSafety),
    };
}
/** Turns `{ tickets: { autoCloseHours: 5 } }` into `{ "tickets.autoCloseHours": 5 }` for the nested settings. */
function guildConfigSetPaths(update) {
    const flat = new Set([
        "prefix", "language", "loggingEnabled", "loggingChannelId", "logCategories",
        "welcomeEnabled", "welcomeChannelId", "welcomeMessage", "welcomeRoleId",
        "suggestionsChannelId", "escalation",
        "goodbyeEnabled", "goodbyeChannelId", "goodbyeMessage", "autorespondersEnabled", "onboardingDismissed",
    ]);
    // Stored as whole sub-documents, so they are normalised here rather than per field.
    const whole = {
        welcomeEmbed: (v) => (v === null ? null : (0, embedSpec_1.normalizeEmbedSpec)(v)),
        goodbyeEmbed: (v) => (v === null ? null : (0, embedSpec_1.normalizeEmbedSpec)(v)),
        logChannels: normalizeLogChannels,
        incident: incidentLogic_1.normalizeIncidentConfig,
        modules: normalizeModuleSwitches,
        trust: trustEngine_1.normalizeTrustConfig,
        modmail: modmailLogic_1.normalizeModmailConfig,
        digest: digestLogic_1.normalizeDigestConfig,
        mediaSafety: mediaSafety_1.normalizeMediaSafety,
    };
    // Nested settings are normalised on the way in: their schema paths are typed.
    const nested = {
        tickets: {
            logChannelId: optionalId,
            autoCloseHours: ticketTranscript_1.normalizeAutoCloseHours,
            transcriptLogging: (v) => v !== false,
        },
        roles: {
            maxRolesPerPanel: normalizeMaxRolesPerPanel,
        },
    };
    const set = {};
    for (const [key, value] of Object.entries(update)) {
        if (value === undefined)
            continue;
        if (flat.has(key)) {
            set[key] = value;
        }
        else if (whole[key]) {
            set[key] = whole[key](value);
        }
        else if (nested[key]) {
            const sub = asRecord(value);
            for (const [field, normalize] of Object.entries(nested[key])) {
                if (sub[field] !== undefined)
                    set[`${key}.${field}`] = normalize(sub[field]);
            }
        }
    }
    return set;
}
