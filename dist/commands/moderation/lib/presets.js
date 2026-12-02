"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLEARWARNINGS_REASON_PRESETS = exports.UNTIMEOUT_REASON_PRESETS = exports.UNBAN_REASON_PRESETS = exports.UNLOCK_REASON_PRESETS = exports.LOCK_REASON_PRESETS = exports.PURGE_REASON_PRESETS = void 0;
exports.presetSuggestions = presetSuggestions;
exports.generalReasonSuggestions = generalReasonSuggestions;
/**
 * Reason presets for moderation commands that had no suggestions yet
 * (/purge, /lock, /unban, /removetimeout, /clearwarnings, /case edit). The
 * moderator can always ignore them and type their own reason: whatever they
 * typed is offered first, keeping its casing. Pure; unit-tested.
 */
const autocomplete_1 = require("../../../utils/autocomplete");
const moderationPresets_1 = require("../../../utils/moderationPresets");
exports.PURGE_REASON_PRESETS = [
    { name: "Spam cleanup — floods, repeats, copypasta", value: "Spam cleanup" },
    { name: "Raid cleanup — coordinated join-and-spam", value: "Raid cleanup" },
    { name: "Rule-breaking content — NSFW, slurs, gore", value: "Removing rule-breaking content" },
    { name: "Scam or phishing links", value: "Scam / phishing links" },
    { name: "Off-topic clutter", value: "Off-topic cleanup" },
    { name: "Bot or command output cleanup", value: "Bot output cleanup" },
];
exports.LOCK_REASON_PRESETS = [
    { name: "Raid in progress", value: "Raid in progress" },
    { name: "Spam wave", value: "Spam wave" },
    { name: "Heated discussion — cooling off", value: "Heated discussion, cooling off" },
    { name: "Staff announcement or event", value: "Staff announcement or event" },
    { name: "Maintenance", value: "Maintenance" },
];
exports.UNLOCK_REASON_PRESETS = [
    { name: "Situation resolved", value: "Situation resolved" },
    { name: "Raid over", value: "Raid over" },
    { name: "Maintenance finished", value: "Maintenance finished" },
];
exports.UNBAN_REASON_PRESETS = [
    { name: "Appeal accepted", value: "Appeal accepted" },
    { name: "Ban issued by mistake", value: "Ban issued by mistake" },
    { name: "Ban period served", value: "Ban period served" },
    { name: "Account recovered (was compromised)", value: "Account recovered (was compromised)" },
];
exports.UNTIMEOUT_REASON_PRESETS = [
    { name: "Served enough time", value: "Served enough time" },
    { name: "Timeout issued by mistake", value: "Timeout issued by mistake" },
    { name: "Appeal accepted", value: "Appeal accepted" },
    { name: "Apologised / behaviour improved", value: "Apologised, behaviour improved" },
];
exports.CLEARWARNINGS_REASON_PRESETS = [
    { name: "Fresh start — good behaviour since", value: "Fresh start, good behaviour since" },
    { name: "Warnings issued by mistake", value: "Warnings issued by mistake" },
    { name: "Appeal accepted", value: "Appeal accepted" },
];
/**
 * Suggestions for a free-text reason: the typed text first (unless it is
 * exactly a preset), then the presets that match it. Values stay within
 * Discord's 100-character choice limit.
 */
function presetSuggestions(typed, presets) {
    const raw = String(typed ?? "").trim();
    const q = raw.toLowerCase();
    const out = [];
    if (raw && !presets.some(p => p.value.toLowerCase() === q)) {
        out.push({ name: (0, autocomplete_1.clipChoice)(`Custom: ${raw}`), value: raw.slice(0, autocomplete_1.MAX_CHOICE_LENGTH) });
    }
    for (const p of presets) {
        if (!q || p.name.toLowerCase().includes(q) || p.value.toLowerCase().includes(q))
            out.push({ name: (0, autocomplete_1.clipChoice)(p.name), value: p.value });
    }
    return out.slice(0, autocomplete_1.MAX_AUTOCOMPLETE_CHOICES);
}
/** The house reason presets (Spam, NSFW…) — for /case edit, where any action's reason can be rewritten. */
function generalReasonSuggestions(typed) {
    return (0, moderationPresets_1.buildReasonSuggestions)(typed);
}
