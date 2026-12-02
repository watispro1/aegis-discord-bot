"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const moderationCases_1 = require("../../services/moderationCases");
const mongo_1 = require("../../database/mongo");
const links_1 = require("../../config/links");
const ACTION_EMOJI = {
    warn: "⚠️", kick: "👢", ban: "🔨", softban: "🧹", timeout: "⏱️", temprole: "🏷️",
    untimeout: "✅", unban: "✅", clearwarnings: "🗑️",
};
const ACTION_COLOR = {
    "7d": 0x5865F2,
    "30d": 0x9B59B6,
};
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("modstats")
        .setDescription("View an interactive moderation activity dashboard for this server.")
        .addStringOption(opt => opt
        .setName("period")
        .setDescription("Time period for stats (default: 7 days)")
        .setRequired(false)
        .addChoices({ name: "Last 7 days", value: "7d" }, { name: "Last 30 days", value: "30d" }))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    execute: async (interaction) => {
        const guildId = interaction.guildId;
        const initialPeriod = (interaction.options.getString("period") ?? "7d");
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const buildEmbed = async (period) => {
            const days = period === "7d" ? 7 : 30;
            const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
            const [recentCases, topOffenders, totalWarnings, totalCases, periodCases, banCount, kickCount, timeoutCount] = await Promise.all([
                (0, moderationCases_1.getRecentCasesForGuild)(guildId, 5),
                (0, moderationCases_1.getTopOffendersForGuild)(guildId, 5),
                mongo_1.WarningModel.countDocuments({ guildId }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId, createdAt: { $gte: since } }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId, action: "ban" }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId, action: "kick" }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId, action: "timeout" }),
            ]);
            const recentLines = recentCases.length === 0
                ? ["*No moderation cases yet.*"]
                : recentCases.map(c => {
                    const ts = Math.floor(new Date(c.createdAt).getTime() / 1000);
                    return `${ACTION_EMOJI[c.action] ?? "📋"} <@${c.userId}> · **${c.action}** · <t:${ts}:R>`;
                });
            const offenderLines = topOffenders.length === 0
                ? ["*No cases recorded.*"]
                : topOffenders.map((o, i) => `${i + 1}. <@${o.userId}> — **${o.count}** case${o.count !== 1 ? "s" : ""}`);
            return new discord_js_1.EmbedBuilder()
                .setColor(ACTION_COLOR[period])
                .setTitle(`🛡️ Moderation Dashboard — ${interaction.guild.name}`)
                .setDescription(`Showing stats for the **last ${days} days**`)
                .addFields({
                name: "📊 All-Time Overview",
                value: [
                    `Total Cases: **${totalCases}**`,
                    `Total Warnings: **${totalWarnings}**`,
                    `Bans: **${banCount}** | Kicks: **${kickCount}** | Timeouts: **${timeoutCount}**`,
                ].join("\n"),
                inline: false,
            }, {
                name: `📆 Activity (Last ${days} Days)`,
                value: `Cases in period: **${periodCases}**`,
                inline: false,
            }, {
                name: "🕐 Recent Actions (last 5)",
                value: recentLines.join("\n"),
                inline: false,
            }, {
                name: "🔝 Most Actioned Members",
                value: offenderLines.join("\n"),
                inline: false,
            })
                .setFooter({ text: `Use /modhistory <user> for member history • Period: ${period}` })
                .setTimestamp();
        };
        const buildButtons = (period, disabled = false) => new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("modstats_7d")
            .setLabel("Last 7 Days")
            .setStyle(period === "7d" ? discord_js_1.ButtonStyle.Primary : discord_js_1.ButtonStyle.Secondary)
            .setEmoji("📅")
            .setDisabled(disabled), new discord_js_1.ButtonBuilder()
            .setCustomId("modstats_30d")
            .setLabel("Last 30 Days")
            .setStyle(period === "30d" ? discord_js_1.ButtonStyle.Primary : discord_js_1.ButtonStyle.Secondary)
            .setEmoji("📆")
            .setDisabled(disabled), new discord_js_1.ButtonBuilder()
            .setCustomId("modstats_refresh")
            .setLabel("Refresh")
            .setStyle(discord_js_1.ButtonStyle.Success)
            .setEmoji("🔄")
            .setDisabled(disabled), new discord_js_1.ButtonBuilder()
            .setLabel("Dashboard")
            .setStyle(discord_js_1.ButtonStyle.Link)
            .setURL((0, links_1.dashboardUrl)(guildId))
            .setEmoji("🌐"));
        let currentPeriod = initialPeriod;
        const embed = await buildEmbed(currentPeriod);
        const sent = await interaction.editReply({ embeds: [embed], components: [buildButtons(currentPeriod)] });
        const collector = sent.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 120_000,
            filter: (i) => i.user.id === interaction.user.id,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("modstats", i, async () => {
            await i.deferUpdate();
            if (i.customId === "modstats_7d")
                currentPeriod = "7d";
            else if (i.customId === "modstats_30d")
                currentPeriod = "30d";
            // modstats_refresh keeps the same period
            const updated = await buildEmbed(currentPeriod);
            await i.editReply({ embeds: [updated], components: [buildButtons(currentPeriod)] });
        }));
        collector.on("end", async () => {
            await interaction.editReply({ components: [buildButtons(currentPeriod, true)] }).catch(() => null);
        });
    },
};
exports.default = exports.command;
