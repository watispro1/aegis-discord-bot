"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASE_ACTION_ICONS = void 0;
exports.runCaseUser = runCaseUser;
/**
 * /case user: a member's cases, newest first, with an optional action filter,
 * a "hide revoked" toggle, and First/Prev/Next/Last paging.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../../database/mongo");
const casePaging_1 = require("../../../services/casePaging");
const collectorGuard_1 = require("../../../utils/collectorGuard");
const safeText_1 = require("../../../utils/safeText");
const premium_1 = require("../../../services/premium");
const premiumLimits_1 = require("../../../services/premiumLimits");
exports.CASE_ACTION_ICONS = {
    ban: "🔨",
    softban: "🧹",
    temprole: "🏷️",
    unban: "↩️",
    kick: "👢",
    timeout: "⏱️",
    untimeout: "🔓",
    warn: "⚠️",
    purge: "🗑️",
    lock: "🔒",
    unlock: "🔓",
};
async function runCaseUser(interaction) {
    const guild = interaction.guild;
    if (!guild)
        return;
    const user = interaction.options.getUser("user", true);
    const filter = {
        action: interaction.options.getString("action"),
        hideRevoked: interaction.options.getBoolean("hide_revoked") ?? false,
    };
    const query = (0, casePaging_1.caseUserQuery)(guild.id, user.id, filter);
    // Acknowledge before the database read so a slow query never shows "This interaction failed".
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const max = await (0, premium_1.premiumLimit)(guild.id, "caseHistory");
    const [records, total] = await Promise.all([
        mongo_1.ModerationCaseModel.find(query)
            .select("_id action reason moderatorId revoked proofUrl createdAt")
            .sort({ createdAt: -1 })
            .limit(max)
            .lean(),
        mongo_1.ModerationCaseModel.countDocuments(query),
    ]);
    const filterText = (0, casePaging_1.describeCaseFilter)(filter);
    if (records.length === 0) {
        await interaction.editReply({
            content: filterText
                ? `✅ No cases for **${user.tag}** (<@${user.id}>) match ${filterText}. Run \`/case user\` without filters to see everything.`
                : `✅ No moderation cases found on record for **${user.tag}** (<@${user.id}>).`,
            allowedMentions: { parse: [] },
        });
        return;
    }
    const ids = {
        first: `case_first_${interaction.id}`,
        prev: `case_prev_${interaction.id}`,
        next: `case_next_${interaction.id}`,
        last: `case_last_${interaction.id}`,
    };
    const moveFor = new Map(Object.entries(ids).map(([move, id]) => [id, move]));
    let page = 0;
    const render = (requested) => {
        const info = (0, casePaging_1.pageInfo)(records.length, requested);
        const lines = records.slice(info.start, info.end).map((r, i) => {
            const icon = exports.CASE_ACTION_ICONS[r.action.toLowerCase()] ?? "📜";
            const dateStr = `<t:${Math.floor(new Date(r.createdAt).getTime() / 1000)}:R>`;
            const flags = `${r.revoked ? " · *revoked*" : ""}${r.proofUrl ? " · 📎" : ""}`;
            return `**${info.start + i + 1}.** ${icon} \`${r.action.toUpperCase()}\` — ${(0, safeText_1.truncate)((r.reason || "No reason").replace(/\s+/g, " "), 300)} (${dateStr})\n└ *ID:* \`${String(r._id)}\` · *Mod:* <@${r.moderatorId}>${flags}`;
        });
        const more = (0, casePaging_1.caseHistoryMore)(records.length, total, (0, premiumLimits_1.premiumUpsell)("caseHistory", max));
        const footer = [`Page ${info.page + 1}/${info.totalPages}`, filterText, "/case view case_id:<id> for details", more].filter(Boolean).join(" · ");
        const embed = new discord_js_1.EmbedBuilder()
            .setTitle(`📜 Case History for ${user.tag} (${(0, casePaging_1.caseCountLabel)(records.length, total)})`)
            .setThumbnail(user.displayAvatarURL())
            .setColor(0x5865F2)
            .setDescription((0, safeText_1.truncate)(lines.join("\n\n"), 4096))
            .setFooter({ text: footer })
            .setTimestamp();
        const jump = (0, casePaging_1.showJumpButtons)(info.totalPages);
        const row = new discord_js_1.ActionRowBuilder().addComponents(...(jump ? [new discord_js_1.ButtonBuilder().setCustomId(ids.first).setEmoji("⏮️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(!info.hasPrev)] : []), new discord_js_1.ButtonBuilder().setCustomId(ids.prev).setLabel("Prev").setEmoji("◀️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(!info.hasPrev), new discord_js_1.ButtonBuilder().setCustomId(ids.next).setLabel("Next").setEmoji("▶️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(!info.hasNext), ...(jump ? [new discord_js_1.ButtonBuilder().setCustomId(ids.last).setEmoji("⏭️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(!info.hasNext)] : []));
        return { embeds: [embed], components: info.totalPages > 1 ? [row] : [], allowedMentions: { parse: [] } };
    };
    const first = render(page);
    const message = await interaction.editReply(first);
    if (first.components.length === 0)
        return;
    const collector = message.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        time: 120_000,
        filter: (i) => i.user.id === interaction.user.id && moveFor.has(i.customId),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("case", i, async () => {
        page = (0, casePaging_1.movePage)(page, moveFor.get(i.customId) ?? "next", records.length);
        await i.update(render(page)).catch(() => null);
    }));
    collector.on("end", () => {
        interaction.editReply({ components: [] }).catch(() => null);
    });
}
