"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_CHANNEL_NAME = exports.SUPPORT_GUILD_ID = void 0;
exports.announceConfig = announceConfig;
exports.pickNamedChannel = pickNamedChannel;
/**
 * Where release posts go. RELEASE_ANNOUNCE_CHANNEL_ID picks the channel ("off"
 * turns posting off). Unset, Aegis looks for a channel named "changelog" in
 * the Aegis support server, which only the official bot is in.
 */
const SNOWFLAKE = /^\d{17,20}$/;
/** "Aegis Support & Community". */
exports.SUPPORT_GUILD_ID = "1572786815339991121";
/** Channel name looked up in the support server when no channel is configured. */
exports.DEFAULT_CHANNEL_NAME = "changelog";
/** Read the two environment variables. Invalid values are rejected at startup by the env check. */
function announceConfig(env = process.env) {
    const raw = (env.RELEASE_ANNOUNCE_CHANNEL_ID ?? "").trim();
    const role = (env.RELEASE_ANNOUNCE_ROLE_ID ?? "").trim();
    const pingRoleId = SNOWFLAKE.test(role) ? role : null;
    if (raw.toLowerCase() === "off")
        return { target: { kind: "off" }, pingRoleId };
    if (SNOWFLAKE.test(raw))
        return { target: { kind: "channel", channelId: raw }, pingRoleId };
    return { target: { kind: "lookup", guildId: exports.SUPPORT_GUILD_ID, name: exports.DEFAULT_CHANNEL_NAME }, pingRoleId };
}
/** The channel to use from a server's channels: an exact name match, text or announcement only. */
function pickNamedChannel(channels, name) {
    for (const c of channels)
        if (c.postable && c.name === name)
            return c;
    return null;
}
