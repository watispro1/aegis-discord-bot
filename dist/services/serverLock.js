"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serverLockTarget = serverLockTarget;
exports.lockServerChannels = lockServerChannels;
exports.serverLockWarning = serverLockWarning;
/**
 * /lock server: which channels an emergency lockdown touches, and locking them.
 * Only the @everyone Send Messages overwrite changes, so Aegis needs Manage
 * Roles (plus View Channel and Send Messages) in each channel, never Manage
 * Channels. Channels where it lacks those are skipped and counted, not failed.
 */
const discord_js_1 = require("discord.js");
const channels_1 = require("../utils/channels");
const lockPermissions_1 = require("../permissions/lockPermissions");
/**
 * Whether /lock server should lock this channel: visible to Aegis, a text-capable
 * non-thread channel, public (@everyone can view it) and not already locked.
 */
function serverLockTarget(ch, guild) {
    if ((0, channels_1.isObfuscatedChannel)(ch) || !ch.isTextBased() || ch.isThread() || !("permissionOverwrites" in ch))
        return false;
    const everyone = guild.roles.everyone;
    const view = ch.permissionsFor(everyone)?.has(discord_js_1.PermissionFlagsBits.ViewChannel) ?? false;
    if (!view)
        return false;
    return !ch.permissionOverwrites.cache.get(everyone.id)?.deny.has(discord_js_1.PermissionFlagsBits.SendMessages);
}
async function lockServerChannels(guild, channels) {
    const result = { locked: 0, skipped: 0, failed: 0 };
    const me = guild.members.me;
    for (const ch of channels) {
        if (!ch || !serverLockTarget(ch, guild))
            continue;
        const channel = ch;
        if ((0, lockPermissions_1.lockMissing)(me ? channel.permissionsFor(me) : null, me?.permissions).length) {
            result.skipped++;
            continue;
        }
        const ok = await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: false }).then(() => true, () => false);
        if (ok)
            result.locked++;
        else
            result.failed++;
    }
    return result;
}
/** The warning line under the lockdown result, or "" when every channel locked. */
function serverLockWarning(r) {
    const parts = [];
    if (r.skipped)
        parts.push(`${r.skipped} channel(s) skipped: Aegis needs **Manage Roles** (Manage Permissions) and **Send Messages** there`);
    if (r.failed)
        parts.push(`${r.failed} channel(s) could not be locked (Discord refused; check Aegis's permissions there)`);
    return parts.length ? `\n⚠️ ${parts.join(". ")}.` : "";
}
