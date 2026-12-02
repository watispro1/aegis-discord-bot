"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assignWelcomeRole = assignWelcomeRole;
exports.assignWelcomeRoleAfterScreening = assignWelcomeRoleAfterScreening;
exports.sendGoodbye = sendGoodbye;
const logger_1 = require("../utils/logger");
const configuration_1 = require("./configuration");
const embedSpec_1 = require("./embedSpec");
const channels_1 = require("../utils/channels");
const eventFilters_1 = require("../bot/eventFilters");
const softFail_1 = require("../utils/softFail");
const templateText_1 = require("./templateText");
/**
 * Gives a new member the welcome auto-role. Adding a role during membership
 * screening would skip the server's rules gate, so pending members wait; a
 * role above Aegis is skipped with a warning instead of an API error per join.
 */
async function assignWelcomeRole(member, roleId) {
    const role = member.guild.roles.cache.get(roleId);
    if (role && !role.editable) {
        logger_1.logger.warn(`Auto-role ${roleId} in ${member.guild.id} is above Aegis's highest role (or managed); skipping it.`);
        return;
    }
    if (member.roles.cache.has(roleId))
        return;
    await member.roles.add(roleId, "Welcome auto-role").catch(err => logger_1.logger.warn(`Failed to assign auto-role ${roleId} to ${member.user?.tag ?? member.id} in ${member.guild.id}:`, err));
}
/**
 * GuildMemberUpdate side of the welcome role: gives it once the member passes
 * membership screening, including when the old member was not cached.
 */
async function assignWelcomeRoleAfterScreening(oldMember, newMember) {
    if (newMember.pending || !(oldMember.pending || oldMember.partial))
        return;
    const roleId = (await (0, configuration_1.getGuildConfig)(newMember.guild.id).catch(() => null))?.welcomeRoleId;
    if (!roleId)
        return;
    const passed = (0, eventFilters_1.shouldAssignWelcomeRole)(oldMember, {
        pending: newMember.pending,
        joinedTimestamp: newMember.joinedTimestamp,
        hasRole: newMember.roles.cache.has(roleId),
        timeoutUntil: newMember.communicationDisabledUntilTimestamp,
    });
    if (passed)
        await assignWelcomeRole(newMember, roleId);
}
/** Posts the goodbye message for a member who left, if the server turned it on. */
async function sendGoodbye(member) {
    const config = await (0, configuration_1.getGuildConfig)(member.guild.id);
    if (!config.goodbyeEnabled || !config.goodbyeChannelId)
        return;
    const channel = member.guild.channels.cache.get(config.goodbyeChannelId)
        ?? await member.guild.channels.fetch(config.goodbyeChannelId).catch(() => null);
    if (!channel || (0, channels_1.isObfuscatedChannel)(channel)) {
        if (channel)
            logger_1.logger.warn(`Goodbye channel ${config.goodbyeChannelId} in ${member.guild.id} is hidden from Aegis (no View Channel); skipping the goodbye message.`);
        return;
    }
    if (!channel.isTextBased() || !("send" in channel))
        return;
    const name = member.user?.username ?? "A member";
    const values = {
        user: name, username: name, server: member.guild.name, memberCount: member.guild.memberCount,
        timeInServer: (0, templateText_1.describeStay)(member.joinedTimestamp),
    };
    const content = (0, embedSpec_1.renderTemplate)(config.goodbyeMessage ?? "", values).slice(0, 2000);
    const embeds = config.goodbyeEmbed ? [(0, embedSpec_1.buildEmbedFromSpec)(config.goodbyeEmbed, values)] : [];
    if (!content && embeds.length === 0)
        return;
    await channel.send({ content: content || undefined, embeds, allowedMentions: { parse: [] } }).catch((0, softFail_1.softFail)(`Goodbye message in guild ${member.guild.id}`));
}
