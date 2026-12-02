"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.parseBanDuration = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const banOnce_1 = require("../../services/banOnce");
const collectorGuard_1 = require("../../utils/collectorGuard");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const hierarchy_1 = require("../../permissions/hierarchy");
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const logging_1 = require("../../services/logging");
const moderationCases_1 = require("../../services/moderationCases");
const moderationPresets_1 = require("../../utils/moderationPresets");
const moderationUndo_1 = require("../../services/moderationUndo");
const modLogLinks_1 = require("../../services/modLogLinks");
const mongo_1 = require("../../database/mongo");
const moderationPresets_2 = require("../../utils/moderationPresets");
const duration_1 = require("../../utils/duration");
const safeText_1 = require("../../utils/safeText");
const timedActions_1 = require("../../services/timedActions");
const node_crypto_1 = require("node:crypto");
const tempBan_1 = require("../../services/tempBan");
const logic_1 = require("./ban/logic");
const notices_1 = require("./ban/notices");
const prompt_1 = require("./lib/prompt");
const dmNotice_1 = require("../../services/dmNotice");
var logic_2 = require("./ban/logic");
Object.defineProperty(exports, "parseBanDuration", { enumerable: true, get: function () { return logic_2.parseBanDuration; } });
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("ban")
        .setDescription("Ban a member or any user by ID, permanently or for a set time, after a confirmation.")
        .addUserOption(opt => opt.setName("user").setDescription("The member (or user ID) to ban; they don't need to be in the server").setRequired(true))
        .addStringOption(opt => opt
        .setName("preset")
        .setDescription("Common ban reason preset (combined with reason if you give both)")
        .setRequired(false)
        .addChoices({ name: "🚨 Severe Harassment / Hate Speech", value: "Severe Harassment / Hate Speech" }, { name: "🤖 Compromised Account / Raid Bot", value: "Compromised Account / Raid Bot" }, { name: "🔞 Malicious, Illegal, or NSFW Content", value: "Malicious, Illegal, or NSFW Content" }, { name: "💣 Mass Spam / Malicious Links", value: "Mass Spam / Malicious Links" }, { name: "🛑 Multiple Prior Infractions / Rule Evasion", value: "Multiple Prior Infractions / Rule Evasion" }))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason: pick a preset or type your own").setAutocomplete(true).setMaxLength(512).setRequired(false))
        .addIntegerOption(opt => opt
        .setName("delete_messages")
        .setDescription("Delete messages from this many days (0–7)")
        .setMinValue(0)
        .setMaxValue(7)
        .setRequired(false))
        .addBooleanOption(opt => opt.setName("silent").setDescription("Send the user no DMs (no ban notice, no appeal code)").setRequired(false))
        .addAttachmentOption(opt => opt.setName("proof").setDescription("Optional screenshot or proof, stored with the case").setRequired(false))
        .addStringOption(opt => opt.setName("duration").setDescription("Temporary ban length, e.g. 12h, 7d, 2 weeks (empty = permanent)").setAutocomplete(true).setMaxLength(64).setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.BanMembers),
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    botPermissions: [discord_js_1.PermissionFlagsBits.BanMembers],
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name === "duration") {
            await interaction.respond((0, moderationPresets_2.buildDurationSuggestions)(String(focused.value ?? ""), logic_1.TEMP_BAN_PRESETS, { minSeconds: timedActions_1.TEMP_BAN_MIN_SECONDS, maxSeconds: timedActions_1.TEMP_BAN_MAX_SECONDS }));
            return;
        }
        await (0, moderationPresets_1.handleReasonAutocomplete)(interaction);
    },
    execute: async (interaction) => {
        const target = interaction.options.getUser("user", true);
        const preset = interaction.options.getString("preset");
        const customReason = interaction.options.getString("reason");
        const deleteDays = interaction.options.getInteger("delete_messages") ?? 0;
        const silent = interaction.options.getBoolean("silent") ?? false;
        const proof = interaction.options.getAttachment("proof");
        const guildId = interaction.guildId;
        const reason = (0, moderationPresets_1.combineReason)(preset, customReason) ?? "No reason provided.";
        const parsedDuration = (0, logic_1.parseBanDuration)(interaction.options.getString("duration"));
        if (!parsedDuration.ok) {
            return interaction.reply({ content: parsedDuration.error, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const durationSeconds = parsedDuration.seconds;
        const durationLabel = durationSeconds ? (0, duration_1.formatDurationLong)(durationSeconds) : "Permanent";
        if (target.id === interaction.user.id) {
            return interaction.reply({ content: "❌ You cannot ban yourself.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.client.user?.id) {
            return interaction.reply({ content: "❌ You cannot ban me.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.guild?.ownerId) {
            return interaction.reply({ content: "❌ You cannot ban the server owner.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const existingBan = await interaction.guild.bans.fetch(target.id).catch(() => null);
        if (existingBan) {
            return interaction.reply({
                content: `ℹ️ ${target.tag} is already banned${existingBan.reason ? ` (reason: ${existingBan.reason.slice(0, 200)})` : ""}. Use \`/unban\` first if you want to change the ban.`,
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        const member = await interaction.guild.members.fetch(target.id).catch(() => null);
        if (member) {
            const [hierarchyOk, botHierarchyOk] = await Promise.all([
                (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
                (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
            ]);
            if (!hierarchyOk) {
                return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "ban", target.tag), flags: discord_js_1.MessageFlags.Ephemeral });
            }
            if (!botHierarchyOk) {
                return interaction.reply({ content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "bot", interaction.client.user.id, target.id, "ban", target.tag), flags: discord_js_1.MessageFlags.Ephemeral });
            }
        }
        const accountCreated = `<t:${Math.floor(target.createdTimestamp / 1000)}:R>`;
        const joinedServer = member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : "Not in server";
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.danger)
            .setTitle("⚠️ Ban Confirmation Required")
            .setThumbnail(target.displayAvatarURL())
            .setDescription(durationSeconds
            ? `You are about to **ban ${target.tag} for ${durationLabel}**. Aegis lifts the ban automatically when it runs out.`
            : `You are about to **permanently ban** ${target.tag} from this server.\n\nThis action will be logged and cannot be undone without manually unbanning.`)
            .addFields({ name: "👤 User", value: `${target.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "📅 Account Age", value: accountCreated, inline: true }, { name: "📥 Joined Server", value: joinedServer, inline: true }, { name: "⏳ Length", value: durationSeconds ? `${durationLabel} (until <t:${Math.floor((Date.now() + durationSeconds * 1000) / 1000)}:f>)` : "Permanent", inline: true }, { name: "🗑️ Msg Deletion", value: `${deleteDays} day(s)`, inline: true }, { name: "🔕 Silent", value: silent ? "Yes — no DMs at all" : "No", inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
            .setFooter((0, embedStyle_1.confirmFooter)())
            .setTimestamp();
        const confirmRow = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("ban_confirm")
            .setLabel("Confirm Ban")
            .setStyle(discord_js_1.ButtonStyle.Danger)
            .setEmoji("🔨"), new discord_js_1.ButtonBuilder()
            .setCustomId("ban_cancel")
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
        collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("ban", i, async () => {
            if (i.customId === "ban_cancel") {
                await i.update({ content: "❌ Ban cancelled.", embeds: [], components: [] }).catch(() => null);
                return;
            }
            await i.deferUpdate().catch(() => null);
            try {
                const guild = interaction.guild;
                // Roles can change during the 30-second confirmation: check again.
                const current = await guild.members.fetch(target.id).catch(() => null);
                if (current) {
                    const [stillOk, botStillOk] = await Promise.all([
                        (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id),
                        (0, hierarchy_1.isBotHierarchyValid)(interaction.client, guildId, target.id),
                    ]);
                    if (!stillOk || !botStillOk) {
                        await i.editReply({ content: `❌ ${stillOk ? "I" : "You"} can no longer ban this member: their roles changed while you were confirming. Nothing was done.`, embeds: [], components: [] }).catch(() => null);
                        return;
                    }
                }
                // A temporary ban carries a marker at the start of its reason (kept by
                // the 512-character trim), so the timed unban only lifts this ban.
                const banRef = durationSeconds ? (0, node_crypto_1.randomBytes)(4).toString("hex") : null;
                // Another moderator may have banned them while this prompt was open, or
                // be confirming right now: banning again would add a second case and a
                // second appeal code, so banOnce checks and bans under one lock.
                const banned = await (0, banOnce_1.banOnce)(guild, target.id, async () => {
                    // DM the user before banning (so the message can still be delivered).
                    let notice = null;
                    if (!silent && member) {
                        const temp = durationSeconds ? { label: durationLabel, endsAtMs: Date.now() + durationSeconds * 1000 } : null;
                        notice = await (0, notices_1.sendBanNotice)(target, (0, notices_1.banNoticeEmbed)(guild.name, reason, temp));
                    }
                    await (0, dmNotice_1.actAfterNotice)(notice, () => guild.members.ban(target.id, {
                        // Discord rejects audit-log reasons over 512 characters.
                        reason: (0, safeText_1.auditReason)(`${banRef ? `${(0, timedActions_1.tempBanMarker)(banRef)} ${durationLabel}: ` : ""}${reason} | Banned by ${interaction.user.tag}`),
                        deleteMessageSeconds: deleteDays * 86400,
                    }));
                    return notice !== null;
                });
                if (!banned.ok) {
                    await i.editReply({ content: `ℹ️ ${target.tag} was banned by someone else while you were confirming. Nothing more was done.`, embeds: [], components: [] }).catch(() => null);
                    return;
                }
                const noticeDelivered = banned.value;
                // This ban replaces any earlier temporary one.
                await (0, tempBan_1.clearTimedUnbans)(guildId, target.id).catch(err => logger_1.logger.warn(`Could not clear old timed unban for ${target.id}`, err));
                const bannedAt = Date.now();
                const caseId = await (0, moderationCases_1.addModerationCase)({
                    guildId,
                    userId: target.id,
                    moderatorId: interaction.user.id,
                    action: "ban",
                    reason,
                    details: `Deleted messages: ${deleteDays} day(s)${durationSeconds ? ` | Temporary: ${durationLabel}` : ""}`,
                    proofUrl: proof?.url ?? null,
                    targetTag: target.tag,
                    modTag: interaction.user.tag,
                    durationMs: durationSeconds ? durationSeconds * 1000 : undefined,
                });
                let unbanScheduled = false;
                if (durationSeconds) {
                    try {
                        await (0, tempBan_1.scheduleTimedUnban)(interaction.client, {
                            guildId,
                            channelId: interaction.channelId,
                            userId: target.id,
                            executeAt: new Date(bannedAt + durationSeconds * 1000),
                            payload: { moderatorId: interaction.user.id, moderatorTag: interaction.user.tag, caseId, durationSeconds, banRef },
                        });
                        unbanScheduled = true;
                    }
                    catch (scheduleErr) {
                        logger_1.logger.error(`Could not schedule the automatic unban for ${target.id} in ${guildId}`, scheduleErr);
                    }
                }
                // Auto-generate the ban appeal record and DM the user their appeal code
                // (`silent` means no DMs at all; the code is still shown to the moderator).
                const { appealCode, appealDelivered } = await (0, notices_1.issueAppealCode)({ guild, target, moderatorId: interaction.user.id, reason, silent });
                const resultEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.danger)
                    .setTitle("🔨 Member Banned")
                    .setThumbnail(target.displayAvatarURL())
                    .addFields({ name: "👤 User", value: `${target.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "🛡️ Moderator", value: interaction.user.tag, inline: true }, { name: "🗑️ Msg Deletion", value: `${deleteDays} day(s)`, inline: true }, { name: "🔕 DM Sent", value: !silent && !member ? "❌ No (not in the server)" : (0, dmNotice_1.dmSentLabel)((0, dmNotice_1.dmOutcome)(silent, noticeDelivered)), inline: true }, { name: "⏳ Length", value: durationSeconds ? (unbanScheduled ? `${durationLabel} — unbans <t:${Math.floor((bannedAt + durationSeconds * 1000) / 1000)}:R>` : `${durationLabel} — ⚠️ the automatic unban could not be scheduled; unban by hand`) : "Permanent", inline: true }, ...(appealCode ? [{ name: "📋 Appeal Code", value: (0, notices_1.appealFieldText)(appealCode, silent, appealDelivered), inline: false }] : []), ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
                    .setFooter((0, embedStyle_1.caseFooter)(caseId))
                    .setTimestamp();
                const postBanRow = new discord_js_1.ActionRowBuilder().addComponents((0, moderationUndo_1.buildUndoButton)(`ban_undo_${target.id}`), ...(caseId ? [(0, modLogLinks_1.caseLinkButton)(guildId, caseId)] : []));
                const banMsg = await i.editReply({ content: null, embeds: [resultEmbed], components: [postBanRow] }).catch(() => null);
                await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                    title: "🔨 Member Banned",
                    color: embedStyle_1.COLORS.danger,
                    description: `**User:** ${target.tag} (<@${target.id}>)\n**Reason:** ${reason}\n**Length:** ${durationLabel}\n**Moderator:** ${interaction.user.tag}\n**Msg Deletion:** ${deleteDays}d${proof ? `\n**Proof:** ${proof.url}` : ""}`,
                }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
                if (banMsg) {
                    const postCollector = banMsg.createMessageComponentCollector({
                        componentType: discord_js_1.ComponentType.Button,
                        time: moderationUndo_1.UNDO_WINDOW_MS,
                    });
                    postCollector.on("collect", (bi) => (0, collectorGuard_1.guardCollect)("ban-undo", bi, async () => {
                        if (bi.customId !== `ban_undo_${target.id}`)
                            return;
                        if (!(0, moderationUndo_1.canPressUndo)("ban", bi.memberPermissions)) {
                            await bi.reply({ content: "❌ You need `Ban Members` to undo a ban.", flags: discord_js_1.MessageFlags.Ephemeral });
                            return;
                        }
                        if (!(0, moderationUndo_1.isUndoWindowOpen)(bannedAt, Date.now())) {
                            await bi.reply({ content: "⏱️ The 5-minute undo window has passed. Use `/unban` instead.", flags: discord_js_1.MessageFlags.Ephemeral });
                            return;
                        }
                        await bi.deferUpdate();
                        try {
                            await guild.members.unban(target.id, (0, safeText_1.auditReason)(`Ban undone by ${bi.user.tag}`));
                            await (0, tempBan_1.clearTimedUnbans)(guildId, target.id).catch(() => 0);
                        }
                        catch (undoErr) {
                            logger_1.logger.warn(`Undo ban failed for ${target.id} in ${guildId}`, undoErr);
                            await bi.followUp({ content: "❌ Could not lift the ban. It may already have been removed.", flags: discord_js_1.MessageFlags.Ephemeral });
                            return;
                        }
                        const revoked = caseId ? await (0, moderationCases_1.revokeModerationCase)(guildId, caseId, bi.user.id) : false;
                        if (appealCode) {
                            await mongo_1.BanAppealModel.updateOne({ appealCode, guildId, status: "pending" }, { $set: { status: "expired", reviewedBy: bi.user.id, reviewNote: "Ban undone by staff", reviewedAt: new Date() } }).catch(() => null);
                        }
                        await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                            title: "↩️ Ban Undone",
                            color: embedStyle_1.COLORS.ok,
                            description: `**User:** ${target.tag} (<@${target.id}>)\n**Undone by:** ${bi.user.tag}${caseId ? `\n**Case:** \`${caseId}\`${revoked ? " (marked revoked)" : ""}` : ""}`,
                        }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
                        postCollector.stop("undone");
                        await bi.editReply({
                            embeds: [resultEmbed.setColor(embedStyle_1.COLORS.ok).setTitle("↩️ Ban Undone")],
                            components: [new discord_js_1.ActionRowBuilder().addComponents((0, moderationUndo_1.buildUndoButton)(`ban_undo_${target.id}`, "done"))],
                        }).catch(() => null);
                    }));
                    postCollector.on("end", async (_c, endReason) => {
                        if (endReason === "undone")
                            return;
                        await i.editReply({ components: [] }).catch(() => null);
                    });
                }
            }
            catch (err) {
                logger_1.logger.error(`Failed to ban user ${target.id} in guild ${guildId}`, err);
                await i.editReply({ content: "❌ Failed to ban the user. Check my permissions and role hierarchy.", embeds: [], components: [] }).catch(() => null);
            }
        }));
        collector.on("end", async (_, reason) => {
            if (reason === "time") {
                await interaction.editReply({ content: "⏰ Ban confirmation timed out.", embeds: [], components: [] }).catch(() => null);
            }
        });
    },
};
exports.default = exports.command;
