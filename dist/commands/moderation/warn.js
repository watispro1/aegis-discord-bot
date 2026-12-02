"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const embedStyle_1 = require("../../utils/embedStyle");
const collectorGuard_1 = require("../../utils/collectorGuard");
const safeText_1 = require("../../utils/safeText");
const moderationCases_1 = require("../../services/moderationCases");
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const warnings_1 = require("../../services/warnings");
const hierarchy_1 = require("../../permissions/hierarchy");
const hierarchyExplain_1 = require("../../permissions/hierarchyExplain");
const logging_1 = require("../../services/logging");
const escalation_1 = require("../../services/escalation");
const moderationPresets_1 = require("../../utils/moderationPresets");
const moderationUndo_1 = require("../../services/moderationUndo");
const modLogLinks_1 = require("../../services/modLogLinks");
const listPager_1 = require("../../utils/listPager");
const prompt_1 = require("./lib/prompt");
const SEVERITY_CONFIG = {
    low: { color: embedStyle_1.COLORS.warn, label: "Low", emoji: "🟡" },
    medium: { color: 0xFFA500, label: "Medium", emoji: "🟠" },
    high: { color: embedStyle_1.COLORS.danger, label: "High", emoji: "🔴" },
};
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("warn")
        .setDescription("Give a member a formal warning; it counts toward auto-escalation.")
        .addUserOption(opt => opt.setName("user").setDescription("The member to warn").setRequired(true))
        .addStringOption(opt => opt
        .setName("preset")
        .setDescription("Quick rule violation preset")
        .setRequired(false)
        .addChoices({ name: "📢 Spamming or text flooding", value: "Spamming or text flooding" }, { name: "🤬 Harassment or toxic behavior", value: "Harassment or toxic behavior" }, { name: "🔞 Inappropriate / NSFW content", value: "Inappropriate or NSFW content" }, { name: "🔗 Unauthorized advertising or promo links", value: "Unauthorized advertising or promo links" }, { name: "🛑 Disrespecting staff or rule evasion", value: "Disrespecting staff or rule evasion" }))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason: pick a preset or type your own").setAutocomplete(true).setRequired(false).setMaxLength(512))
        .addAttachmentOption(opt => opt.setName("proof").setDescription("Optional screenshot or proof attachment").setRequired(false))
        .addStringOption(opt => opt
        .setName("severity")
        .setDescription("Warning severity level (default: low)")
        .setRequired(false)
        .addChoices({ name: "🟡 Low — Minor infraction", value: "low" }, { name: "🟠 Medium — Repeat or moderate offense", value: "medium" }, { name: "🔴 High — Serious rule violation", value: "high" }))
        .addBooleanOption(opt => opt.setName("silent").setDescription("Don't DM the member about the warning (default: they get a DM)").setRequired(false))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers, discord_js_1.PermissionFlagsBits.KickMembers, discord_js_1.PermissionFlagsBits.BanMembers],
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    autocomplete: moderationPresets_1.handleReasonAutocomplete,
    execute: async (interaction) => {
        const target = interaction.options.getUser("user", true);
        const preset = interaction.options.getString("preset");
        const customReason = interaction.options.getString("reason");
        const severity = interaction.options.getString("severity") ?? "low";
        const silent = interaction.options.getBoolean("silent") ?? false;
        const proof = interaction.options.getAttachment("proof");
        const guildId = interaction.guildId;
        const reason = (0, moderationPresets_1.combineReason)(preset, customReason) ?? "No reason provided.";
        if (target.id === interaction.user.id) {
            return interaction.reply({ content: "❌ You cannot warn yourself.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.bot) {
            return interaction.reply({ content: "❌ You cannot warn a bot.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (target.id === interaction.guild?.ownerId) {
            return interaction.reply({ content: "❌ You cannot warn the server owner.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, interaction.user.id, target.id);
        if (!hierarchyOk) {
            return interaction.reply({
                content: await (0, hierarchyExplain_1.hierarchyRefusalText)(interaction.guild, "you", interaction.user.id, target.id, "warn", target.tag),
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        await interaction.deferReply();
        try {
            const warning = await (0, warnings_1.addWarning)(guildId, target.id, interaction.user.id, reason, proof?.url ?? null);
            const warnId = String(warning._id);
            const issuedAt = Date.now();
            const warnings = await (0, warnings_1.getWarningsForUser)(guildId, target.id);
            const totalWarnings = warnings.length;
            const sev = SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.low;
            let dmNotice = silent ? "Disabled (silent)" : "Pending...";
            if (!silent) {
                const dmEmbed = new discord_js_1.EmbedBuilder()
                    .setColor(sev.color)
                    .setTitle(`${sev.emoji} You received a warning in **${interaction.guild.name}**`)
                    .addFields({ name: "📝 Reason", value: reason, inline: false }, { name: "⚖️ Severity", value: `${sev.emoji} ${sev.label}`, inline: true }, { name: "📊 Total Warnings", value: `${totalWarnings}`, inline: true })
                    .setFooter((0, embedStyle_1.noticeFooter)("Please review the server rules to avoid further action"))
                    .setTimestamp();
                try {
                    await target.send({ embeds: [dmEmbed] });
                    dmNotice = "✅ Delivered";
                }
                catch {
                    dmNotice = "⚠️ Failed (DMs closed)";
                }
            }
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(sev.color)
                .setTitle(`${sev.emoji} Warning Issued — ${sev.label} Severity`)
                .setThumbnail(target.displayAvatarURL())
                .addFields({ name: "👤 User", value: `${target.tag} (<@${target.id}>)`, inline: false }, { name: "📝 Reason", value: reason, inline: false }, { name: "⚖️ Severity", value: `${sev.emoji} ${sev.label}`, inline: true }, { name: "🛡️ Moderator", value: `${interaction.user.tag}`, inline: true }, { name: "📊 Total Warnings", value: `**${totalWarnings}** warning(s) on record`, inline: true }, { name: "📬 Member Notice", value: dmNotice, inline: true }, ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []))
                .setFooter((0, embedStyle_1.caseFooter)(warnId, "Warning"))
                .setTimestamp();
            const buttons = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId(`warn_hist_${target.id}`)
                .setLabel("Warning History")
                .setStyle(discord_js_1.ButtonStyle.Secondary)
                .setEmoji("📜"), (0, moderationUndo_1.buildUndoButton)(`warn_undo_${warnId}`), new discord_js_1.ButtonBuilder()
                .setCustomId(`warn_timeout_${target.id}`)
                .setLabel("Timeout (10m)")
                .setStyle(discord_js_1.ButtonStyle.Primary)
                .setEmoji("⚡"), (0, modLogLinks_1.caseLinkButton)(guildId, warnId));
            const sent = await interaction.editReply({ embeds: [embed], components: [buttons] });
            const collector = sent.createMessageComponentCollector({
                componentType: discord_js_1.ComponentType.Button,
                time: moderationUndo_1.UNDO_WINDOW_MS,
            });
            let quickTimedOut = false;
            collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("warn", i, async () => {
                if (!(0, moderationUndo_1.canPressUndo)("warn", i.memberPermissions)) {
                    await i.reply({ content: "❌ Only moderators can use these buttons.", flags: discord_js_1.MessageFlags.Ephemeral });
                    return;
                }
                if (i.customId.startsWith("warn_hist_")) {
                    const userWarns = await (0, warnings_1.getWarningsForUser)(guildId, target.id);
                    // Every active warning, paged (it used to stop at 10).
                    await (0, listPager_1.replyPagedList)(i, {
                        title: `📜 Warning history for ${target.tag} (${userWarns.length})`,
                        lines: userWarns.map((w, idx) => `**${idx + 1}.** \`${(0, safeText_1.truncate)(String(w.reason).replace(/`/g, "'"), 120)}\` — Mod: <@${w.moderatorId}> (<t:${Math.floor(new Date(w.createdAt).getTime() / 1000)}:R>)`),
                        empty: `✅ <@${target.id}> has zero active warnings.`,
                        perPage: 10,
                        color: embedStyle_1.COLORS.warn,
                        note: "Newest first",
                        ephemeral: true,
                    });
                }
                else if (i.customId.startsWith("warn_undo_")) {
                    if (!(0, moderationUndo_1.isUndoWindowOpen)(issuedAt, Date.now())) {
                        await i.reply({ content: "⏱️ The 5-minute undo window has passed. Use `/clearwarnings` or `/infractions` instead.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, i.user.id, target.id);
                    if (!hierarchyOk) {
                        await i.reply({ content: "❌ You cannot modify warnings for this user due to role hierarchy.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    const revoked = await (0, warnings_1.revokeWarning)(guildId, warnId, i.user.id);
                    if (revoked) {
                        await i.reply({ content: `↩️ Warning \`${warnId}\` was revoked by <@${i.user.id}>. It no longer counts toward totals or escalation.` });
                        buttons.components[1] = (0, moderationUndo_1.buildUndoButton)(`warn_undo_${warnId}`, "done");
                        embed.setTitle(`↩️ Warning Revoked — ${sev.label} Severity`).setColor(embedStyle_1.COLORS.revoked);
                        await interaction.editReply({ embeds: [embed], components: [buttons] }).catch(() => null);
                        await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                            title: "↩️ Warning Revoked",
                            color: embedStyle_1.COLORS.revoked,
                            description: `**User:** ${target.tag} (<@${target.id}>)\n**Warning ID:** \`${warnId}\`\n**Original reason:** ${reason}\n**Revoked by:** ${i.user.tag}`,
                        }, "modActions", [(0, modLogLinks_1.modLogRow)(guildId, target.id, warnId)]);
                    }
                    else {
                        await i.reply({ content: "❌ Could not find that warning — it may have already been revoked.", flags: discord_js_1.MessageFlags.Ephemeral });
                    }
                }
                else if (i.customId.startsWith("warn_timeout_")) {
                    const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, i.user.id, target.id);
                    if (!hierarchyOk) {
                        await i.reply({ content: "❌ You cannot timeout this user due to role hierarchy.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    const member = await interaction.guild?.members.fetch(target.id).catch(() => null);
                    if (!member || !member.moderatable) {
                        await i.reply({ content: "❌ Cannot timeout member — they may have left or have higher roles than the bot.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    if (quickTimedOut) {
                        await i.reply({ content: "⏱️ This member was already given the 10-minute timeout.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    // Don't cut a longer timeout someone already gave them down to 10 minutes.
                    if ((0, prompt_1.wouldShortenTimeout)(member.communicationDisabledUntil, 10 * 60 * 1000)) {
                        await i.reply({ content: `ℹ️ <@${target.id}> is already timed out until <t:${Math.floor(member.communicationDisabledUntil.getTime() / 1000)}:f>, longer than 10 minutes. Nothing changed.`, flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    quickTimedOut = true;
                    try {
                        await member.timeout(10 * 60 * 1000, (0, safeText_1.auditReason)(`Quick escalation from warn: ${reason} (by ${i.user.tag})`));
                    }
                    catch (err) {
                        quickTimedOut = false;
                        logger_1.logger.warn(`Quick timeout from warn failed for ${target.id} in ${guildId}`, err);
                        await i.reply({ content: "❌ I couldn't time them out. Check my **Timeout Members** permission and role position.", flags: discord_js_1.MessageFlags.Ephemeral });
                        return;
                    }
                    // The quick timeout left no case or log entry before.
                    await (0, moderationCases_1.addModerationCase)({ guildId, userId: target.id, moderatorId: i.user.id, action: "timeout", reason: `Quick timeout from warning: ${reason}`, details: "Duration: 10m" }).catch(err => logger_1.logger.warn("Quick timeout case failed:", err));
                    await (0, logging_1.sendGuildLog)(interaction.client, guildId, { title: "⏱️ Quick Timeout (10m)", color: 0xFFA500, description: `**User:** ${target.tag} (<@${target.id}>)\n**Reason:** ${reason}\n**By:** ${i.user.tag}` }, "modActions");
                    buttons.components[2].setDisabled(true).setLabel("Timed Out (10m)");
                    await interaction.editReply({ embeds: [embed], components: [buttons] }).catch(() => null);
                    await i.reply({ content: `⚡ **<@${target.id}>** has been placed in a **10-minute timeout** by <@${i.user.id}>.` });
                }
            }));
            collector.on("end", async () => {
                await interaction.editReply({ components: [] }).catch(() => null);
            });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: `${sev.emoji} Warning Issued — ${sev.label}`,
                color: sev.color,
                description: `**User:** ${target.tag} (<@${target.id}>)\n**Reason:** ${reason}\n**Severity:** ${sev.label}\n**Moderator:** ${interaction.user.tag}\n**Total Warnings:** ${totalWarnings}${proof ? `\n**Proof:** ${proof.url}` : ""}`,
            }, "modActions", [(0, modLogLinks_1.modLogRow)(guildId, target.id, warnId)]);
            const esc = await (0, escalation_1.checkEscalation)(interaction.client, guildId, target.id, interaction.user.id);
            if (esc.triggered) {
                await interaction.followUp({
                    content: `⚡ **Auto-escalation triggered** — reached **${esc.atWarnings}** warnings → **${esc.action}** applied automatically.`,
                });
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to issue warning for user ${target.id} in guild ${guildId}`, err);
            await interaction.editReply("❌ Failed to issue the warning. Please try again.");
        }
    },
};
exports.default = exports.command;
