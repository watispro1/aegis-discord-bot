"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LOCK_CHANNEL_PERMISSIONS = exports.LOCK_BOT_PERMISSION = void 0;
exports.lockMissing = lockMissing;
exports.lockPermissionMessage = lockPermissionMessage;
exports.lockFailureMessage = lockFailureMessage;
/**
 * What Aegis needs to lock or unlock a channel.
 *
 * A lock only changes the @everyone permission overwrite on the channel
 * (Send Messages deny, or back to inherit). Discord's Edit Channel Permissions
 * endpoint requires **Manage Roles** (shown as "Manage Permissions" in a
 * channel's own settings); it does not require Manage Channels, which is only
 * needed to edit the channel itself (name, topic, slowmode).
 *
 * Discord also only lets a bot allow or deny a permission it holds itself in
 * the server or the channel's category (or with Administrator), so Aegis needs
 * Send Messages to deny or restore @everyone's Send Messages, and View Channel
 * to reach the channel at all.
 */
const discord_js_1 = require("discord.js");
const embedStyle_1 = require("../utils/embedStyle");
/** Server-wide permission /lock declares (checked before the command runs). */
exports.LOCK_BOT_PERMISSION = discord_js_1.PermissionFlagsBits.ManageRoles;
/** Every permission a lock needs in the channel it changes. */
exports.LOCK_CHANNEL_PERMISSIONS = [
    discord_js_1.PermissionFlagsBits.ViewChannel,
    discord_js_1.PermissionFlagsBits.ManageRoles,
    discord_js_1.PermissionFlagsBits.SendMessages,
];
/**
 * Names of the permissions Aegis lacks to lock a channel, given its
 * permissions in that channel and (optionally) in the server. Send Messages
 * counts when Aegis holds it in either place, matching Discord's rule.
 */
function lockMissing(channelPerms, guildPerms) {
    if (!channelPerms)
        return exports.LOCK_CHANNEL_PERMISSIONS.map(flagName);
    if (channelPerms.has(discord_js_1.PermissionFlagsBits.Administrator))
        return [];
    const missing = [];
    if (!channelPerms.has(discord_js_1.PermissionFlagsBits.ViewChannel))
        missing.push(flagName(discord_js_1.PermissionFlagsBits.ViewChannel));
    if (!channelPerms.has(discord_js_1.PermissionFlagsBits.ManageRoles))
        missing.push(flagName(discord_js_1.PermissionFlagsBits.ManageRoles));
    if (!channelPerms.has(discord_js_1.PermissionFlagsBits.SendMessages) && !guildPerms?.has(discord_js_1.PermissionFlagsBits.SendMessages)) {
        missing.push(flagName(discord_js_1.PermissionFlagsBits.SendMessages));
    }
    return missing;
}
function flagName(bit) {
    return (0, embedStyle_1.permissionName)(new discord_js_1.PermissionsBitField(bit).toArray()[0] ?? String(bit));
}
/** "Aegis needs Manage Roles (…) in #channel to lock it." */
function lockPermissionMessage(channelId, missing, verb = "lock") {
    const names = missing.map(n => `**${n}**`).join(", ");
    const manageRolesNote = missing.includes("Manage Roles")
        ? " (it is called *Manage Permissions* in a channel's own settings)"
        : "";
    return `❌ Aegis needs ${names}${manageRolesNote} in <#${channelId}> to ${verb} it. ` +
        "Discord only lets Aegis change @everyone's Send Messages there if Aegis can manage permissions and send messages itself. " +
        "Fix it in the channel's settings → Permissions → Aegis, or on Aegis's role in Server Settings → Roles.";
}
/** A user-facing reason for a failed overwrite edit; Missing Permissions and Missing Access get specific advice. */
function lockFailureMessage(channelId, err, verb = "lock") {
    const code = err instanceof discord_js_1.DiscordAPIError ? Number(err.code) : err?.code;
    if (code === 50013) {
        return `❌ Discord refused to ${verb} <#${channelId}> (Missing Permissions). Aegis needs **Manage Roles** and **Send Messages** there, ` +
            "and Aegis's role must hold every permission already set on @everyone's override in that channel. " +
            "Check the channel's settings → Permissions → Aegis.";
    }
    if (code === 50001) {
        return `❌ Aegis can't reach <#${channelId}> (Missing Access). Give Aegis **View Channel** there.`;
    }
    return `❌ Failed to ${verb} <#${channelId}>. Check Aegis's permissions there and try again.`;
}
