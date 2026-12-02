"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../database/mongo");
function periodMs(p) {
    return p === "day" ? 24 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
}
function periodLabel(p) {
    return p === "day" ? "Last 24 Hours" : "Last 7 Days";
}
function capitalize(s) {
    return s.charAt(0).toUpperCase() + s.slice(1);
}
/** Builds a compact inline ASCII bar for a count vs max. */
function miniBar(count, max, width = 8) {
    const filled = max === 0 ? 0 : Math.round((count / max) * width);
    return "▰".repeat(Math.max(0, filled)) + "▱".repeat(Math.max(0, width - filled));
}
// Report Sections
async function buildSummaryEmbed(guildId, period, guild) {
    const since = new Date(Date.now() - periodMs(period));
    const [totalCases, totalWarnings, totalAutomodHits] = await Promise.all([
        mongo_1.ModerationCaseModel.countDocuments({ guildId, createdAt: { $gte: since } }),
        mongo_1.WarningModel.countDocuments({ guildId, createdAt: { $gte: since } }),
        mongo_1.AutomodHitModel.countDocuments({ guildId, triggeredAt: { $gte: since } }),
    ]);
    const actionGroups = await mongo_1.ModerationCaseModel.aggregate([
        { $match: { guildId, createdAt: { $gte: since } } },
        { $group: { _id: "$action", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
    ]);
    const actionEmoji = {
        ban: "🔨", softban: "🧹", temprole: "🏷️", kick: "👢", timeout: "⏱️", warn: "⚠️", unban: "✅",
        lock: "🔒", unlock: "🔓", purge: "🗑️", note: "📝",
    };
    const actionLines = actionGroups
        .slice(0, 6)
        .map(a => `${actionEmoji[a._id] ?? "▪️"} **${capitalize(a._id)}**: ${a.count}`)
        .join("\n") || "*No actions taken*";
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x5865F2)
        .setAuthor({ name: `Mod Report — ${guild.name}`, iconURL: undefined })
        .setTitle(`📰 Moderation Report — ${periodLabel(period)}`)
        .setDescription(`> *Automatically compiled from live moderation data. No manual input required.*`)
        .addFields({ name: "📊 Activity Overview", value: [
            `🗂️ **Total Cases:**    ${totalCases}`,
            `⚠️ **Warnings Issued:** ${totalWarnings}`,
            `🤖 **AutoMod Hits:**   ${totalAutomodHits}`,
        ].join("\n"), inline: false }, { name: "🔧 Action Breakdown", value: actionLines, inline: true })
        .setFooter({ text: `Period: ${periodLabel(period)} • Use the buttons to explore sections` })
        .setTimestamp();
    return embed;
}
async function buildTopOffendersEmbed(guildId, period) {
    const since = new Date(Date.now() - periodMs(period));
    const offenders = await mongo_1.ModerationCaseModel.aggregate([
        { $match: { guildId, createdAt: { $gte: since } } },
        { $group: { _id: "$userId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
    ]);
    const maxCount = offenders[0]?.count ?? 0;
    const lines = offenders.length === 0
        ? ["*No infractions in this period — great moderation!* 🎉"]
        : offenders.map((o, i) => `**${i + 1}.** <@${o._id}> — **${o.count}** action(s)\n\`${miniBar(o.count, maxCount)}\``);
    return new discord_js_1.EmbedBuilder()
        .setColor(0xED4245)
        .setTitle(`🚨 Top Offenders — ${periodLabel(period)}`)
        .setDescription(lines.join("\n\n"))
        .setFooter({ text: "Ranked by total moderation cases in the period" })
        .setTimestamp();
}
async function buildTopModeratorsEmbed(guildId, period) {
    const since = new Date(Date.now() - periodMs(period));
    const moderators = await mongo_1.ModerationCaseModel.aggregate([
        { $match: { guildId, createdAt: { $gte: since } } },
        { $group: { _id: "$moderatorId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 8 },
    ]);
    const maxCount = moderators[0]?.count ?? 0;
    const lines = moderators.length === 0
        ? ["*No moderation activity in this period.*"]
        : moderators.map((m, i) => {
            const medal = ["🥇", "🥈", "🥉"][i] ?? `**${i + 1}.**`;
            return `${medal} <@${m._id}> — **${m.count}** action(s)\n\`${miniBar(m.count, maxCount)}\``;
        });
    return new discord_js_1.EmbedBuilder()
        .setColor(0x57F287)
        .setTitle(`🛡️ Most Active Moderators — ${periodLabel(period)}`)
        .setDescription(lines.join("\n\n"))
        .setFooter({ text: "Ranked by moderation actions taken in the period" })
        .setTimestamp();
}
async function buildAutomodEmbed(guildId, period) {
    const since = new Date(Date.now() - periodMs(period));
    const [ruleBreakdown, topUsers, totalHits] = await Promise.all([
        mongo_1.AutomodHitModel.aggregate([
            { $match: { guildId, triggeredAt: { $gte: since } } },
            { $group: { _id: "$rule", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
        ]),
        mongo_1.AutomodHitModel.aggregate([
            { $match: { guildId, triggeredAt: { $gte: since } } },
            { $group: { _id: "$userId", count: { $sum: 1 } } },
            { $sort: { count: -1 } },
            { $limit: 5 },
        ]),
        mongo_1.AutomodHitModel.countDocuments({ guildId, triggeredAt: { $gte: since } }),
    ]);
    const ruleEmoji = {
        words: "🚫", links: "🔗", mentions: "📢", spam: "💬", caps: "🔡",
    };
    const maxRuleCount = ruleBreakdown[0]?.count ?? 0;
    const ruleLines = ruleBreakdown.length === 0
        ? "*No automod hits in this period.*"
        : ruleBreakdown
            .map(r => `${ruleEmoji[r._id] ?? "▪️"} **${capitalize(r._id)}**: ${r.count} hit(s)\n\`${miniBar(r.count, maxRuleCount)}\``)
            .join("\n");
    const userLines = topUsers.length === 0
        ? "*No repeat offenders.*"
        : topUsers.map((u, i) => `**${i + 1}.** <@${u._id}> — ${u.count} hit(s)`).join("\n");
    return new discord_js_1.EmbedBuilder()
        .setColor(0xFEE75C)
        .setTitle(`🤖 AutoMod Analytics — ${periodLabel(period)}`)
        .addFields({ name: `📊 Total Hits: ${totalHits}`, value: ruleLines, inline: false }, { name: "👤 Most Flagged Users", value: userLines, inline: false })
        .setFooter({ text: "AutoMod hit logs are recorded for each enforcement action" })
        .setTimestamp();
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("modreport")
        .setDescription("Generate an interactive moderation digest with analytics, top offenders, and AutoMod trends.")
        .addStringOption(o => o.setName("period")
        .setDescription("Report period (default: last 7 days)")
        .addChoices({ name: "📅 Last 24 Hours", value: "day" }, { name: "📆 Last 7 Days", value: "week" }))
        .addBooleanOption(o => o.setName("ephemeral")
        .setDescription("Only show the report to you (default: true)")
        .setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    execute: async (interaction) => {
        const period = (interaction.options.getString("period") ?? "week");
        const isEphemeral = interaction.options.getBoolean("ephemeral") ?? true;
        const guildId = interaction.guildId;
        const guild = interaction.guild;
        await interaction.deferReply({ flags: isEphemeral ? discord_js_1.MessageFlags.Ephemeral : undefined });
        let currentSection = "summary";
        const embedCache = new Map();
        const buildRow = (active) => {
            const btn = (id, label, emoji) => new discord_js_1.ButtonBuilder()
                .setCustomId(`mr_${id}`)
                .setLabel(label)
                .setStyle(active === id ? discord_js_1.ButtonStyle.Primary : discord_js_1.ButtonStyle.Secondary)
                .setEmoji(emoji)
                .setDisabled(active === id);
            return new discord_js_1.ActionRowBuilder().addComponents(btn("summary", "Overview", "📰"), btn("offenders", "Top Offenders", "🚨"), btn("moderators", "Moderators", "🛡️"), btn("automod", "AutoMod", "🤖"), new discord_js_1.ButtonBuilder()
                .setCustomId("mr_refresh")
                .setLabel("Refresh")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("🔄"));
        };
        const getEmbed = async (section, forceRefresh = false) => {
            if (!forceRefresh && embedCache.has(section)) {
                return embedCache.get(section);
            }
            let emb;
            switch (section) {
                case "summary":
                    emb = await buildSummaryEmbed(guildId, period, { name: guild.name });
                    break;
                case "offenders":
                    emb = await buildTopOffendersEmbed(guildId, period);
                    break;
                case "moderators":
                    emb = await buildTopModeratorsEmbed(guildId, period);
                    break;
                case "automod":
                    emb = await buildAutomodEmbed(guildId, period);
                    break;
                default:
                    emb = await buildSummaryEmbed(guildId, period, { name: guild.name });
                    break;
            }
            embedCache.set(section, emb);
            return emb;
        };
        try {
            const initialEmbed = await getEmbed("summary");
            const sent = await interaction.editReply({
                embeds: [initialEmbed],
                components: [buildRow("summary")],
            });
            const collector = sent.createMessageComponentCollector({
                componentType: discord_js_1.ComponentType.Button,
                time: 120_000,
                filter: (i) => i.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers) === true,
            });
            collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("modreport", i, async () => {
                await i.deferUpdate();
                if (i.customId === "mr_refresh") {
                    embedCache.clear();
                    const refreshed = await getEmbed(currentSection, true);
                    await interaction.editReply({ embeds: [refreshed], components: [buildRow(currentSection)] });
                    return;
                }
                const sectionMap = {
                    mr_summary: "summary",
                    mr_offenders: "offenders",
                    mr_moderators: "moderators",
                    mr_automod: "automod",
                };
                const newSection = sectionMap[i.customId];
                if (!newSection)
                    return;
                currentSection = newSection;
                const embed = await getEmbed(currentSection);
                await interaction.editReply({ embeds: [embed], components: [buildRow(currentSection)] });
            }));
            collector.on("end", () => {
                const row = buildRow(currentSection);
                row.components.forEach(c => c.setDisabled(true));
                interaction.editReply({ components: [row] }).catch(() => null);
            });
        }
        catch (err) {
            logger_1.logger.error("modreport failed", err);
            await interaction.editReply("❌ Failed to generate the moderation report. Please try again.");
        }
    },
};
exports.default = exports.command;
