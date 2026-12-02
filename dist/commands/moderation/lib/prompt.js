"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.replyEphemeralPrompt = replyEphemeralPrompt;
exports.wouldShortenTimeout = wouldShortenTimeout;
exports.stripTempBanMarker = stripTempBanMarker;
/**
 * Shared bits for the moderation confirmation prompts (/ban, /kick,
 * /timeout, /softban, /lock server). Replaces `fetchReply: true`, which
 * discord.js 14 deprecates, with `withResponse`.
 */
const discord_js_1 = require("discord.js");
/** Reply ephemerally and return the reply message so a collector can listen on it. */
async function replyEphemeralPrompt(interaction, payload) {
    const response = await interaction.reply({ ...payload, flags: discord_js_1.MessageFlags.Ephemeral, withResponse: true });
    const message = response.resource?.message;
    if (!message)
        throw new Error("Discord returned no message for the confirmation prompt");
    return message;
}
/**
 * Whether a quick "timeout for N minutes" would cut short a longer timeout
 * the member already has. Pure.
 */
function wouldShortenTimeout(currentUntil, addMs, nowMs = Date.now()) {
    if (!currentUntil)
        return false;
    return currentUntil.getTime() > nowMs + addMs;
}
/** A temporary ban's reason starts with "[temp:ref] 7 days: …"; show moderators the reason without the marker. */
function stripTempBanMarker(reason) {
    return String(reason ?? "").replace(/^\[temp:[0-9a-f]+\]\s*/i, "");
}
