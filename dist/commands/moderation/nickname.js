"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.nicknamePlan = nicknamePlan;
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const discord_js_1 = require("discord.js");
const hierarchy_1 = require("../../permissions/hierarchy");
const safeText_1 = require("../../utils/safeText");
const logging_1 = require("../../services/logging");
const logger_1 = require("../../utils/logger");
const quickUndo_1 = require("../../utils/quickUndo");
/** What a nickname change would do, or why it can't happen. Pure; unit-tested. */
function nicknamePlan(input) {
    if (input.targetId === input.ownerId)
        return { ok: false, error: "Discord doesn't let bots rename the server owner." };
    const next = input.requested && input.requested.trim() ? input.requested.trim() : null;
    if (next !== null && next.length > 32)
        return { ok: false, error: "Nicknames can be at most 32 characters." };
    return { ok: true, changed: (input.current ?? null) !== next };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("nickname")
        .setDescription("Set or clear a member's server nickname.")
        .addUserOption((option) => option.setName("user").setDescription("The member to rename").setRequired(true))
        .addStringOption((option) => option
        .setName("name")
        .setDescription("New nickname; leave empty to clear")
        .setRequired(false)
        .setMaxLength(32))
        .addStringOption((option) => option.setName("reason").setDescription("Why (shown in the audit log and mod log)").setRequired(false).setMaxLength(256))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ManageNicknames),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ManageNicknames],
    botPermissions: [discord_js_1.PermissionFlagsBits.ManageNicknames],
    execute: async (interaction) => {
        let target = interaction.options.getMember("user");
        if (!target) {
            const user = interaction.options.getUser("user");
            if (user && interaction.guild) {
                target = await interaction.guild.members.fetch(user.id).catch(() => null);
            }
        }
        const name = interaction.options.getString("name")?.trim() || null;
        const reason = interaction.options.getString("reason")?.trim() || null;
        const guildId = interaction.guildId;
        if (!target || typeof target === "string") {
            await interaction.reply({ content: "❌ That user is not a member of this server.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const plan = nicknamePlan({ targetId: target.id, ownerId: interaction.guild?.ownerId ?? null, botId: interaction.client.user?.id ?? null, current: target.nickname ?? null, requested: name });
        if (!plan.ok) {
            await interaction.reply({ content: `❌ ${plan.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (!plan.changed) {
            await interaction.reply({ content: name ? `ℹ️ **${(0, discord_js_1.escapeMarkdown)(target.user.tag)}** is already called **${(0, discord_js_1.escapeMarkdown)(name)}**; nothing changed.` : `ℹ️ **${(0, discord_js_1.escapeMarkdown)(target.user.tag)}** has no nickname to clear.`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const previous = target.nickname ?? null;
        const [moderatorAllowed, botAllowed] = await Promise.all([
            (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
            (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
        ]);
        if (!moderatorAllowed) {
            await interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "rename", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        if (!botAllowed || !target.manageable) {
            await interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "rename", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply();
        try {
            await target.setNickname(name, (0, safeText_1.auditReason)(`Changed by ${interaction.user.tag}${reason ? `: ${reason}` : ""}`));
        }
        catch (err) {
            logger_1.logger.warn(`Failed to set nickname for ${target.id} in guild ${guildId}:`, err);
            await interaction.editReply({
                content: "❌ I could not update that nickname. Check that I have **Manage Nicknames** and a role above theirs.",
            });
            return;
        }
        const tag = (0, discord_js_1.escapeMarkdown)(target.user.tag);
        const from = previous ? (0, discord_js_1.escapeMarkdown)(previous) : "(none)";
        // Nicknames are user text: never let one ping anyone.
        const undoId = (0, quickUndo_1.quickUndoId)(interaction.id);
        const sent = await interaction.editReply({
            content: name ? `✅ Renamed **${tag}**: ${from} → **${(0, discord_js_1.escapeMarkdown)(name)}**.` : `✅ Cleared **${tag}**'s nickname (was ${from}).`,
            allowedMentions: { parse: [] },
            components: [(0, quickUndo_1.quickUndoRow)(undoId)],
        });
        (0, quickUndo_1.offerQuickUndo)(interaction, {
            message: sent, customId: undoId, actionAtMs: Date.now(),
            undo: async () => {
                // Same checks as the rename itself, run again: roles may have changed in the last minute.
                const member = await interaction.guild?.members.fetch(target.id).catch(() => null);
                const still = member && await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id) && await (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id);
                if (!member || !still || !member.manageable)
                    return { ok: false, message: "❌ I can't change that nickname back any more (role hierarchy changed or they left)." };
                await member.setNickname(previous, (0, safeText_1.auditReason)(`Undo by ${interaction.user.tag}`));
                await (0, logging_1.sendGuildLog)(interaction.client, guildId, { title: "↩️ Nickname Change Undone", color: 0x99aab5, description: `**User:** ${tag} (<@${target.id}>)\n**Restored:** ${from}\n**Moderator:** ${(0, discord_js_1.escapeMarkdown)(interaction.user.tag)}` }, "modActions");
                return { ok: true, message: `↩️ Restored **${tag}**'s nickname to ${from}.` };
            },
        });
        await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
            title: "✏️ Nickname Changed",
            color: 0x5865f2,
            description: `**User:** ${tag} (<@${target.id}>)\n**Before:** ${from}\n**After:** ${name ? (0, discord_js_1.escapeMarkdown)(name) : "Cleared"}\n**Moderator:** ${(0, discord_js_1.escapeMarkdown)(interaction.user.tag)}${reason ? `\n**Reason:** ${(0, discord_js_1.escapeMarkdown)(reason)}` : ""}`,
        }, "modActions");
    },
};
