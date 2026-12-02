"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.SLOWMODE_CHANNEL_TYPES = void 0;
exports.formatSlowmode = formatSlowmode;
const collectorGuard_1 = require("../../utils/collectorGuard");
const quickUndo_1 = require("../../utils/quickUndo");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const duration_1 = require("../../utils/duration");
const safeText_1 = require("../../utils/safeText");
const logging_1 = require("../../services/logging");
const channels_1 = require("../../utils/channels");
const duration_2 = require("../../utils/duration");
const moderationPresets_1 = require("../../utils/moderationPresets");
const slowmodeRevert_1 = require("../../services/slowmodeRevert");
const FOR_DESCRIPTION = "Change it back to the current rate after e.g. 30m, 2h, 1d (up to 7 days)";
// Slowmode presets
const PRESET_CHOICES = [
    { name: "Off (disabled)", value: 0 },
    { name: "5 seconds", value: 5 },
    { name: "10 seconds", value: 10 },
    { name: "15 seconds", value: 15 },
    { name: "30 seconds", value: 30 },
    { name: "1 minute", value: 60 },
    { name: "2 minutes", value: 120 },
    { name: "5 minutes", value: 300 },
    { name: "10 minutes", value: 600 },
    { name: "15 minutes", value: 900 },
    { name: "30 minutes", value: 1800 },
    { name: "1 hour", value: 3600 },
    { name: "6 hours (max)", value: 21600 },
];
/** "**1 minute 30 seconds**"; custom values no longer print as "1.5 minutes". */
function formatSlowmode(seconds) {
    return seconds === 0 ? "**Disabled**" : `**${(0, duration_1.formatDurationLong)(seconds)}**`;
}
const formatDuration = formatSlowmode;
/** Channel kinds that have a per-user rate limit. */
exports.SLOWMODE_CHANNEL_TYPES = [
    discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement, discord_js_1.ChannelType.GuildForum, discord_js_1.ChannelType.GuildMedia,
    discord_js_1.ChannelType.GuildVoice, discord_js_1.ChannelType.GuildStageVoice,
    discord_js_1.ChannelType.PublicThread, discord_js_1.ChannelType.PrivateThread, discord_js_1.ChannelType.AnnouncementThread,
];
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("slowmode")
        .setDescription("Manage message rate limits on text channels.")
        .addSubcommand(sub => sub
        .setName("set")
        .setDescription("Set slowmode on a channel using a friendly preset.")
        .addIntegerOption(opt => opt
        .setName("duration")
        .setDescription("Slowmode preset (or use 'custom' subcommand for a specific value)")
        .setRequired(true)
        .addChoices(...PRESET_CHOICES))
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to configure (defaults to current)").setRequired(false).addChannelTypes(...exports.SLOWMODE_CHANNEL_TYPES))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for setting slowmode").setMaxLength(256).setRequired(false))
        .addStringOption(opt => opt.setName("for").setDescription(FOR_DESCRIPTION).setMaxLength(40).setAutocomplete(true).setRequired(false)))
        .addSubcommand(sub => sub
        .setName("custom")
        .setDescription("Set a specific slowmode value in seconds (0–21600).")
        .addIntegerOption(opt => opt
        .setName("seconds")
        .setDescription("Slowmode duration in seconds (0 to disable)")
        .setRequired(true)
        .setMinValue(0)
        .setMaxValue(21600))
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to configure (defaults to current)").setRequired(false).addChannelTypes(...exports.SLOWMODE_CHANNEL_TYPES))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for setting slowmode").setMaxLength(256).setRequired(false))
        .addStringOption(opt => opt.setName("for").setDescription(FOR_DESCRIPTION).setMaxLength(40).setAutocomplete(true).setRequired(false)))
        .addSubcommand(sub => sub
        .setName("check")
        .setDescription("Check the current slowmode on a channel.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Channel to check (defaults to current)").setRequired(false).addChannelTypes(...exports.SLOWMODE_CHANNEL_TYPES)))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageChannels),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageChannels],
    botPermissions: [discord_js_1.PermissionFlagsBits.ManageChannels],
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        const targetChan = (interaction.options.getChannel("channel") ?? interaction.channel);
        if (targetChan && ((0, channels_1.isObfuscatedChannel)(targetChan) || (0, channels_1.isObfuscatedChannel)(interaction.guild?.channels.cache.get(targetChan.id)))) {
            return interaction.reply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(targetChan.id)}`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (!targetChan || !("setRateLimitPerUser" in targetChan)) {
            return interaction.reply({ content: "❌ Slowmode can only be set on text channels.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // /slowmode check
        if (sub === "check") {
            const currentRate = targetChan.rateLimitPerUser ?? 0;
            const pendingRevert = await (0, slowmodeRevert_1.pendingSlowmodeRevert)(guildId, targetChan.id);
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(currentRate === 0 ? 0x57F287 : 0x3498DB)
                .setTitle("🐌 Slowmode Status")
                .addFields({ name: "📌 Channel", value: `<#${targetChan.id}>`, inline: true }, { name: "⏱️ Current Rate", value: formatDuration(currentRate), inline: true }, { name: "📊 Max (Discord)", value: "6 hours", inline: true }, ...(pendingRevert ? [{ name: "⏲️ Timed", value: `Changes back <t:${Math.floor(pendingRevert.executeAt.getTime() / 1000)}:R>`, inline: true }] : []))
                .setFooter({ text: `Checked by ${interaction.user.tag}` })
                .setTimestamp();
            return interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // /slowmode set / custom
        // Server-wide Manage Channels isn't enough when the channel's overwrites deny
        // it: check the member (and Aegis) in this channel, as Discord itself would.
        const memberPerms = interaction.inCachedGuild()
            ? interaction.member.permissionsIn(targetChan.id)
            : (await interaction.guild?.members.fetch(interaction.user.id).catch(() => null))?.permissionsIn(targetChan.id);
        if (!memberPerms?.has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: `❌ You need **Manage Channels** in <#${targetChan.id}> to change its slowmode.`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const botPerms = interaction.guild?.members.me?.permissionsIn(targetChan.id);
        if (!botPerms?.has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
            return interaction.reply({ content: `❌ I need **Manage Channels** in <#${targetChan.id}> to change its slowmode.`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const seconds = sub === "set"
            ? interaction.options.getInteger("duration", true)
            : interaction.options.getInteger("seconds", true);
        const reason = interaction.options.getString("reason") ?? "No reason provided.";
        const previousRate = targetChan.rateLimitPerUser ?? 0;
        const forRaw = interaction.options.getString("for")?.trim() || null;
        const forSeconds = forRaw ? (0, duration_2.parseFriendlyDuration)(forRaw) : null;
        if (forRaw) {
            const problem = (0, slowmodeRevert_1.slowmodeForProblem)(forSeconds, seconds, previousRate);
            if (problem)
                return interaction.reply({ content: `❌ ${problem}`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        await interaction.deferReply();
        try {
            await targetChan.setRateLimitPerUser(seconds, (0, safeText_1.auditReason)(`${reason} | Set by ${interaction.user.tag}`));
            // A new slowmode replaces any timed one still pending on this channel.
            let revertAt = null;
            if (forRaw && forSeconds) {
                revertAt = new Date(Date.now() + forSeconds * 1000);
                await (0, slowmodeRevert_1.scheduleSlowmodeRevert)(interaction.client, guildId, targetChan.id, { previousRate, appliedRate: seconds, moderatorTag: interaction.user.tag }, revertAt)
                    .catch((err) => { logger_1.logger.warn(`Could not schedule slowmode revert for ${targetChan.id}`, err); revertAt = null; });
            }
            else {
                await (0, slowmodeRevert_1.clearSlowmodeReverts)(guildId, targetChan.id).catch(() => 0);
            }
            const revertText = revertAt ? `Back to ${formatDuration(previousRate)} <t:${Math.floor(revertAt.getTime() / 1000)}:R>` : null;
            const action = seconds === 0 ? "🔓 Slowmode Disabled" : "🐌 Slowmode Set";
            const color = seconds === 0 ? 0x57F287 : 0x3498DB;
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(color)
                .setTitle(action)
                .addFields({ name: "📌 Channel", value: `<#${targetChan.id}>`, inline: true }, { name: "⏱️ New Duration", value: formatDuration(seconds), inline: true }, { name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Set By", value: interaction.user.tag, inline: true }, ...(revertText ? [{ name: "⏲️ Ends", value: revertText, inline: true }] : []))
                .setTimestamp();
            const buildQuickRow = (rate) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId(`slowmode_off_${targetChan.id}`)
                .setLabel("Turn Off")
                .setStyle(discord_js_1.ButtonStyle.Success)
                .setEmoji("🔓")
                .setDisabled(rate === 0), new discord_js_1.ButtonBuilder()
                .setCustomId(`slowmode_5s_${targetChan.id}`)
                .setLabel("5s")
                .setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder()
                .setCustomId(`slowmode_30s_${targetChan.id}`)
                .setLabel("30s")
                .setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder()
                .setCustomId(`slowmode_5m_${targetChan.id}`)
                .setLabel("5m")
                .setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder()
                .setCustomId(`slowmode_1h_${targetChan.id}`)
                .setLabel("1h")
                .setStyle(discord_js_1.ButtonStyle.Danger));
            const quickRow = buildQuickRow(seconds);
            const undoId = (0, quickUndo_1.quickUndoId)(interaction.id);
            let currentRate = seconds;
            let quickOpen = true;
            let undoState = "ready";
            const sent = await interaction.editReply({ embeds: [embed], components: [quickRow, (0, quickUndo_1.quickUndoRow)(undoId)] });
            (0, quickUndo_1.offerQuickUndo)(interaction, {
                message: sent, customId: undoId, actionAtMs: Date.now(),
                otherRows: () => (quickOpen ? [buildQuickRow(currentRate)] : []),
                undo: async (i) => {
                    if (!i.inCachedGuild() || !i.member.permissionsIn(targetChan.id).has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
                        return { ok: false, message: `❌ You no longer have **Manage Channels** in <#${targetChan.id}>.` };
                    }
                    await targetChan.setRateLimitPerUser(previousRate, (0, safeText_1.auditReason)(`Undo by ${i.user.tag}`));
                    await (0, slowmodeRevert_1.clearSlowmodeReverts)(guildId, targetChan.id).catch(() => 0);
                    currentRate = previousRate;
                    undoState = "done";
                    await (0, logging_1.sendGuildLog)(interaction.client, guildId, { title: "↩️ Slowmode Change Undone", color: 0x99aab5, description: `**Channel:** <#${targetChan.id}>\n**Restored:** ${formatDuration(previousRate)}\n**By:** ${i.user.tag}` }, "modActions");
                    return { ok: true, message: `↩️ Slowmode in <#${targetChan.id}> is back to ${formatDuration(previousRate)}.` };
                },
            });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: action,
                color,
                description: `**Channel:** <#${targetChan.id}>\n**Duration:** ${formatDuration(seconds)}${revertText ? `\n**Ends:** ${revertText}` : ""}\n**Reason:** ${reason}\n**Set By:** ${interaction.user.tag}`,
            }, "modActions");
            const quickPresets = { off: 0, "5s": 5, "30s": 30, "5m": 300, "1h": 3600 };
            const collector = sent.createMessageComponentCollector({
                componentType: discord_js_1.ComponentType.Button,
                time: 60_000,
                // Channel-level check, same as the command itself.
                filter: (i) => i.customId.startsWith("slowmode_") && i.inCachedGuild() && i.member.permissionsIn(targetChan.id).has(discord_js_1.PermissionFlagsBits.ManageChannels),
            });
            collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("slowmode", i, async () => {
                const parts = i.customId.split("_");
                const key = parts.slice(1, -1).join("_");
                const newRate = quickPresets[key] ?? 0;
                await i.deferUpdate().catch(() => null);
                try {
                    await targetChan.setRateLimitPerUser(newRate, `Quick-adjust by ${i.user.tag}`);
                    const updatedEmbed = discord_js_1.EmbedBuilder.from(embed)
                        .setTitle(newRate === 0 ? "🔓 Slowmode Disabled" : "🐌 Slowmode Set")
                        .setColor(newRate === 0 ? 0x57F287 : 0x3498DB)
                        .spliceFields(1, 1, { name: "⏱️ New Duration", value: formatDuration(newRate), inline: true })
                        .spliceFields(4, 1); // a quick change ends any timed slowmode
                    currentRate = newRate;
                    await (0, slowmodeRevert_1.clearSlowmodeReverts)(guildId, targetChan.id).catch(() => 0);
                    await interaction.editReply({ embeds: [updatedEmbed], components: [buildQuickRow(newRate), (0, quickUndo_1.quickUndoRow)(undoId, undoState)] }).catch(() => null);
                }
                catch (err) {
                    logger_1.logger.warn("Quick-adjust slowmode failed", err);
                }
            }));
            collector.on("end", async () => {
                quickOpen = false;
                await interaction.editReply({ components: [] }).catch(() => null);
            });
        }
        catch (err) {
            logger_1.logger.error(`Failed to set slowmode on channel ${targetChan.id}`, err);
            await interaction.editReply("❌ Failed to set slowmode. Check my permissions.");
        }
    },
    async autocomplete(interaction) {
        await interaction.respond((0, moderationPresets_1.buildDurationSuggestions)(String(interaction.options.getFocused() ?? ""), slowmodeRevert_1.SLOWMODE_FOR_PRESETS, { minSeconds: slowmodeRevert_1.SLOWMODE_REVERT_MIN_SECONDS, maxSeconds: slowmodeRevert_1.SLOWMODE_REVERT_MAX_SECONDS }));
    },
};
exports.default = exports.command;
