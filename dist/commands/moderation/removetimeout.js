"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const safeText_1 = require("../../utils/safeText");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const logging_1 = require("../../services/logging");
const hierarchy_1 = require("../../permissions/hierarchy");
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const moderationCases_1 = require("../../services/moderationCases");
const modLogLinks_1 = require("../../services/modLogLinks");
const softFail_1 = require("../../utils/softFail");
const dmNotice_1 = require("../../services/dmNotice");
const presets_1 = require("./lib/presets");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("removetimeout")
        .setDescription("Lift a member's timeout early so they can talk again.")
        .addUserOption(opt => opt.setName("user").setDescription("The timed-out member").setRequired(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Why the timeout is lifted (suggestions as you type)").setMaxLength(512).setAutocomplete(true).setRequired(false))
        .addBooleanOption(opt => opt.setName("notify").setDescription("DM the member that they can talk again (default: no)").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        await interaction.respond(focused.name === "reason" ? (0, presets_1.presetSuggestions)(String(focused.value ?? ""), presets_1.UNTIMEOUT_REASON_PRESETS) : []);
    },
    execute: async (interaction) => {
        let target = interaction.options.getMember("user");
        if (!target) {
            const user = interaction.options.getUser("user");
            if (user && interaction.guild) {
                target = await interaction.guild.members.fetch(user.id).catch(() => null);
            }
        }
        const guildId = interaction.guildId;
        const reason = interaction.options.getString("reason")?.trim() || "Timeout removed by moderator.";
        const notify = interaction.options.getBoolean("notify") ?? false;
        if (!target) {
            return interaction.reply({ content: "❌ That member isn't in this server, so there is no timeout to remove.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // Cheapest and most common miss first: nothing to remove.
        if (!target.isCommunicationDisabled()) {
            return interaction.reply({ content: `ℹ️ **${target.user.tag}** is not timed out right now.`, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
        }
        const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id);
        if (!hierarchyOk) {
            return interaction.reply({
                content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "remove the timeout from", target.user.tag),
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        // Discord refuses to edit a member above Aegis's highest role: say so up front.
        if (!target.moderatable) {
            return interaction.reply({
                content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "remove the timeout from", target.user.tag),
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        const wasUntil = target.communicationDisabledUntil;
        await interaction.deferReply();
        try {
            await target.timeout(null, (0, safeText_1.auditReason)(`${reason} | Timeout removed by ${interaction.user.tag}`));
            const caseId = await (0, moderationCases_1.addModerationCase)({
                guildId,
                userId: target.id,
                moderatorId: interaction.user.id,
                action: "untimeout",
                reason,
                details: wasUntil ? `Was due to end ${wasUntil.toISOString()}` : undefined,
            });
            let delivered = false;
            if (notify) {
                delivered = (await target.user.send({
                    embeds: [new discord_js_1.EmbedBuilder()
                            .setColor(embedStyle_1.COLORS.ok)
                            .setTitle(`🔓 Your timeout in **${interaction.guild.name}** was lifted`)
                            .setDescription("You can send messages and join voice again.")
                            .addFields({ name: "📝 Reason", value: reason })
                            .setTimestamp()],
                }).catch((0, softFail_1.softFail)(`Untimeout notice DM to ${target.id}`, "debug"))) !== null;
            }
            const dm = (0, dmNotice_1.dmOutcome)(!notify, delivered);
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.ok)
                .setTitle("🔓 Timeout Removed")
                .setThumbnail(target.user.displayAvatarURL())
                .addFields({ name: "👤 Member", value: `${target.user.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, ...(wasUntil ? [{ name: "⏳ Was due to end", value: `<t:${Math.floor(wasUntil.getTime() / 1000)}:R>`, inline: true }] : []), { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "🔕 DM Sent", value: (0, dmNotice_1.dmSentLabel)(dm), inline: true })
                .setFooter((0, embedStyle_1.caseFooter)(caseId))
                .setTimestamp();
            await interaction.editReply({
                embeds: [embed],
                components: caseId ? [(0, modLogLinks_1.caseActionsRow)(guildId, target.id, caseId)] : [],
                allowedMentions: { parse: [] },
            });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: "✅ Timeout Removed",
                color: embedStyle_1.COLORS.ok,
                description: `**User:** ${target.user.tag} (<@${target.user.id}>)\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}\n**DM Sent:** ${(0, dmNotice_1.dmSentText)(dm)}`,
            }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
        }
        catch (err) {
            logger_1.logger.error(`Failed to remove timeout from user ${target.user.id} in guild ${guildId}`, err);
            await interaction.editReply("❌ Failed to remove the timeout. Check that I still have **Timeout Members** and that my role is above theirs.");
        }
    },
};
