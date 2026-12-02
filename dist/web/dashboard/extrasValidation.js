"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TIMEOUT_CHOICES = void 0;
exports.parseIncidentOptions = parseIncidentOptions;
exports.parseIncidentStart = parseIncidentStart;
exports.parseIncidentSettings = parseIncidentSettings;
exports.parseMemberAction = parseMemberAction;
exports.parseModuleSwitches = parseModuleSwitches;
exports.searchQuery = searchQuery;
exports.parseTrustSettings = parseTrustSettings;
/** Form parsing for the Incident, Members, Analytics and settings-transfer pages. Same rules as validation.ts. */
const incidentLogic_1 = require("../../services/incidentLogic");
const guildConfigNormalize_1 = require("../../services/guildConfigNormalize");
const trustEngine_1 = require("../../services/trustEngine");
const validation_1 = require("./validation");
const extras_1 = require("./extras");
function channelList(body, key, ctx, errors, label) {
    const ids = [...new Set((0, validation_1.fieldValues)(body, key))].slice(0, 50);
    const bad = ids.filter(id => !ctx.textChannelIds.has(id) || ctx.hiddenChannelIds?.has(id));
    if (bad.length)
        errors.add(key, `${bad.length} of the ${label} can't be used: Aegis can't see them, or they are not text channels. Untick them.`);
    return ids.filter(id => !bad.includes(id));
}
function parseIncidentOptions(body, ctx, errors) {
    const lockModeRaw = (0, validation_1.field)(body, "lockMode");
    const lockMode = lockModeRaw === "public" || lockModeRaw === "selected" ? lockModeRaw : "none";
    const gateRaw = (0, validation_1.field)(body, "joinGate");
    const joinGate = gateRaw === "kick" || gateRaw === "off" ? gateRaw : "timeout";
    const lockChannelIds = channelList(body, "lockChannelIds", ctx, errors, "channels to lock");
    if (lockMode === "selected" && !lockChannelIds.length && !errors.map.lockChannelIds)
        errors.add("lockChannelIds", "Pick at least one channel to lock, or choose another lock option.");
    return {
        durationMinutes: (0, validation_1.integer)(body, "durationMinutes", 1, incidentLogic_1.INCIDENT_MAX_MINUTES, "The duration", errors, { blank: 60 }),
        slowmodeSeconds: (0, validation_1.integer)(body, "slowmodeSeconds", 0, incidentLogic_1.MAX_SLOWMODE_SECONDS, "Slowmode", errors, { blank: 0 }),
        slowmodeChannelIds: channelList(body, "slowmodeChannelIds", ctx, errors, "slowmode channels"),
        lockMode,
        lockChannelIds,
        joinGate,
        minAccountAgeDays: (0, validation_1.integer)(body, "minAccountAgeDays", 1, 365, "The account age", errors, { blank: 7 }),
        gateTimeoutMinutes: (0, validation_1.integer)(body, "gateTimeoutMinutes", 1, incidentLogic_1.MAX_GATE_TIMEOUT_MINUTES, "The timeout length", errors, { blank: 60 }),
        pauseInvites: (0, validation_1.checkbox)(body, "pauseInvites"),
    };
}
function parseIncidentStart(body, ctx) {
    const errors = new validation_1.Errors();
    const reason = (0, validation_1.field)(body, "reason").slice(0, 300);
    const options = parseIncidentOptions(body, ctx, errors);
    return (0, validation_1.finish)(errors, { options, reason });
}
function parseIncidentSettings(body, ctx) {
    const errors = new validation_1.Errors();
    const defaults = parseIncidentOptions(body, ctx, errors);
    const config = (0, incidentLogic_1.normalizeIncidentConfig)({
        autoTrigger: {
            enabled: (0, validation_1.checkbox)(body, "autoEnabled"),
            joins: (0, validation_1.integer)(body, "autoJoins", 3, 500, "Joins", errors, { blank: 10 }),
            seconds: (0, validation_1.integer)(body, "autoSeconds", 5, 600, "Seconds", errors, { blank: 30 }),
        },
        defaults,
    });
    return (0, validation_1.finish)(errors, config);
}
/** Timeout lengths offered on the member page, in minutes. */
exports.TIMEOUT_CHOICES = [[5, "5 minutes"], [60, "1 hour"], [360, "6 hours"], [1440, "1 day"], [10080, "1 week"], [40320, "28 days"]];
function parseMemberAction(body) {
    const errors = new validation_1.Errors();
    const action = (0, validation_1.field)(body, "action");
    if (!extras_1.MEMBER_ACTIONS.includes(action))
        errors.add("action", "Pick an action.");
    const reason = (0, validation_1.field)(body, "reason").trim();
    if (!reason)
        errors.add("reason", "Give a reason; it goes on the case and in the mod log.");
    else if (reason.length > 400)
        errors.add("reason", "Keep the reason under 400 characters.");
    const minutes = Number((0, validation_1.field)(body, "minutes") || "60");
    if (action === "timeout" && !exports.TIMEOUT_CHOICES.some(([m]) => m === minutes))
        errors.add("minutes", "Pick a timeout length from the list.");
    return (0, validation_1.finish)(errors, { action, reason, minutes: action === "timeout" ? minutes : 0 });
}
function parseModuleSwitches(body) {
    return Object.fromEntries(guildConfigNormalize_1.MODULE_SWITCH_KEYS.map(k => [k, (0, validation_1.checkbox)(body, `module_${k}`)]));
}
/** A search box value: trimmed, at most 64 characters, no control characters. */
function searchQuery(query) {
    const raw = typeof query.q === "string" ? query.q : "";
    return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 64);
}
/** Trust Score settings form. The low-trust role follows the same hierarchy rule as every role picker. */
function parseTrustSettings(body, ctx, saved) {
    const errors = new validation_1.Errors();
    const presetRaw = (0, validation_1.field)(body, "preset");
    if (presetRaw && !trustEngine_1.TRUST_PRESETS.includes(presetRaw))
        errors.add("preset", "Pick strict, balanced or lenient.");
    const lowTrustRoleId = (0, validation_1.role)(body, "lowTrustRoleId", ctx, errors, false, "low-trust role", { saved: saved.lowTrustRoleId });
    return (0, validation_1.finish)(errors, (0, trustEngine_1.normalizeTrustConfig)({
        enabled: (0, validation_1.checkbox)(body, "enabled"),
        preset: presetRaw || "balanced",
        lowThreshold: (0, validation_1.integer)(body, "lowThreshold", 5, 90, "The threshold", errors, { blank: 30 }),
        linkFilterLowTrustOnly: (0, validation_1.checkbox)(body, "linkFilterLowTrustOnly"),
        incidentGate: (0, validation_1.checkbox)(body, "incidentGate"),
        lowTrustRoleId,
    }));
}
