"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.WARNINGS_PER_PAGE = void 0;
exports.renderWarningsPage = renderWarningsPage;
const collectorGuard_1 = require("../../utils/collectorGuard");
const discord_js_1 = require("discord.js");
const warnings_1 = require("../../services/warnings");
const casePaging_1 = require("../../services/casePaging");
const links_1 = require("../../config/links");
exports.WARNINGS_PER_PAGE = 5;
/** How long the Prev / Next buttons keep working. */
const PAGER_TIMEOUT_MS = 120_000;
/**
 * Build one page of a member's active warnings (newest first). Pure, so the
 * paging and numbering can be tested without Discord.
 */
function renderWarningsPage(target, list, requestedPage) {
    const info = (0, casePaging_1.pageInfo)(list.length, requestedPage, exports.WARNINGS_PER_PAGE);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(list.length > 0 ? 0xFEE75C : 0x57F287)
        .setTitle(`Warnings for ${target.tag}`)
        .setDescription(list.length === 0
        ? `✅ <@${target.id}> has no active warnings.`
        : `**Active warnings:** ${list.length}`)
        .setTimestamp();
    if (target.avatarUrl)
        embed.setThumbnail(target.avatarUrl);
    if (list.length > 0) {
        embed.addFields(list.slice(info.start, info.end).map((w, i) => {
            // Newest first, so the newest warning has the highest number.
            const number = list.length - (info.start + i);
            const at = Math.floor(new Date(w.createdAt).getTime() / 1000);
            const id = w._id ? `\n**ID:** \`${String(w._id)}\`` : "";
            return {
                name: `Warning ${number} • <t:${at}:f>`,
                value: `**Reason:** ${String(w.reason).slice(0, 800)}\n**Moderator:** <@${w.moderatorId}>${id}`,
            };
        }));
        embed.setFooter({
            text: info.totalPages > 1
                ? `Page ${info.page + 1}/${info.totalPages} · Edit a reason with /case edit and the warning ID`
                : "Edit a reason with /case edit and the warning ID",
        });
    }
    return { embed, page: info.page, totalPages: info.totalPages, hasPrev: info.hasPrev, hasNext: info.hasNext };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("warnings")
        .setDescription("View a member's active warnings, five per page.")
        .addUserOption(opt => opt.setName("user").setDescription("The user whose warnings to view").setRequired(true))
        .addBooleanOption(opt => opt.setName("ephemeral").setDescription("Only you can see the reply (default: true)").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    execute: async (interaction) => {
        const target = interaction.options.getUser("user", true);
        const ephemeral = interaction.options.getBoolean("ephemeral") ?? true;
        const guildId = interaction.guildId;
        const warnings = await (0, warnings_1.getWarningsForUser)(guildId, target.id);
        const who = { tag: target.tag, id: target.id, avatarUrl: target.displayAvatarURL() };
        const prevId = `warnings_prev_${interaction.id}`;
        const nextId = `warnings_next_${interaction.id}`;
        let page = 0;
        const view = (requested, disabled = false) => {
            const r = renderWarningsPage(who, warnings, requested);
            const buttons = [];
            if (r.totalPages > 1) {
                buttons.push(new discord_js_1.ButtonBuilder().setCustomId(prevId).setLabel("Prev").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(disabled || !r.hasPrev), new discord_js_1.ButtonBuilder().setCustomId(nextId).setLabel("Next").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(disabled || !r.hasNext));
            }
            if (guildId && warnings.length > 0) {
                buttons.push(new discord_js_1.ButtonBuilder().setLabel("Member on Dashboard").setStyle(discord_js_1.ButtonStyle.Link).setURL((0, links_1.memberPageUrl)(guildId, target.id)).setEmoji("👤"));
            }
            const components = buttons.length > 0 ? [new discord_js_1.ActionRowBuilder().addComponents(buttons)] : [];
            return { embeds: [r.embed], components, allowedMentions: { parse: [] } };
        };
        const first = view(page);
        const response = await interaction.reply({
            ...first,
            withResponse: true,
            ...(ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}),
        });
        if (first.components.length === 0)
            return;
        const message = response.resource?.message;
        if (!message)
            return;
        const collector = message.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: PAGER_TIMEOUT_MS,
            filter: (i) => i.user.id === interaction.user.id && (i.customId === prevId || i.customId === nextId),
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("warnings", i, async () => {
            page = (0, casePaging_1.stepPage)(page, i.customId === nextId ? "next" : "prev", warnings.length, exports.WARNINGS_PER_PAGE);
            await i.update(view(page)).catch(() => null);
        }));
        collector.on("end", () => {
            interaction.editReply(view(page, true)).catch(() => null);
        });
    },
};
