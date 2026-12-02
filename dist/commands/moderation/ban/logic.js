"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEMP_BAN_PRESETS = void 0;
exports.parseBanDuration = parseBanDuration;
/** Temp-ban duration presets and parsing for /ban. */
const duration_1 = require("../../../utils/duration");
const timedActions_1 = require("../../../services/timedActions");
exports.TEMP_BAN_PRESETS = [
    { name: "1 day", value: "1d" },
    { name: "3 days", value: "3d" },
    { name: "1 week", value: "7d" },
    { name: "2 weeks", value: "14d" },
    { name: "30 days", value: "30d" },
    { name: "90 days", value: "90d" },
];
/**
 * Read `/ban duration:`. Empty means a permanent ban; otherwise the length in
 * seconds, or an error message for the moderator.
 */
function parseBanDuration(raw) {
    const text = raw?.trim() ?? "";
    if (!text || /^(perm|permanent|forever|never)$/i.test(text))
        return { ok: true, seconds: null };
    const seconds = (0, duration_1.parseFriendlyDuration)(text);
    if (seconds === null)
        return { ok: false, error: "❌ I couldn't read that duration. Try `12h`, `7d`, `2 weeks` or `1d 12h`, or leave it empty for a permanent ban." };
    if (seconds < timedActions_1.TEMP_BAN_MIN_SECONDS || seconds > timedActions_1.TEMP_BAN_MAX_SECONDS) {
        return { ok: false, error: `❌ A temporary ban must last between ${(0, duration_1.formatDurationLong)(timedActions_1.TEMP_BAN_MIN_SECONDS)} and ${(0, duration_1.formatDurationLong)(timedActions_1.TEMP_BAN_MAX_SECONDS)}.` };
    }
    return { ok: true, seconds };
}
