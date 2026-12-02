"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.DASHBOARD_STAFF_BUTTONS = void 0;
exports.dashboardButtonNeedsStaff = dashboardButtonNeedsStaff;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const automod_1 = require("../../services/automod");
const configuration_1 = require("../../services/configuration");
const mongo_1 = require("../../database/mongo");
const verificationService_1 = require("../../services/verificationService");
const channels_1 = require("../../utils/channels");
const links_1 = require("../../config/links");
const automodSummary_1 = require("./dashboard/automodSummary");
const commandAccess_1 = require("../../services/commandAccess");
const embedStyle_1 = require("../../utils/embedStyle");
const listPager_1 = require("../../utils/listPager");
const componentOwner_1 = require("../shared/componentOwner");
/** Buttons that show moderation records or security settings: staff only. */
exports.DASHBOARD_STAFF_BUTTONS = ["dash_automod", "dash_escalation", "dash_verify", "dash_warnings"];
/** Whether a button on /dashboard needs moderation permissions. Pure. */
function dashboardButtonNeedsStaff(customId) {
    return exports.DASHBOARD_STAFF_BUTTONS.includes(customId);
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("dashboard")
        .setDescription("Server control panel: members, tickets, suggestions and (for staff) moderation and security status."),
    guildOnly: true,
    botPermissions: [discord_js_1.PermissionFlagsBits.EmbedLinks],
    execute: async (interaction) => {
        const guild = interaction.guild;
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        // Warning and case totals, escalation and verification settings are for staff.
        const staff = (0, commandAccess_1.hasModerationPermissions)(interaction.memberPermissions?.bitfield ?? null);
        const fetchStats = async () => {
            const [automod, config, openTickets, pendingSuggestions, totalWarnings, totalCases, vConfig, watchlistCount] = await Promise.all([
                (0, automod_1.getAutomodConfig)(guild.id).catch(() => null),
                (0, configuration_1.getGuildConfig)(guild.id).catch(() => null),
                mongo_1.TicketModel.countDocuments({ guildId: guild.id, status: "open" }).catch(() => 0),
                mongo_1.SuggestionModel.countDocuments({ guildId: guild.id, status: "pending" }).catch(() => 0),
                staff ? mongo_1.WarningModel.countDocuments({ guildId: guild.id }).catch(() => 0) : 0,
                staff ? mongo_1.ModerationCaseModel.countDocuments({ guildId: guild.id }).catch(() => 0) : 0,
                staff ? (0, verificationService_1.getVerificationConfig)(guild.id).catch(() => null) : null,
                staff ? mongo_1.WatchlistEntryModel.countDocuments({ guildId: guild.id }).catch(() => 0) : 0,
            ]);
            const automodActive = automod
                ? (0, automod_1.enabledAutomodRules)(automod).length
                : 0;
            // Channels Discord has hidden from Aegis (obfuscated) are left out of the counts.
            const textChannels = guild.channels.cache.filter(c => !(0, channels_1.isObfuscatedChannel)(c) && (c.type === discord_js_1.ChannelType.GuildText || c.type === discord_js_1.ChannelType.GuildAnnouncement)).size;
            const voiceChannels = guild.channels.cache.filter(c => !(0, channels_1.isObfuscatedChannel)(c) && (c.type === discord_js_1.ChannelType.GuildVoice || c.type === discord_js_1.ChannelType.GuildStageVoice)).size;
            const staffFields = [
                { name: "⚠️ Total Warnings", value: `**${totalWarnings}**`, inline: true },
                { name: "📂 Total Mod Cases", value: `**${totalCases}**`, inline: true },
                { name: "📋 Mod Log", value: config?.loggingChannelId ? `<#${config.loggingChannelId}>` : "Not configured", inline: true },
                { name: "⚡ Auto-Escalation", value: config?.escalation?.enabled ? `✅ Active (${config.escalation.thresholds?.length ?? 0} tiers)` : "❌ Disabled", inline: true },
                { name: "🛡️ Verification", value: vConfig?.enabled ? `✅ Active (${vConfig.type})` : "Not setup", inline: true },
                { name: "👁️ Watchlist", value: `**${watchlistCount}** monitored`, inline: true },
            ];
            const embed = new discord_js_1.EmbedBuilder()
                .setTitle(`🛡️ ${guild.name} — Control Panel`)
                .setColor(embedStyle_1.COLORS.brand)
                .setThumbnail(guild.iconURL() || null)
                .setDescription(`Server management overview • Boost Level **${guild.premiumTier}** • ${guild.premiumSubscriptionCount ?? 0} boost(s)`)
                .addFields({ name: "👥 Members", value: `**${guild.memberCount.toLocaleString()}**`, inline: true }, { name: "🛡️ AutoMod Filters", value: `**${automodActive} / ${automod_1.AUTOMOD_RULE_KEYS.length}** Active`, inline: true }, { name: "🤖 Bot Latency", value: `**${Math.round(interaction.client.ws.ping)}ms**`, inline: true }, { name: "🎫 Open Tickets", value: `**${openTickets}**`, inline: true }, { name: "💡 Pending Suggestions", value: `**${pendingSuggestions}**`, inline: true }, { name: "💬 Text / Voice", value: `**${textChannels}** text • **${voiceChannels}** voice`, inline: true }, ...(staff ? staffFields : []))
                .setFooter((0, embedStyle_1.footer)(staff ? "Last refreshed" : "Last refreshed · moderation details are shown to staff only"))
                .setTimestamp();
            return embed;
        };
        const buildRows = () => {
            const row1 = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("dash_refresh")
                .setLabel("Refresh Stats")
                .setStyle(discord_js_1.ButtonStyle.Primary)
                .setEmoji("🔄"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_automod")
                .setLabel("AutoMod Status")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🛡️"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_tickets")
                .setLabel("Open Tickets")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🎫"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_suggestions")
                .setLabel("Pending Suggestions")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("💡"));
            const row2 = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("dash_escalation")
                .setLabel("Escalation")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("⚡"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_verify")
                .setLabel("Verification")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🛡️"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_warnings")
                .setLabel("Warnings Summary")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("⚠️"), new discord_js_1.ButtonBuilder()
                .setCustomId("dash_health")
                .setLabel("Server Health")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("❤️"));
            const row3 = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId("dash_roles")
                .setLabel("Roles Overview")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🎭"), new discord_js_1.ButtonBuilder()
                .setLabel("Web Dashboard")
                .setStyle(discord_js_1.ButtonStyle.Link)
                .setURL((0, links_1.dashboardUrl)(interaction.guildId ?? undefined))
                .setEmoji("🌐"));
            if (!staff) {
                for (const row of [row1, row2]) {
                    for (const b of row.components) {
                        const id = "custom_id" in b.data ? b.data.custom_id : undefined;
                        if (id && dashboardButtonNeedsStaff(id))
                            b.setDisabled(true);
                    }
                }
            }
            return [row1, row2, row3];
        };
        const initialEmbed = await fetchStats();
        const sent = await interaction.editReply({
            embeds: [initialEmbed],
            components: buildRows(),
        });
        const collector = sent.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            idle: 180_000,
            filter: (i) => i.customId.startsWith("dash_"),
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("dashboard", i, async () => {
            if (!(await (0, componentOwner_1.ownsComponent)(i, interaction.user.id, "dashboard")))
                return;
            if (dashboardButtonNeedsStaff(i.customId) && !(0, commandAccess_1.hasModerationPermissions)(i.memberPermissions?.bitfield ?? null)) {
                await i.reply({ content: "❌ That part of the dashboard is for moderators.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            switch (i.customId) {
                case "dash_refresh": {
                    await i.deferUpdate();
                    const updated = await fetchStats();
                    await i.editReply({ embeds: [updated], components: buildRows() });
                    break;
                }
                case "dash_automod": {
                    const automod = await (0, automod_1.getAutomodConfig)(guild.id).catch(() => null);
                    const text = automod
                        ? (0, automodSummary_1.automodSummaryText)(guild.name, automod)
                        : "❌ AutoMod is not yet configured. Run `/automod` to set it up.";
                    await i.reply({ content: text, flags: discord_js_1.MessageFlags.Ephemeral });
                    break;
                }
                case "dash_tickets": {
                    const [count, closed] = await Promise.all([
                        mongo_1.TicketModel.countDocuments({ guildId: guild.id, status: "open" }).catch(() => 0),
                        mongo_1.TicketModel.countDocuments({ guildId: guild.id, status: "closed" }).catch(() => 0),
                    ]);
                    await i.reply({ content: `🎫 **Ticket Summary for ${guild.name}:**\n• Open: **${count}**\n• Closed (all-time): **${closed}**`, flags: discord_js_1.MessageFlags.Ephemeral });
                    break;
                }
                case "dash_suggestions": {
                    const [pending, approved, rejected] = await Promise.all([
                        mongo_1.SuggestionModel.countDocuments({ guildId: guild.id, status: "pending" }).catch(() => 0),
                        mongo_1.SuggestionModel.countDocuments({ guildId: guild.id, status: "approved" }).catch(() => 0),
                        mongo_1.SuggestionModel.countDocuments({ guildId: guild.id, status: "rejected" }).catch(() => 0),
                    ]);
                    await i.reply({ content: `💡 **Suggestions Summary for ${guild.name}:**\n• ⏳ Pending: **${pending}**\n• ✅ Approved: **${approved}**\n• ❌ Rejected: **${rejected}**`, flags: discord_js_1.MessageFlags.Ephemeral });
                    break;
                }
                case "dash_warnings": {
                    const [total, last7Days] = await Promise.all([
                        mongo_1.WarningModel.countDocuments({ guildId: guild.id }).catch(() => 0),
                        mongo_1.WarningModel.countDocuments({ guildId: guild.id, createdAt: { $gte: new Date(Date.now() - 7 * 24 * 60 * 60 * 1000) } }).catch(() => 0),
                    ]);
                    await i.reply({ content: `⚠️ **Warnings Summary for ${guild.name}:**\n• All-time: **${total}**\n• Last 7 days: **${last7Days}**\n\nUse \`/modstats\` for the full moderation dashboard.`, flags: discord_js_1.MessageFlags.Ephemeral });
                    break;
                }
                case "dash_health": {
                    const ping = Math.round(interaction.client.ws.ping);
                    const pingStatus = ping < 100 ? "🟢 Excellent" : ping < 200 ? "🟡 Good" : ping < 400 ? "🟠 Degraded" : "🔴 Poor";
                    const uptime = process.uptime();
                    const h = Math.floor(uptime / 3600);
                    const m = Math.floor((uptime % 3600) / 60);
                    await i.reply({
                        content: [
                            `❤️ **Server Health — ${guild.name}:**`,
                            `• API Latency: **${ping}ms** (${pingStatus})`,
                            `• Bot Uptime: **${h}h ${m}m**`,
                            `• Guilds Connected: **${interaction.client.guilds.cache.size}**`,
                        ].join("\n"),
                        flags: discord_js_1.MessageFlags.Ephemeral,
                    });
                    break;
                }
                case "dash_escalation": {
                    const cfg = await (0, configuration_1.getGuildConfig)(guild.id).catch(() => null);
                    const esc = cfg?.escalation;
                    const lines = esc?.thresholds?.length
                        ? [...esc.thresholds].sort((a, b) => a.atWarnings - b.atWarnings).map(t => "• **" + t.atWarnings + " warns** → `" + t.action.toUpperCase() + "`" + (t.durationMinutes ? " (" + t.durationMinutes + "m)" : "")).join("\n")
                        : "No escalation thresholds configured.";
                    const expiryText = esc?.warnExpiryDays ? (esc.warnExpiryDays + " day(s)") : "Never expire";
                    await i.reply({
                        content: "⚡ **Auto-Escalation Status for " + guild.name + ":**\n• Status: **" + (esc?.enabled ? "✅ Enabled" : "❌ Disabled") + "**\n• Warn Expiry: **" + expiryText + "**\n\n**Thresholds:**\n" + lines,
                        flags: discord_js_1.MessageFlags.Ephemeral,
                    });
                    break;
                }
                case "dash_verify": {
                    const vc = await (0, verificationService_1.getVerificationConfig)(guild.id).catch(() => null);
                    if (!vc?.enabled) {
                        await i.reply({
                            content: "❌ **Verification is not configured on this server.** Use `/verify setup` to enable it.",
                            flags: discord_js_1.MessageFlags.Ephemeral,
                        });
                        break;
                    }
                    const kickText = vc.kickUnverifiedMinutes > 0 ? ("**" + vc.kickUnverifiedMinutes + " minutes**") : "Disabled";
                    const chanText = vc.channelId ? ("<#" + vc.channelId + ">") : "Unknown";
                    await i.reply({
                        content: "🛡️ **Verification Config for " + guild.name + ":**\n• Status: **✅ Active**\n• Verified Role: <@&" + vc.verifiedRoleId + ">\n• Channel: " + chanText + "\n• Challenge: `" + vc.type + "`\n• Auto-Kick: " + kickText,
                        flags: discord_js_1.MessageFlags.Ephemeral,
                    });
                    break;
                }
                case "dash_roles": {
                    // Every role, highest first, paged instead of cut at 15.
                    const roles = guild.roles.cache.filter(r => r.id !== guild.id).sort((a, b) => b.position - a.position);
                    await (0, listPager_1.replyPagedList)(i, {
                        title: `🎭 Roles in ${guild.name.slice(0, 200)} (${roles.size})`,
                        lines: roles.map(r => `<@&${r.id}> · ${r.members.size} loaded member${r.members.size === 1 ? "" : "s"}${r.managed ? " · managed" : ""}`),
                        empty: "This server has no roles besides @everyone.",
                        perPage: 20,
                        ephemeral: true,
                    });
                    break;
                }
            }
        }));
        collector.on("end", async () => {
            const linkRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setLabel("Web Dashboard")
                .setStyle(discord_js_1.ButtonStyle.Link)
                .setURL((0, links_1.dashboardUrl)(interaction.guildId ?? undefined))
                .setEmoji("🌐"));
            await interaction.editReply({ components: [linkRow] }).catch(() => null);
        });
    },
};
exports.default = exports.command;
