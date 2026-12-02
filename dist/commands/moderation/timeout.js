"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.extendedTimeout = exports.resolveTimeoutSeconds = exports.MAX_TIMEOUT_SECONDS = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const logging_1 = require("../../services/logging");
const hierarchy_1 = require("../../permissions/hierarchy");
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const moderationCases_1 = require("../../services/moderationCases");
const moderationPresets_1 = require("../../utils/moderationPresets");
const moderationUndo_1 = require("../../services/moderationUndo");
const modLogLinks_1 = require("../../services/modLogLinks");
const moderationPresets_2 = require("../../utils/moderationPresets");
const duration_1 = require("../../utils/duration");
const safeText_1 = require("../../utils/safeText");
const logic_1 = require("./timeout/logic");
const softFail_1 = require("../../utils/softFail");
const dmNotice_1 = require("../../services/dmNotice");
const actions_1 = require("./timeout/actions");
const prompt_1 = require("./lib/prompt");
var logic_2 = require("./timeout/logic");
Object.defineProperty(exports, "MAX_TIMEOUT_SECONDS", { enumerable: true, get: function () { return logic_2.MAX_TIMEOUT_SECONDS; } });
Object.defineProperty(exports, "resolveTimeoutSeconds", { enumerable: true, get: function () { return logic_2.resolveTimeoutSeconds; } });
Object.defineProperty(exports, "extendedTimeout", { enumerable: true, get: function () { return logic_2.extendedTimeout; } });
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("timeout")
        .setDescription("Temporarily stop a member from chatting, reacting or joining voice (up to 28 days).")
        .addUserOption(opt => opt.setName("user").setDescription("The member to timeout").setRequired(true))
        .addIntegerOption(opt => opt
        .setName("duration")
        .setDescription("Timeout length preset (or type any length in custom_duration)")
        .setRequired(false)
        .addChoices(...logic_1.DURATION_CHOICES))
        .addStringOption(opt => opt
        .setName("preset")
        .setDescription("Common infraction reason preset")
        .setRequired(false)
        .addChoices({ name: "📢 Excessive Spamming / Chat Flooding", value: "Excessive Spamming / Chat Flooding" }, { name: "🤬 Harassment, Hate Speech, or Toxicity", value: "Harassment, Hate Speech, or Toxicity" }, { name: "🔞 Inappropriate / NSFW Behavior", value: "Inappropriate or NSFW Behavior" }, { name: "🛑 Argumentative / Refusing Staff Direction", value: "Argumentative / Refusing Staff Direction" }, { name: "🔗 Self-Promotion / Suspicious Links", value: "Unauthorized Self-Promotion" }))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason: pick a preset or type your own").setAutocomplete(true).setMaxLength(512).setRequired(false))
        .addBooleanOption(opt => opt.setName("silent").setDescription("Don't DM the member about the timeout (default: they get a DM)").setRequired(false))
        .addAttachmentOption(opt => opt.setName("proof").setDescription("Optional screenshot or proof, stored with the case").setRequired(false))
        .addStringOption(opt => opt.setName("custom_duration").setDescription("Any length up to 28 days, e.g. 90m, 1d 12h, 2 weeks (overrides duration)").setAutocomplete(true).setMaxLength(64).setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name === "custom_duration") {
            await interaction.respond((0, moderationPresets_2.buildDurationSuggestions)(String(focused.value ?? ""), logic_1.CUSTOM_DURATION_PRESETS, { minSeconds: 60, maxSeconds: logic_1.MAX_TIMEOUT_SECONDS }));
            return;
        }
        await (0, moderationPresets_1.handleReasonAutocomplete)(interaction);
    },
    execute: async (interaction) => {
        let target = interaction.options.getMember("user");
        if (!target) {
            const user = interaction.options.getUser("user");
            if (user && interaction.guild) {
                target = await interaction.guild.members.fetch(user.id).catch(() => null);
            }
        }
        const resolved = (0, logic_1.resolveTimeoutSeconds)(interaction.options.getInteger("duration"), interaction.options.getString("custom_duration"));
        if (!resolved.ok) {
            return interaction.reply({ content: resolved.error, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const durationSec = resolved.seconds;
        const durationMs = durationSec * 1000;
        const preset = interaction.options.getString("preset");
        const customReason = interaction.options.getString("reason");
        const reason = (0, moderationPresets_1.combineReason)(preset, customReason) ?? "No reason provided.";
        const proof = interaction.options.getAttachment("proof");
        const silent = interaction.options.getBoolean("silent") ?? false;
        const guildId = interaction.guildId;
        if (!target || typeof target === "string") {
            return interaction.reply({ content: "❌ Member not found in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.user.id) {
            return interaction.reply({ content: "❌ You cannot timeout yourself.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.client.user?.id) {
            return interaction.reply({ content: "❌ You cannot timeout me.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.guild?.ownerId) {
            return interaction.reply({ content: "❌ You cannot timeout the server owner.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (!target.moderatable) {
            return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "time out", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id);
        if (!hierarchyOk) {
            return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "time out", target.user.tag), flags: discord_js_1.MessageFlags.Ephemeral });
        }
        let until = new Date(Date.now() + durationMs);
        const durationLabel = logic_1.DURATION_CHOICES.some(c => c.value === durationSec) ? (0, logic_1.formatDuration)(durationSec) : (0, duration_1.formatDurationLong)(durationSec);
        const alreadyTimedOut = target.communicationDisabledUntil && target.communicationDisabledUntil > new Date();
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.warn)
            .setTitle("⚠️ Timeout Confirmation")
            .setThumbnail(target.user.displayAvatarURL())
            .setDescription(`You are about to **timeout** ${target.user.tag} for **${durationLabel}**.\n\n` +
            (alreadyTimedOut ? `> ⚠️ This member is already timed out — this will **extend or replace** the existing timeout.\n\n` : "") +
            `They will be unable to send messages, join voice channels, or add reactions until the timeout expires.`)
            .addFields({ name: "👤 Member", value: `${target.user.tag} (<@${target.user.id}>)`, inline: false }, { name: "⏳ Duration", value: `**${durationLabel}** (expires <t:${Math.floor(until.getTime() / 1000)}:R>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🔕 Silent", value: silent ? "Yes" : "No", inline: true }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
            .setFooter((0, embedStyle_1.confirmFooter)())
            .setTimestamp();
        const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("timeout_confirm")
            .setLabel("Apply Timeout")
            .setStyle(discord_js_1.ButtonStyle.Danger)
            .setEmoji("⏱️"), new discord_js_1.ButtonBuilder()
            .setCustomId("timeout_cancel")
            .setLabel("Cancel")
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("✖️"));
        const prompt = await (0, prompt_1.replyEphemeralPrompt)(interaction, { embeds: [confirmEmbed], components: [confirmRow] });
        const collector = prompt.createMessageComponentCollector({
            componentType: discord_js_1.ComponentType.Button,
            time: 30_000,
            filter: (i) => i.user.id === interaction.user.id,
            max: 1,
        });
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("timeout", i, async () => {
            if (i.customId === "timeout_cancel") {
                await i.update({ content: "❌ Timeout cancelled.", embeds: [], components: [] });
                return;
            }
            await i.deferUpdate();
            try {
                // Roles can change during the 30-second confirmation: check again.
                const stillOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id);
                const fresh = await interaction.guild.members.fetch(target.id).catch(() => null);
                if (!stillOk || !fresh || !fresh.moderatable) {
                    await i.editReply({ content: !fresh ? "❌ That member left the server while you were confirming. Nothing was done." : "❌ The member's roles changed while you were confirming, and they can no longer be timed out. Nothing was done.", embeds: [], components: [] });
                    return;
                }
                await fresh.timeout(durationMs, (0, safeText_1.auditReason)(`${reason} | By ${interaction.user.tag}`));
                // The timeout runs from now, not from when the command was typed.
                until = new Date(Date.now() + durationMs);
                const appliedAt = Date.now();
                const caseId = await (0, moderationCases_1.addModerationCase)({
                    guildId,
                    userId: target.id,
                    moderatorId: interaction.user.id,
                    action: "timeout",
                    reason,
                    details: `Duration: ${durationLabel} | Until ${until.toISOString()}`,
                    proofUrl: proof?.url ?? null,
                    targetTag: target.user.tag,
                    modTag: interaction.user.tag,
                    durationMs,
                });
                let delivered = false;
                if (!silent) {
                    const dmEmbed = new discord_js_1.EmbedBuilder()
                        .setColor(embedStyle_1.COLORS.warn)
                        .setTitle(`⏱️ You have been timed out in **${interaction.guild.name}**`)
                        .addFields({ name: "📝 Reason", value: reason, inline: false }, { name: "⏳ Duration", value: durationLabel, inline: true }, { name: "🔓 Expires", value: `<t:${Math.floor(until.getTime() / 1000)}:R>`, inline: true })
                        .setFooter((0, embedStyle_1.noticeFooter)("Please review the server rules to avoid further action"))
                        .setTimestamp();
                    delivered = (await target.user.send({ embeds: [dmEmbed] }).catch((0, softFail_1.softFail)(`Timeout notice DM to ${target.id}`, "debug"))) !== null;
                }
                const resultEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.warn)
                    .setTitle("⏱️ Member Timed Out")
                    .setThumbnail(target.user.displayAvatarURL())
                    .addFields({ name: "👤 Member", value: `${target.user.tag} (<@${target.user.id}>)`, inline: false }, { name: "⏳ Duration", value: `**${durationLabel}** (expires <t:${Math.floor(until.getTime() / 1000)}:R>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "🔕 DM Sent", value: (0, dmNotice_1.dmSentLabel)((0, dmNotice_1.dmOutcome)(silent, delivered)), inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
                    .setFooter((0, embedStyle_1.caseFooter)(caseId))
                    .setTimestamp();
                const actionRow = new discord_js_1.ActionRowBuilder().addComponents((0, moderationUndo_1.buildUndoButton)(`timeout_undo_${target.id}`), new discord_js_1.ButtonBuilder()
                    .setCustomId(`timeout_extend_${target.id}`)
                    .setLabel("Extend (+1h)")
                    .setStyle(discord_js_1.ButtonStyle.Secondary)
                    .setEmoji("⏩"), new discord_js_1.ButtonBuilder()
                    .setCustomId(`timeout_cases_${target.id}`)
                    .setLabel("Case History")
                    .setStyle(discord_js_1.ButtonStyle.Primary)
                    .setEmoji("📜"), ...(caseId ? [(0, modLogLinks_1.caseLinkButton)(guildId, caseId)] : []));
                const resultMsg = await i.editReply({ content: null, embeds: [resultEmbed], components: [actionRow] });
                await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                    title: "⏱️ Member Timed Out",
                    color: embedStyle_1.COLORS.warn,
                    description: `**User:** ${target.user.tag} (<@${target.user.id}>)\n**Duration:** ${durationLabel}\n**Until:** <t:${Math.floor(until.getTime() / 1000)}:R>\n**Reason:** ${reason}\n**Moderator:** ${interaction.user.tag}${proof ? `\n**Proof:** ${proof.url}` : ""}`,
                }, "modActions", [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)]);
                (0, actions_1.attachTimeoutActions)({ interaction, resultMsg, target, guildId, caseId, appliedAt, resultEmbed });
            }
            catch (err) {
                logger_1.logger.error(`Failed to timeout user ${target.user.id} in guild ${guildId}`, err);
                await i.editReply({ content: "❌ Failed to timeout the member. Check my permissions.", embeds: [], components: [] });
            }
        }));
        collector.on("end", async (_, stopReason) => {
            if (stopReason === "time") {
                await interaction.editReply({ content: "⏰ Timeout confirmation timed out.", embeds: [], components: [] }).catch(() => null);
            }
        });
    },
};
exports.default = exports.command;
