"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.clearWarningsBlock = clearWarningsBlock;
exports.clearedSummary = clearedSummary;
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const warnings_1 = require("../../services/warnings");
const logging_1 = require("../../services/logging");
const hierarchy_1 = require("../../permissions/hierarchy");
const moderationCases_1 = require("../../services/moderationCases");
const confirmation_1 = require("../../utils/confirmation");
const presets_1 = require("./lib/presets");
/**
 * Who may clear whose warnings. Members still in the server go through the
 * normal role check; a member who left has no roles, so their record can be
 * cleared by any moderator. Nobody clears their own.
 */
function clearWarningsBlock(input) {
    if (input.actorId === input.targetId)
        return "❌ You can't clear your own warnings. Ask another moderator.";
    if (input.targetInServer && !input.outranksTarget) {
        return "❌ You can't clear warnings for this member: their highest role is equal to or above yours.";
    }
    return null;
}
/**
 * Plain-text summary of what was cleared, for the case, the reply and the log.
 * When fewer records were deleted than were shown (another moderator removed
 * some meanwhile), it says so rather than over-reporting.
 */
function clearedSummary(counts, deleted) {
    const shown = (0, warnings_1.describeWarningRecords)(counts, false);
    return deleted >= counts.total ? shown : `${shown}; ${deleted} of ${counts.total} were still there to delete`;
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("clearwarnings")
        .setDescription("Delete all of a member's warnings for a fresh start, after a confirmation.")
        .addUserOption(opt => opt.setName("user").setDescription("The user whose warnings to clear").setRequired(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Why the warnings are cleared, for the case and mod log").setMaxLength(512).setAutocomplete(true).setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        await interaction.respond(focused.name === "reason" ? (0, presets_1.presetSuggestions)(String(focused.value ?? ""), presets_1.CLEARWARNINGS_REASON_PRESETS) : []);
    },
    execute: async (interaction) => {
        const target = interaction.options.getUser("user", true);
        const reason = interaction.options.getString("reason")?.trim() || "Warnings cleared by moderator.";
        const guildId = interaction.guildId;
        // The member, hierarchy and warning lookups can take longer than Discord's
        // 3-second window, so acknowledge first. The reply is ephemeral, and the
        // confirmation prompt edits it.
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        try {
            const inServer = Boolean(await interaction.guild?.members.fetch(target.id).catch(() => null));
            const outranksTarget = inServer
                ? await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id)
                : false;
            const blocked = clearWarningsBlock({ actorId: interaction.user.id, targetId: target.id, targetInServer: inServer, outranksTarget });
            if (blocked) {
                await interaction.editReply({ content: blocked });
                return;
            }
            // Everything that will be deleted, revoked records included, so the
            // prompt, the case and the deletion all describe the same set.
            const records = await (0, warnings_1.getWarningRecordsForUser)(guildId, target.id);
            const counts = (0, warnings_1.countWarningRecords)(records);
            if (counts.total === 0) {
                await interaction.editReply({ content: `✅ **${target.tag}** has no warnings to clear.` });
                return;
            }
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                content: `Clear ${(0, warnings_1.describeWarningRecords)(counts)} for **${target.tag}** (<@${target.id}>)?\n` +
                    "They are deleted for good and stop counting toward escalation and the trust score. A case is logged.",
                confirmLabel: `Clear ${counts.total} ${counts.revoked === 0 ? "warning(s)" : "record(s)"}`,
            });
            if (answer !== "confirmed")
                return;
            // Delete exactly the records shown, so a warning issued while the prompt
            // was open is not removed unseen.
            const deleted = await (0, warnings_1.deleteWarningsByIds)(guildId, target.id, records.map(r => String(r._id)));
            const summary = clearedSummary(counts, deleted);
            await (0, moderationCases_1.addModerationCase)({
                guildId,
                userId: target.id,
                moderatorId: interaction.user.id,
                action: "clearwarnings",
                reason,
                details: `Cleared ${summary}.`,
            });
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(0x57F287)
                .setTitle("✅ Warnings Cleared")
                .addFields({ name: "User", value: `${target.tag} (<@${target.id}>)` }, { name: "Cleared", value: summary }, { name: "Reason", value: reason }, { name: "Moderator", value: interaction.user.tag, inline: true })
                .setTimestamp();
            await interaction.editReply({ content: "", embeds: [embed] });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: "✅ Warnings Cleared",
                color: 0x57F287,
                description: `**User:** ${target.tag} (<@${target.id}>)\n**Cleared:** ${summary}\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}`,
            }, "modActions");
        }
        catch (err) {
            logger_1.logger.error(`Failed to clear warnings for user ${target.id} in guild ${guildId}`, err);
            const failure = { content: "❌ Something went wrong while clearing warnings. Check `/warnings` before trying again.", embeds: [], components: [] };
            if (interaction.replied || interaction.deferred)
                await interaction.editReply(failure).catch(() => null);
            else
                await interaction.reply({ ...failure, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
        }
    },
};
