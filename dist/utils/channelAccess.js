"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.postRefusal = postRefusal;
exports.memberPermsIn = memberPermsIn;
/**
 * Whether the member running a command may post into a channel they picked:
 * Aegis posts on their behalf, so it must not reach channels they can't see or
 * post in, or ping @everyone/@here for someone without Mention Everyone.
 */
const discord_js_1 = require("discord.js");
function postRefusal(perms, channelId, o = {}) {
    if (!perms)
        return "Your permissions in that channel could not be checked. Try again.";
    if (!perms.has(discord_js_1.PermissionFlagsBits.ViewChannel) || !perms.has(discord_js_1.PermissionFlagsBits.SendMessages)) {
        return `You can't post in <#${channelId}> yourself, so Aegis won't post there for you.`;
    }
    if (o.pingEveryone && !perms.has(discord_js_1.PermissionFlagsBits.MentionEveryone)) {
        return `Pinging @everyone or @here needs **Mention Everyone** in <#${channelId}>.`;
    }
    return null;
}
/** The invoking member's permissions in a channel (fetching the member when not cached). */
async function memberPermsIn(interaction, channelId) {
    if (interaction.inCachedGuild())
        return interaction.member.permissionsIn(channelId);
    const member = await interaction.guild?.members.fetch(interaction.user.id).catch(() => null);
    return member ? member.permissionsIn(channelId) : null;
}
