"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.invitePermissionReport = invitePermissionReport;
const discord_js_1 = require("discord.js");
const configuration_1 = require("../../services/configuration");
const automod_1 = require("../../services/automod");
const channels_1 = require("../../utils/channels");
const catalogPermissions_1 = require("../../web/catalogPermissions");
const botPermissionGuide_1 = require("../../permissions/botPermissionGuide");
const embedStyle_1 = require("../../utils/embedStyle");
const links_1 = require("../../config/links");
const loader_1 = require("../loader");
const starboard_1 = require("../../services/starboard");
const mediaSafety_1 = require("../../services/mediaSafety");
const ticketSettings_1 = require("../../services/ticketSettings");
const verificationService_1 = require("../../services/verificationService");
const channelAccess_1 = require("../../services/channelAccess");
const setupKit_1 = require("./kit/setupKit");
const discord_js_2 = require("discord.js");
/**
 * One line per permission the invite asks for (✅/❌ with what it is for),
 * and the flag names Aegis lacks. Exported for tests.
 */
function invitePermissionReport(have) {
    const flags = new discord_js_1.PermissionsBitField((0, catalogPermissions_1.botPermissionBitfield)()).toArray();
    const missing = flags.filter(f => !have.has(f));
    const render = (withWhy) => flags
        .map(f => have.has(f) ? `✅ ${(0, embedStyle_1.permissionName)(f)}` : `❌ ${(0, embedStyle_1.permissionName)(f)}${withWhy ? ` — ${botPermissionGuide_1.BOT_PERMISSION_WHY[f] ?? "needed by some commands"}` : ""}`)
        .join("\n");
    const detailed = render(true);
    // An embed field holds 1024 characters; drop the reasons before cutting a line.
    return { lines: detailed.length <= 1024 ? detailed : render(false), missing };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("diagnostics")
        .setDescription("Check Aegis's permissions and every module's channels, with fixes for anything wrong.")
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageGuild),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageGuild],
    execute: async (interaction) => {
        const guild = interaction.guild;
        const botMember = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
        if (!botMember) {
            await interaction.reply({ content: "❌ Aegis couldn't read its own member in this server. Try again in a moment; if it keeps failing, re-invite Aegis.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const [guildConfig, automodConfig, starboard, tickets, verification] = await Promise.all([
            (0, configuration_1.getGuildConfig)(guild.id), (0, automod_1.getAutomodConfig)(guild.id),
            (0, starboard_1.getStarboardConfig)(guild.id).catch(() => null), (0, ticketSettings_1.getTicketSettings)(guild.id).catch(() => null), (0, verificationService_1.getVerificationConfig)(guild.id).catch(() => null),
        ]);
        const channels = (0, channelAccess_1.configuredChannels)({ guild: guildConfig, starboard, ticketLogChannelId: tickets?.logChannelId ?? null, verification });
        const [channelProblems, modmailStatus] = await Promise.all([
            (0, channelAccess_1.checkConfiguredChannels)(guild, botMember, channels),
            (0, channelAccess_1.checkModmailChannel)(guild, botMember, guildConfig.modmail),
        ]);
        // Permissions: exactly the set the invite asks for, so a fresh
        // invite with the default permissions reports nothing missing.
        const { lines: permissionsCheck, missing: missingFlags } = invitePermissionReport(botMember.permissions);
        const missingPermissions = missingFlags.length > 0;
        let loggingStatus = "❌ Not configured";
        if (guildConfig.loggingEnabled && guildConfig.loggingChannelId) {
            const channel = guild.channels.cache.get(guildConfig.loggingChannelId)
                ?? await guild.channels.fetch(guildConfig.loggingChannelId).catch(() => null);
            if ((0, channels_1.isObfuscatedChannel)(channel)) {
                loggingStatus = `⚠️ Configured but ${(0, channels_1.hiddenChannelMessage)(guildConfig.loggingChannelId)}`;
            }
            else if (channel && "permissionsFor" in channel) {
                const canSend = channel.permissionsFor(botMember)?.has([discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks]);
                loggingStatus = canSend ? `✅ Configured (<#${channel.id}>)` : `⚠️ Configured (<#${channel.id}>) but missing Send Messages or Embed Links`;
            }
            else {
                loggingStatus = `⚠️ Configured but channel was deleted`;
            }
        }
        let welcomeStatus = "❌ Not configured";
        if (guildConfig.welcomeEnabled && guildConfig.welcomeChannelId) {
            const channel = guild.channels.cache.get(guildConfig.welcomeChannelId)
                ?? await guild.channels.fetch(guildConfig.welcomeChannelId).catch(() => null);
            if ((0, channels_1.isObfuscatedChannel)(channel)) {
                welcomeStatus = `⚠️ Configured but ${(0, channels_1.hiddenChannelMessage)(guildConfig.welcomeChannelId)}`;
            }
            else if (channel && "permissionsFor" in channel) {
                const canSend = channel.permissionsFor(botMember)?.has([discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages]);
                welcomeStatus = canSend ? `✅ Configured (<#${channel.id}>)` : `⚠️ Configured (<#${channel.id}>) but missing Send Messages permission`;
            }
            else {
                welcomeStatus = `⚠️ Configured but channel was deleted`;
            }
        }
        let welcomeRoleStatus = "ℹ️ Not configured";
        if (guildConfig.welcomeRoleId) {
            const role = guild.roles.cache.get(guildConfig.welcomeRoleId)
                ?? await guild.roles.fetch(guildConfig.welcomeRoleId).catch(() => null);
            welcomeRoleStatus = !role
                ? "⚠️ Configured role was deleted"
                : !role.editable
                    ? `⚠️ <@&${role.id}> is above my role`
                    : `✅ Configured (<@&${role.id}>)`;
        }
        const automodRules = (0, automod_1.enabledAutomodRules)(automodConfig);
        const automodStatus = automodRules.length
            ? `✅ Active (Rules enabled: ${automodRules.map(k => automod_1.AUTOMOD_RULE_SHORT_LABELS[k]).join(", ")})`
            : "❌ All rules disabled";
        const ping = Math.round(interaction.client.ws.ping);
        const commandsSynced = loader_1.commands.size;
        const embedColor = missingPermissions ? embedStyle_1.COLORS.danger : (channelProblems.length || !guildConfig.loggingEnabled ? embedStyle_1.COLORS.warn : embedStyle_1.COLORS.ok);
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(embedColor)
            .setTitle("🛠️ Server Diagnostics & Setup")
            .setDescription("Here is the current status of the bot's configuration in this server.")
            .setFooter((0, embedStyle_1.footer)("Run /diagnostics again after a change"))
            .setTimestamp()
            .addFields({ name: "Bot Permissions", value: permissionsCheck, inline: false }, { name: "📡 Gateway Ping", value: `\`${ping}ms\``, inline: true }, { name: "📚 Commands Loaded", value: `**${commandsSynced}** slash commands`, inline: true }, { name: "Logging Channel", value: loggingStatus, inline: true }, { name: "Welcome Channel", value: welcomeStatus, inline: true }, { name: "Welcome Role", value: welcomeRoleStatus, inline: true }, { name: "Automod", value: automodStatus, inline: false }, {
            name: "Channel access",
            value: channels.length === 0
                ? "ℹ️ No module is set to post in a channel yet."
                : channelProblems.length ? (0, channelAccess_1.fitField)(channelProblems) : `✅ Aegis can view, post and embed in all ${channels.length} configured channel${channels.length === 1 ? "" : "s"}.`,
            inline: false,
        }, ...(modmailStatus ? [{ name: "ModMail staff channel", value: modmailStatus, inline: false }] : []), { name: "Flagged media", value: (0, mediaSafety_1.mediaSafetySummary)(guildConfig.mediaSafety), inline: false });
        const recommendations = [];
        if (missingPermissions) {
            recommendations.push(`• Give Aegis's role ${missingFlags.map(f => `**${(0, embedStyle_1.permissionName)(f)}**`).join(", ")} (Server Settings → Roles → Aegis), or open the invite again for this server: ${(0, links_1.guildInviteLink)(guild.id)}`);
        }
        if (guildConfig.loggingEnabled && !guildConfig.loggingChannelId) {
            recommendations.push("• Logging is on but has no channel. Pick one with `/logging channel`.");
        }
        else if (!guildConfig.loggingEnabled || !guildConfig.loggingChannelId) {
            recommendations.push("• Set up a logging channel using `/logging channel`.");
        }
        if (channelProblems.length) {
            recommendations.push("• Fix the channels under **Channel access**. From 16 November 2026 Discord hides channels from bots without **View Channel**, so Aegis stops seeing them entirely.");
        }
        if (modmailStatus?.startsWith("⚠️")) {
            recommendations.push("• Give Aegis the permissions listed under **ModMail staff channel**, or members' DMs can't reach staff.");
        }
        if (!automodRules.length) {
            recommendations.push("• Enable some automod features using `/automod <rule> toggle`.");
        }
        if (recommendations.length > 0) {
            embed.addFields({ name: "Recommendations", value: recommendations.join("\n"), inline: false });
        }
        else {
            embed.addFields({ name: "Recommendations", value: "✅ Everything looks good!", inline: false });
        }
        const links = new discord_js_2.ActionRowBuilder().addComponents((0, setupKit_1.dashboardButton)(guild.id, ""), ...(missingPermissions ? [new discord_js_2.ButtonBuilder().setStyle(discord_js_2.ButtonStyle.Link).setLabel("Approve missing permissions").setURL((0, links_1.guildInviteLink)(guild.id))] : []));
        await interaction.editReply({ embeds: [embed], components: [links] });
    },
};
