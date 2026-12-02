"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HIDDEN_CHANNEL_HINT = exports.OBFUSCATED_CHANNEL_NAME = exports.CHANNEL_OBFUSCATED_FLAG = void 0;
exports.hiddenChannelMessage = hiddenChannelMessage;
exports.isObfuscatedChannel = isObfuscatedChannel;
exports.visibleChannels = visibleChannels;
exports.channelDisplayName = channelDisplayName;
exports.isSendableChannel = isSendableChannel;
exports.isGuildPostChannel = isGuildPostChannel;
const discord_js_1 = require("discord.js");
/**
 * Discord's CHANNEL_OBFUSCATED channel flag (1 << 17). Set on channels that
 * arrive over the Gateway while the bot lacks View Channel on them. Equal to
 * `ChannelFlags.ChannelObfuscated` in discord-api-types; kept as a raw bit so
 * it works whichever discord.js version is installed.
 * https://docs.discord.com/developers/resources/channel#channel-object-obfuscated-channels
 */
exports.CHANNEL_OBFUSCATED_FLAG = 1 << 17;
/**
 * The placeholder name Discord gives an obfuscated channel. Informational only:
 * a server can create a real channel with this name, so detection uses the
 * CHANNEL_OBFUSCATED flag alone, as Discord's docs instruct.
 */
exports.OBFUSCATED_CHANNEL_NAME = "___hidden___";
/** Shown wherever a saved or picked channel turns out to be hidden from Aegis. */
exports.HIDDEN_CHANNEL_HINT = "Aegis can't see this channel. Give Aegis the View Channel permission there.";
/** The same hint for one channel, with a mention so Discord shows its real name to the reader. */
function hiddenChannelMessage(channelId) {
    return channelId
        ? `Aegis can't see <#${channelId}>. Give Aegis the View Channel permission there.`
        : exports.HIDDEN_CHANNEL_HINT;
}
function flagBits(flags) {
    if (typeof flags === "number" || typeof flags === "bigint")
        return flags;
    if (typeof flags === "object" && flags !== null && "bitfield" in flags) {
        const b = flags.bitfield;
        if (typeof b === "number" || typeof b === "bigint")
            return b;
    }
    return null;
}
/**
 * True for a channel whose metadata Discord has obfuscated because Aegis lacks
 * View Channel on it, read from the CHANNEL_OBFUSCATED flag only. The
 * `___hidden___` name is not a signal: a real channel can carry it. An
 * obfuscated channel's name, topic and permission overwrites are not real.
 * Never list it, count it, or edit it.
 * Accepts discord.js channels and raw API channel objects; anything else is false.
 */
function isObfuscatedChannel(channel) {
    if (typeof channel !== "object" || channel === null)
        return false;
    const bits = flagBits(channel.flags);
    if (bits === null)
        return false;
    return typeof bits === "bigint"
        ? (bits & BigInt(exports.CHANNEL_OBFUSCATED_FLAG)) !== 0n
        : (bits & exports.CHANNEL_OBFUSCATED_FLAG) !== 0;
}
/** The channels Aegis can actually see, in the order given. */
function visibleChannels(channels) {
    const out = [];
    for (const c of channels)
        if (!isObfuscatedChannel(c))
            out.push(c);
    return out;
}
/** A channel's display name, or a neutral label when Discord has hidden it. */
function channelDisplayName(channel, fallback = "unknown") {
    if (isObfuscatedChannel(channel))
        return "hidden channel";
    const name = typeof channel === "object" && channel !== null ? channel.name : null;
    return typeof name === "string" && name ? name : fallback;
}
/**
 * Type guard for any channel-like value that exposes a callable `send()`.
 *
 * Works for cached channels and for the resolved channel objects slash-command
 * options return, so callers can drop `(channel as any).send` casts. A channel
 * Discord has obfuscated (Aegis lacks View Channel) is never sendable.
 */
function isSendableChannel(channel) {
    return (typeof channel === "object" &&
        channel !== null &&
        "send" in channel &&
        typeof channel.send === "function" &&
        !isObfuscatedChannel(channel));
}
/** Guild channel types a scheduled post or a log entry can go to. */
const GUILD_POST_TYPES = new Set([
    discord_js_1.ChannelType.GuildText,
    discord_js_1.ChannelType.GuildAnnouncement,
    discord_js_1.ChannelType.PublicThread,
    discord_js_1.ChannelType.PrivateThread,
    discord_js_1.ChannelType.AnnouncementThread,
]);
/**
 * True for a guild text, announcement (news) or thread channel with `send()`.
 * `instanceof TextChannel` used to reject announcement channels and threads,
 * so scheduled posts there were deleted and log entries silently skipped.
 */
function isGuildPostChannel(channel) {
    if (typeof channel !== "object" || channel === null)
        return false;
    const c = channel;
    return typeof c.type === "number" && GUILD_POST_TYPES.has(c.type) && typeof c.send === "function";
}
