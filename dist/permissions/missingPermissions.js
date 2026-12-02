"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHANNEL_SCOPED = void 0;
exports.permissionGaps = permissionGaps;
exports.missingPermissionSteps = missingPermissionSteps;
/**
 * Tells an admin exactly what to grant when Aegis lacks a permission: which
 * permission, and whether it is missing on Aegis's role (server-wide) or only
 * in this channel, where an override takes it away. Used by the command
 * executor before a command runs, by /diagnostics and by the dashboard.
 *
 * Channel overrides only matter for permissions that act inside a channel
 * (posting, embedding, reading history, deleting messages, threads). Banning,
 * kicking, timeouts, nicknames and roles are checked against the role alone,
 * so an unrelated "Manage Permissions" override in one channel never blocks
 * /temprole.
 */
const discord_js_1 = require("discord.js");
const embedStyle_1 = require("../utils/embedStyle");
/** Permissions a channel override can take away for what Aegis does in that channel. */
exports.CHANNEL_SCOPED = new Set([
    "ViewChannel", "SendMessages", "EmbedLinks", "AttachFiles", "ReadMessageHistory", "ManageMessages",
    "SendMessagesInThreads", "CreatePrivateThreads", "ManageThreads", "AddReactions",
]);
function flagNames(required) {
    const out = [];
    for (const p of required) {
        try {
            for (const f of new discord_js_1.PermissionsBitField(p).toArray())
                if (!out.includes(f))
                    out.push(f);
        }
        catch {
            /* ignore unresolvable permissions */
        }
    }
    return out;
}
/**
 * What is missing, and where. `role` is Aegis's server-wide permissions,
 * `channel` its permissions in the channel the command runs in (Discord sends
 * them with every interaction). Either may be unknown (null).
 */
function permissionGaps(required, role, channel) {
    const gaps = [];
    for (const flag of flagNames(required)) {
        const bit = discord_js_1.PermissionFlagsBits[flag];
        // Administrator on the role covers everything, overrides included.
        if (role?.has(discord_js_1.PermissionFlagsBits.Administrator))
            continue;
        const onRole = role ? role.has(bit) : channel ? channel.has(bit) : false;
        if (channel && exports.CHANNEL_SCOPED.has(flag)) {
            // In-channel work follows the channel's permissions: an override can grant
            // what the role lacks (common in locked-down servers) or take it away.
            if (!channel.has(bit))
                gaps.push({ flag, name: (0, embedStyle_1.permissionName)(flag), scope: onRole ? "channel" : "role" });
        }
        else if (!onRole) {
            gaps.push({ flag, name: (0, embedStyle_1.permissionName)(flag), scope: "role" });
        }
    }
    return gaps;
}
/**
 * Plain steps for the gaps, one bullet per place to change:
 *   Aegis needs these permissions to do that:
 *   • Give the **Aegis** role **Manage Roles** in Server Settings → Roles.
 *   • In <#1>, open Edit Channel → Permissions and allow **Embed Links** for Aegis (an override there denies it).
 * Empty string when nothing is missing.
 */
function missingPermissionSteps(gaps, ctx = {}) {
    if (!gaps.length)
        return "";
    const role = (ctx.roleName ?? "").trim() || "Aegis";
    const list = (names) => names.map(n => `**${n}**`).join(", ");
    const roleGaps = gaps.filter(g => g.scope === "role").map(g => g.name);
    const channelGaps = gaps.filter(g => g.scope === "channel").map(g => g.name);
    const lines = ["Aegis needs these permissions to do that:"];
    if (roleGaps.length)
        lines.push(`• Give the **${role}** role ${list(roleGaps)} in Server Settings → Roles.`);
    if (channelGaps.length) {
        const where = ctx.channel ? `In ${ctx.channel}` : "In this channel";
        lines.push(`• ${where}, open Edit Channel → Permissions and allow ${list(channelGaps)} for Aegis (an override there denies ${channelGaps.length === 1 ? "it" : "them"}).`);
    }
    if (roleGaps.length && ctx.inviteUrl)
        lines.push(`• Or open the invite again and approve it: ${ctx.inviteUrl}`);
    lines.push("Then run `/diagnostics` to check.");
    return lines.join("\n");
}
