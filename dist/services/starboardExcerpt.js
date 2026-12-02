"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isGoneError = isGoneError;
exports.discordExcerptFetcher = discordExcerptFetcher;
const channels_1 = require("../utils/channels");
const starboard_1 = require("./starboard");
/** Discord errors that mean the message or its channel no longer exists. */
const GONE_CODES = new Set([10003, 10008]);
function isGoneError(err) {
    return typeof err === "object" && err !== null && GONE_CODES.has(err.code);
}
/**
 * Returns a fetcher for fillMissingExcerpts. A deleted message or channel is
 * "gone" so it is recorded and not fetched again; a channel hidden from Aegis
 * or a failed request is "unknown" and is tried again on a later load.
 */
function discordExcerptFetcher(guild) {
    return async (channelId, messageId) => {
        const channel = guild.channels.cache.get(channelId);
        if (!channel)
            return { kind: "gone" };
        if ((0, channels_1.isObfuscatedChannel)(channel))
            return { kind: "unknown" };
        if (!channel.isTextBased())
            return { kind: "gone" };
        try {
            const message = await channel.messages.fetch(messageId);
            return { kind: "text", text: (0, starboard_1.messageExcerpt)(message) };
        }
        catch (err) {
            return isGoneError(err) ? { kind: "gone" } : { kind: "unknown" };
        }
    };
}
