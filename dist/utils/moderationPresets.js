"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MOD_REASON_PRESETS = void 0;
exports.buildReasonSuggestions = buildReasonSuggestions;
exports.handleReasonAutocomplete = handleReasonAutocomplete;
exports.combineReason = combineReason;
exports.buildDurationSuggestions = buildDurationSuggestions;
const duration_1 = require("./duration");
/**
 * Reason presets offered by autocomplete on /warn, /timeout and /ban.
 * The moderator can always ignore them and type a free-text reason.
 */
exports.MOD_REASON_PRESETS = [
    { name: "Spam — flooding, repeat messages or unsolicited DMs", value: "Spam" },
    { name: "NSFW — inappropriate media or discussion", value: "NSFW" },
    { name: "Harassment — insults, toxicity or targeting members", value: "Harassment" },
    { name: "Advertising — server invites or self-promotion", value: "Advertising" },
    { name: "Raiding — coordinated disruption or raid account", value: "Raiding" },
    { name: "Other — see notes", value: "Other" },
];
/** Discord limits: choice name and value are both capped at 100 characters. */
const CHOICE_MAX = 100;
/**
 * Build autocomplete suggestions for a reason option. Presets matching the
 * typed text come first; whatever the moderator typed is always offered as a
 * free-text choice (original casing kept) unless it is exactly a preset.
 */
function buildReasonSuggestions(typed) {
    const raw = typed.trim();
    const query = raw.toLowerCase();
    const presets = exports.MOD_REASON_PRESETS.filter((p) => !query || p.name.toLowerCase().includes(query) || p.value.toLowerCase().includes(query)).map((p) => ({ name: p.name, value: p.value }));
    const results = [];
    if (raw && !exports.MOD_REASON_PRESETS.some((p) => p.value.toLowerCase() === query)) {
        const label = `Custom: ${raw}`;
        results.push({
            name: label.length > CHOICE_MAX ? `${label.slice(0, CHOICE_MAX - 1)}…` : label,
            value: raw.slice(0, CHOICE_MAX),
        });
    }
    results.push(...presets);
    return results.slice(0, 25);
}
/** Autocomplete handler for any command whose focused option is a reason. */
async function handleReasonAutocomplete(interaction) {
    const focused = interaction.options.getFocused(true);
    if (focused.name !== "reason") {
        await interaction.respond([]);
        return;
    }
    await interaction.respond(buildReasonSuggestions(String(focused.value ?? "")));
}
/** Combine an optional legacy preset choice with a free-text/autocompleted reason. */
function combineReason(preset, reason) {
    const p = preset?.trim() || null;
    const r = reason?.trim() || null;
    if (p && r)
        return p === r ? r : `[${p}] ${r}`;
    return p ?? r;
}
/**
 * Autocomplete for a free-text duration option. What the moderator typed is
 * offered first with how it reads ("1d12h → 1 day 12 hours"), or a hint when
 * it can't be read or is out of range; the presets follow. Values stay the raw
 * text so the command parses them the same way as a typed value.
 */
function buildDurationSuggestions(typed, presets, bounds) {
    const raw = typed.trim().slice(0, CHOICE_MAX);
    const out = [];
    if (raw) {
        const seconds = (0, duration_1.parseFriendlyDuration)(raw);
        const label = seconds === null
            ? `"${raw}" isn't a duration — try 30m, 2h, 1d 12h, 3 days`
            : seconds < bounds.minSeconds || seconds > bounds.maxSeconds
                ? `${raw} → ${(0, duration_1.formatDurationLong)(seconds)} (allowed: ${(0, duration_1.formatDurationLong)(bounds.minSeconds)} to ${(0, duration_1.formatDurationLong)(bounds.maxSeconds)})`
                : `${raw} → ${(0, duration_1.formatDurationLong)(seconds)}`;
        out.push({ name: label.length > CHOICE_MAX ? `${label.slice(0, CHOICE_MAX - 1)}…` : label, value: raw });
    }
    const q = raw.toLowerCase();
    for (const p of presets) {
        if (out.length >= 25)
            break;
        if (p.value.toLowerCase() === q)
            continue;
        if (!q || p.name.toLowerCase().includes(q) || p.value.toLowerCase().startsWith(q))
            out.push({ name: p.name, value: p.value });
    }
    return out.slice(0, 25);
}
