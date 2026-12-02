"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const collectorGuard_1 = require("../../utils/collectorGuard");
const safeText_1 = require("../../utils/safeText");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const modal_1 = require("../../utils/modal");
const moderationPresets_1 = require("../../utils/moderationPresets");
const logging_1 = require("../../services/logging");
const hierarchy_1 = require("../../permissions/hierarchy");
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const moderationCases_1 = require("../../services/moderationCases");
const modLogLinks_1 = require("../../services/modLogLinks");
const softFail_1 = require("../../utils/softFail");
const dmNotice_1 = require("../../services/dmNotice");
const prompt_1 = require("./lib/prompt");
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("kick")
        .setDescription("Remove a member from the server (they can rejoin with an invite), after a confirmation.")
        .addUserOption(opt => opt.setName("user").setDescription("The member to kick").setRequired(true))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for the kick (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true))
        .addBooleanOption(opt => opt.setName("silent").setDescription("Don't DM the member about the kick (default: they get a DM)").setRequired(false))
        .addAttachmentOption(opt => opt.setName("proof").setDescription("Optional screenshot or proof, stored with the case").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.KickMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.KickMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.KickMembers],
    // Same reason suggestions as /warn, /timeout and /ban.
    autocomplete: moderationPresets_1.handleReasonAutocomplete,
    execute: async (interaction) => {
        let target = interaction.options.getMember("user");
        if (!target) {
            const user = interaction.options.getUser("user");
            if (user && interaction.guild) {
                target = await interaction.guild.members.fetch(user.id).catch(() => null);
            }
        }
        const reason = interaction.options.getString("reason")?.trim() || "No reason provided.";
        const proof = interaction.options.getAttachment("proof");
        const silent = interaction.options.getBoolean("silent") ?? false;
        const guildId = interaction.guildId;
        if (!target || typeof target === "string") {
            return interaction.reply({ content: "❌ Member not found in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.user.id) {
            return interaction.reply({ content: "❌ You cannot kick yourself.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.client.user?.id) {
            return interaction.reply({ content: "❌ You cannot kick me.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.guild?.ownerId) {
            return interaction.reply({ content: "❌ You cannot kick the server owner.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (!target.kickable) {
            return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "kick", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const [hierarchyOk, botHierarchyOk] = await Promise.all([
            (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
            (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
        ]);
        if (!hierarchyOk) {
            return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "kick", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (!botHierarchyOk) {
            return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "kick", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.caution)
            .setTitle("⚠️ Kick Confirmation")
            .setThumbnail(target.user.displayAvatarURL())
            .setDescription(`You are about to **kick** ${target.user.tag} from this server.\n\nThey will be able to rejoin with an invite link.`)
            .addFields({ name: "👤 Member", value: `${target.user.tag} (<@${target.user.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🔕 Silent", value: silent ? "Yes — no DM will be sent" : "No — member will be notified by DM", inline: true }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
            .setFooter((0, embedStyle_1.confirmFooter)())
            .setTimestamp();
        const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("kick_confirm")
            .setLabel("Kick Member")
            .setStyle(discord_js_1.ButtonStyle.Danger)
            .setEmoji("👢"), new discord_js_1.ButtonBuilder()
            .setCustomId("kick_edit_reason")
            .setLabel("Edit Reason")
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("✏️"), new discord_js_1.ButtonBuilder()
            .setCustomId("kick_cancel")
            .setLabel("Cancel")
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("✖️"));
        const prompt = await (0, prompt_1.replyEphemeralPrompt)(interaction, { embeds: [confirmEmbed], components: [confirmRow] });
        let finalReason = reason;
        let handled = false;
        const collector = prompt.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 30_000,
            filter: (i) => i.user.id === interaction.user.id,
            max: 5,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("kick", i, async () => {
            if (handled)
                return;
            if (i.customId === "kick_cancel") {
                handled = true;
                collector.stop("cancelled");
                await i.update({ content: "❌ Kick cancelled.", embeds: [], components: [] }).catch(() => null);
                return;
            }
            if (i.customId === "kick_edit_reason") {
                const modal = new discord_js_1.ModalBuilder()
                    .setCustomId((0, modal_1.scopedModalId)("kick_reason_modal", i.id))
                    .setTitle("Edit Kick Reason");
                const reasonInput = new discord_js_1.TextInputBuilder()
                    .setCustomId("kick_reason_input")
                    .setLabel("New reason")
                    .setStyle(discord_js_1.TextInputStyle.Paragraph)
                    .setMaxLength(512)
                    .setRequired(true)
                    .setValue(finalReason);
                modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(reasonInput));
                await i.showModal(modal);
                const modalResponse = await i.awaitModalSubmit({ time: 60_000, filter: (m) => m.user.id === interaction.user.id && m.customId === (0, modal_1.scopedModalId)("kick_reason_modal", i.id) }).catch(() => null);
                if (modalResponse && !handled) {
                    finalReason = modalResponse.fields.getTextInputValue("kick_reason_input");
                    const updatedEmbed = discord_js_1.EmbedBuilder.from(confirmEmbed).spliceFields(1, 1, { name: "📝 Reason", value: finalReason, inline: false });
                    await modalResponse.deferUpdate().catch(() => null);
                    await interaction.editReply({ embeds: [updatedEmbed], components: [confirmRow] }).catch(() => null);
                }
                return;
            }
            if (i.customId === "kick_confirm") {
                handled = true;
                collector.stop("confirmed");
                await i.deferUpdate().catch(() => null);
                try {
                    // The member may have left, or roles changed, during the prompt. Check
                    // before the DM so nobody is told they were kicked when they weren't.
                    const fresh = await interaction.guild.members.fetch(target.id).catch(() => null);
                    if (!fresh) {
                        await i.editReply({ content: `ℹ️ ${target.user.tag} left the server while you were confirming. Nothing was done.`, embeds: [], components: [] }).catch(() => null);
                        return;
                    }
                    const [stillOk, botStillOk] = await Promise.all([
                        (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
                        (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
                    ]);
                    if (!stillOk || !botStillOk || !fresh.kickable) {
                        await i.editReply({ content: `❌ ${stillOk ? "I" : "You"} can no longer kick this member: their roles changed while you were confirming. Nothing was done.`, embeds: [], components: [] }).catch(() => null);
                        return;
                    }
                    // DM before kicking so message can still be delivered
                    let notice = null;
                    if (!silent) {
                        const dmEmbed = new discord_js_1.EmbedBuilder()
                            .setColor(embedStyle_1.COLORS.caution)
                            .setTitle(`👢 You have been kicked from **${interaction.guild.name}**`)
                            .addFields({ name: "📝 Reason", value: finalReason }, { name: "ℹ️ Note", value: "You may rejoin using an invite link." })
                            .setFooter((0, embedStyle_1.noticeFooter)())
                            .setTimestamp();
                        notice = await target.user.send({ embeds: [dmEmbed] }).catch((0, softFail_1.softFail)(`Kick notice DM to ${target.id}`, "debug"));
                    }
                    const delivered = notice !== null;
                    const dm = (0, dmNotice_1.dmOutcome)(silent, delivered);
                    await (0, dmNotice_1.actAfterNotice)(notice, () => fresh.kick((0, safeText_1.auditReason)(`${finalReason} | Kicked by ${interaction.user.tag}`)));
                    const caseId = await (0, moderationCases_1.addModerationCase)({
                        guildId,
                        userId: target.id,
                        moderatorId: interaction.user.id,
                        action: "kick",
                        reason: finalReason,
                        details: `Silent: ${silent}`,
                        proofUrl: proof?.url ?? null,
                        targetTag: target.user.tag,
                        modTag: interaction.user.tag,
                    });
                    const resultEmbed = new discord_js_1.EmbedBuilder()
                        .setColor(embedStyle_1.COLORS.caution)
                        .setTitle("👢 Member Kicked")
                        .setThumbnail(target.user.displayAvatarURL())
                        .addFields({ name: "👤 Member", value: `${target.user.tag} (<@${target.user.id}>)`, inline: false }, { name: "📝 Reason", value: finalReason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "🔕 DM Sent", value: (0, dmNotice_1.dmSentLabel)(dm), inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
                        .setFooter((0, embedStyle_1.caseFooter)(caseId))
                        .setTimestamp();
                    await i.editReply({
                        content: null,
                        embeds: [resultEmbed],
                        components: caseId ? [(0, modLogLinks_1.caseActionsRow)(guildId, target.id, caseId)] : [],
                    }).catch(() => null);
                    await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                        title: "👢 Member Kicked",
                        color: embedStyle_1.COLORS.caution,
                        description: `**User:** ${target.user.tag} (<@${target.user.id}>)\n**Reason:** ${finalReason}\n**Moderator:** ${interaction.user.tag}\n**DM Sent:** ${(0, dmNotice_1.dmSentText)(dm)}${proof ? `\n**Proof:** ${proof.url}` : ""}`,
                    }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
                }
                catch (err) {
                    logger_1.logger.error(`Failed to kick user ${target.user.id} in guild ${guildId}`, err);
                    await i.editReply({ content: "❌ Failed to kick the member. Check my permissions and role hierarchy.", embeds: [], components: [] }).catch(() => null);
                }
            }
        }));
        collector.on("end", async (_, stopReason) => {
            if (stopReason === "time") {
                await interaction.editReply({ content: "⏰ Kick confirmation timed out.", embeds: [], components: [] }).catch(() => null);
            }
        });
    },
};
exports.default = exports.command;
