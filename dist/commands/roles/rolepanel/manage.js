"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.panelChoice = panelChoice;
exports.panelLines = panelLines;
exports.panelAutocomplete = panelAutocomplete;
exports.listPanels = listPanels;
exports.deletePanel = deletePanel;
/** /rolepanel list and delete, plus the panel-ID autocomplete. */
const discord_js_1 = require("discord.js");
const rolePanelService_1 = require("../../../services/rolePanelService");
const autocomplete_1 = require("../../../utils/autocomplete");
const confirmation_1 = require("../../../utils/confirmation");
const listPager_1 = require("../../../utils/listPager");
const setupKit_1 = require("../../config/kit/setupKit");
/** Autocomplete entry: title, role count and age shown, ID sent. Pure. */
function panelChoice(p, now = Date.now()) {
    return {
        name: `${p.title} · ${p.roles.length} role(s)${p.createdAt ? ` · ${(0, autocomplete_1.shortAge)(p.createdAt, now)}` : ""} · ${p.id}`,
        value: p.id,
        keywords: p.roles.map(r => r.label).join(" "),
    };
}
/** One list entry per panel. Pure. */
function panelLines(panels) {
    return panels.map(p => {
        const extras = [
            p.panelStyle === "dropdown" ? "Dropdown" : "Buttons",
            p.mode === "exclusive" ? "pick one" : null,
            p.requiredRoleId ? `requires <@&${p.requiredRoleId}>` : null,
        ].filter(Boolean).join(" · ");
        const roles = p.roles.map(r => `<@&${r.roleId}>`).join(", ");
        return `**${p.title.slice(0, 100)}** · ID \`${p.id}\`\n> <#${p.channelId}> · ${extras}\n> ${roles.length > 300 ? `${p.roles.length} roles` : roles}`;
    });
}
async function panelAutocomplete(interaction) {
    if (!interaction.guildId || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageRoles)) {
        await interaction.respond([]).catch(() => null);
        return;
    }
    const focused = interaction.options.getFocused(true);
    if (focused.name !== "id") {
        await interaction.respond([]).catch(() => null);
        return;
    }
    const panels = await (0, rolePanelService_1.getRolePanels)(interaction.guildId);
    await interaction.respond((0, autocomplete_1.rankChoices)(panels.map(p => panelChoice(p)), String(focused.value ?? ""))).catch(() => null);
}
async function listPanels(interaction, guild) {
    if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageRoles)) {
        return (0, setupKit_1.replyError)(interaction, "❌ You need `Manage Roles` permission to view role panels.");
    }
    const panels = await (0, rolePanelService_1.getRolePanels)(guild.id);
    await (0, listPager_1.replyPagedList)(interaction, {
        title: `🎭 Active Role Panels (${panels.length})`,
        lines: panelLines(panels),
        empty: "ℹ️ No role panels in this server yet. Create one with `/rolepanel create`.",
        perPage: 6,
        color: 0x9B59B6,
        ephemeral: true,
        note: "Delete one with /rolepanel delete",
    });
}
async function deletePanel(interaction, guild) {
    if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageRoles)) {
        return (0, setupKit_1.replyError)(interaction, "❌ You need `Manage Roles` permission to delete role panels.");
    }
    const id = interaction.options.getString("id", true).trim();
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const panel = (await (0, rolePanelService_1.getRolePanels)(guild.id)).find(p => p.id === id);
    if (!panel) {
        await interaction.editReply({
            embeds: [new discord_js_1.EmbedBuilder().setColor(0xED4245).setTitle("❌ Panel Not Found")
                    .setDescription(`No panel with ID \`${id.slice(0, 40)}\`. Start typing in the \`id\` option to pick one, or run \`/rolepanel list\`.`)],
        });
        return;
    }
    const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
        content: `🗑️ Delete the role panel **${panel.title.slice(0, 100)}** in <#${panel.channelId}>? Its message is removed too; members keep the roles they already have.`,
        confirmLabel: "Delete panel",
    });
    if (answer !== "confirmed")
        return;
    const ok = await (0, rolePanelService_1.deleteRolePanel)(guild, id);
    await interaction.editReply({
        content: "",
        embeds: [ok
                ? new discord_js_1.EmbedBuilder().setColor(0x57F287).setTitle("🗑️ Role Panel Deleted").setDescription(`**${panel.title.slice(0, 100)}** and its message in <#${panel.channelId}> have been deleted.`).setTimestamp()
                : new discord_js_1.EmbedBuilder().setColor(0xED4245).setTitle("❌ Couldn't delete the panel").setDescription("It may have just been removed. Run `/rolepanel list` to check.")],
        components: ok ? [(0, setupKit_1.dashboardRow)(guild.id, "panels")] : [],
    });
}
