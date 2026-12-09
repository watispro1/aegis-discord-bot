import { historyLine, memberHistoryCounts } from "../../services/memberHistory";
import { plural, userWithId } from "../../utils/format";
import { safeListener } from "../../utils/safeListener";
import { COLORS, caseFooter, noticeFooter } from "../../utils/embedStyle";
import { guardCollect } from "../../utils/collectorGuard";
import { auditReason, truncate } from "../../utils/safeText";
import { addModerationCase } from "../../services/moderationCases";
import { logger } from "../../utils/logger";
import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  EmbedBuilder,
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ComponentType,
  MessageFlags,
} from "discord.js";
import { Command } from "../../types/discord";
import { addWarning, getWarningsForUser, revokeWarning } from "../../services/warnings";
import { isRoleHierarchyValid } from "../../permissions/hierarchy";
import { hierarchyRefusalText } from "../../permissions/hierarchyExplain";
import { sendGuildLog } from "../../services/logging";
import { checkEscalation } from "../../services/escalation";
import { combineReason, handleReasonAutocomplete } from "../../utils/moderationPresets";
import { UNDO_WINDOW_MS, buildUndoButton, canPressUndo, isUndoWindowOpen } from "../../services/moderationUndo";
import { caseLinkButton, modLogRow } from "../../services/modLogLinks";
import { replyPagedList } from "../../utils/listPager";
import { wouldShortenTimeout } from "./lib/prompt";

const SEVERITY_CONFIG: Record<string, { color: number; label: string; emoji: string }> = {
  low:    { color: COLORS.warn, label: "Low",    emoji: "🟡" },
  medium: { color: 0xFFA500, label: "Medium",  emoji: "🟠" },
  high:   { color: COLORS.danger, label: "High",    emoji: "🔴" },
};

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("warn")
    .setDescription("Give a member a formal warning; it counts toward auto-escalation.")
    .addUserOption(opt =>
      opt.setName("user").setDescription("The member to warn").setRequired(true)
    )
    .addStringOption(opt =>
      opt
        .setName("preset")
        .setDescription("Quick rule violation preset")
        .setRequired(false)
        .addChoices(
          { name: "📢 Spamming or text flooding", value: "Spamming or text flooding" },
          { name: "🤬 Harassment or toxic behavior", value: "Harassment or toxic behavior" },
          { name: "🔞 Inappropriate / NSFW content", value: "Inappropriate or NSFW content" },
          { name: "🔗 Unauthorized advertising or promo links", value: "Unauthorized advertising or promo links" },
          { name: "🛑 Disrespecting staff or rule evasion", value: "Disrespecting staff or rule evasion" },
        )
    )
    .addStringOption(opt =>
      opt.setName("reason").setDescription("Reason: pick a preset or type your own").setAutocomplete(true).setRequired(false).setMaxLength(512)
    )
    .addAttachmentOption(opt =>
      opt.setName("proof").setDescription("Optional screenshot or proof attachment").setRequired(false)
    )
    .addStringOption(opt =>
      opt
        .setName("severity")
        .setDescription("Warning severity level (default: low)")
        .setRequired(false)
        .addChoices(
          { name: "🟡 Low — Minor infraction", value: "low" },
          { name: "🟠 Medium — Repeat or moderate offense", value: "medium" },
          { name: "🔴 High — Serious rule violation", value: "high" },
        )
    )
    .addBooleanOption(opt =>
      opt.setName("silent").setDescription("Don't DM the member about the warning (default: they get a DM)").setRequired(false)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  guildOnly: true,

  // Used by subcommands, buttons or background work; requested on the invite, checked where used.

  featurePermissions: [PermissionFlagsBits.ModerateMembers, PermissionFlagsBits.KickMembers, PermissionFlagsBits.BanMembers],
  userPermissions: [PermissionFlagsBits.ModerateMembers],

  autocomplete: handleReasonAutocomplete,

  execute: async (interaction: ChatInputCommandInteraction) => {
    const target       = interaction.options.getUser("user", true);
    const preset       = interaction.options.getString("preset");
    const customReason = interaction.options.getString("reason");
    const severity     = interaction.options.getString("severity") ?? "low";
    const silent       = interaction.options.getBoolean("silent") ?? false;
    const proof        = interaction.options.getAttachment("proof");
    const guildId      = interaction.guildId!;

    const reason = combineReason(preset, customReason) ?? "No reason provided.";

    if (target.id === interaction.user.id) {
      return interaction.reply({ content: "❌ You cannot warn yourself.", flags: MessageFlags.Ephemeral });
    }
    if (target.bot) {
      return interaction.reply({ content: "❌ You cannot warn a bot.", flags: MessageFlags.Ephemeral });
    }
    if (target.id === interaction.guild?.ownerId) {
      return interaction.reply({ content: "❌ You cannot warn the server owner.", flags: MessageFlags.Ephemeral });
    }

    const hierarchyOk = await isRoleHierarchyValid(
      interaction.client, guildId, interaction.user.id, target.id
    );
    if (!hierarchyOk) {
      return interaction.reply({
        content: await hierarchyRefusalText(interaction.guild!, "you", interaction.user.id, target.id, "warn", target.tag),
        flags: MessageFlags.Ephemeral,
      });
    }

    await interaction.deferReply();
    try {
      const warning = await addWarning(guildId, target.id, interaction.user.id, reason, proof?.url ?? null);
      const warnId = String(warning._id);
      const issuedAt = Date.now();
      const [warnings, history] = await Promise.all([
        getWarningsForUser(guildId, target.id),
        memberHistoryCounts(guildId, target.id),
      ]);
      const totalWarnings = warnings.length;
      const historyText = historyLine(history, totalWarnings);
      const sev = SEVERITY_CONFIG[severity] ?? SEVERITY_CONFIG.low;

      let dmNotice = silent ? "Disabled (silent)" : "Pending...";
      if (!silent) {
        const dmEmbed = new EmbedBuilder()
          .setColor(sev.color)
          .setTitle(`${sev.emoji} You received a warning in **${interaction.guild!.name}**`)
          .addFields(
            { name: "📝 Reason",   value: reason, inline: false },
            { name: "⚖️ Severity", value: `${sev.emoji} ${sev.label}`, inline: true },
            { name: "📊 Total Warnings", value: `${totalWarnings}`, inline: true },
          )
          .setFooter(noticeFooter("Please review the server rules to avoid further action"))
          .setTimestamp();
        try {
          await target.send({ embeds: [dmEmbed] });
          dmNotice = "✅ Delivered";
        } catch {
          dmNotice = "⚠️ Failed (DMs closed)";
        }
      }

      const embed = new EmbedBuilder()
        .setColor(sev.color)
        .setTitle(`${sev.emoji} Warning Issued — ${sev.label} Severity`)
        .setThumbnail(target.displayAvatarURL())
        .addFields(
          { name: "👤 User",           value: `${target.tag} (<@${target.id}>)`, inline: false },
          { name: "📝 Reason",         value: reason, inline: false },
          { name: "⚖️ Severity",       value: `${sev.emoji} ${sev.label}`, inline: true },
          { name: "🛡️ Moderator",     value: `${interaction.user.tag}`, inline: true },
          { name: "📊 Total Warnings", value: `**${plural(totalWarnings, "warning")}** on record`, inline: true },
          { name: "📬 Member Notice",  value: dmNotice, inline: true },
          ...(historyText ? [{ name: "🗂️ History", value: historyText, inline: false }] : []),
          ...(proof ? [{ name: "📎 Proof", value: `[${proof.name}](${proof.url})`, inline: false }] : []),
        )
        .setFooter(caseFooter(warnId, "Warning"))
        .setTimestamp();

      const buttons = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId(`warn_hist_${target.id}`)
          .setLabel("Warning History")
          .setStyle(ButtonStyle.Secondary)
          .setEmoji("📜"),
        buildUndoButton(`warn_undo_${warnId}`),
        new ButtonBuilder()
          .setCustomId(`warn_timeout_${target.id}`)
          .setLabel("Timeout (10m)")
          .setStyle(ButtonStyle.Primary)
          .setEmoji("⚡"),
        caseLinkButton(guildId, warnId),
      );

      const sent = await interaction.editReply({ embeds: [embed], components: [buttons] });

      const collector = sent.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: UNDO_WINDOW_MS,
      });

      let quickTimedOut = false;
      collector.on("collect", (i) => void guardCollect("warn", i, async () => {
        if (!canPressUndo("warn", i.memberPermissions)) {
          await i.reply({ content: "❌ Only moderators can use these buttons.", flags: MessageFlags.Ephemeral });
          return;
        }
        if (i.customId.startsWith("warn_hist_")) {
          const userWarns = await getWarningsForUser(guildId, target.id);
          // Every active warning, paged (it used to stop at 10).
          await replyPagedList(i, {
            title: `📜 Warning history for ${target.tag} (${userWarns.length})`,
            lines: userWarns.map((w, idx) => `**${idx + 1}.** \`${truncate(String(w.reason).replace(/`/g, "'"), 120)}\` — Mod: <@${w.moderatorId}> (<t:${Math.floor(new Date(w.createdAt).getTime() / 1000)}:R>)`),
            empty: `✅ <@${target.id}> has zero active warnings.`,
            perPage: 10,
            color: COLORS.warn,
            note: "Newest first",
            ephemeral: true,
          });
        } else if (i.customId.startsWith("warn_undo_")) {
          // Acknowledge at once: the checks below hit Discord and the database.
          await i.deferUpdate();
          if (!isUndoWindowOpen(issuedAt, Date.now())) {
            await i.followUp({ content: "⏱️ The 5-minute undo window has passed. Use `/clearwarnings` or `/infractions` instead.", flags: MessageFlags.Ephemeral });
            return;
          }
          const hierarchyOk = await isRoleHierarchyValid(interaction.client, guildId, i.user.id, target.id);
          if (!hierarchyOk) {
            await i.followUp({ content: await hierarchyRefusalText(interaction.guild!, "you", i.user.id, target.id, "revoke a warning for", target.tag), flags: MessageFlags.Ephemeral });
            return;
          }
          const revoked = await revokeWarning(guildId, warnId, i.user.id);
          if (revoked) {
            await i.followUp({ content: `↩️ Warning \`${warnId}\` was revoked by <@${i.user.id}>. It no longer counts toward totals or escalation.`, allowedMentions: { parse: [] } });
            buttons.components[1] = buildUndoButton(`warn_undo_${warnId}`, "done");
            embed.setTitle(`↩️ Warning Revoked — ${sev.label} Severity`).setColor(COLORS.revoked);
            await interaction.editReply({ embeds: [embed], components: [buttons] }).catch(() => null);
            await sendGuildLog(interaction.client, guildId, {
              title: "↩️ Warning Revoked",
              color: COLORS.revoked,
              description: `**User:** ${userWithId(target)}\n**Warning ID:** \`${warnId}\`\n**Original reason:** ${reason}\n**Revoked by:** ${userWithId(i.user)}`,
            }, "modActions", [modLogRow(guildId, target.id, warnId)]);
          } else {
            await i.followUp({ content: "❌ Could not find that warning — it may have already been revoked.", flags: MessageFlags.Ephemeral });
          }
        } else if (i.customId.startsWith("warn_timeout_")) {
          await i.deferUpdate();
          const hierarchyOk = await isRoleHierarchyValid(interaction.client, guildId, i.user.id, target.id);
          if (!hierarchyOk) {
            await i.followUp({ content: await hierarchyRefusalText(interaction.guild!, "you", i.user.id, target.id, "time out", target.tag), flags: MessageFlags.Ephemeral });
            return;
          }
          const member = await interaction.guild?.members.fetch(target.id).catch(() => null);
          if (!member) {
            await i.followUp({ content: "❌ They're no longer in this server, so they can't be timed out.", flags: MessageFlags.Ephemeral });
            return;
          }
          if (!member.moderatable) {
            await i.followUp({ content: await hierarchyRefusalText(interaction.guild!, "bot", interaction.client.user.id, target.id, "time out", target.tag), flags: MessageFlags.Ephemeral });
            return;
          }
          if (quickTimedOut) {
            await i.followUp({ content: "⏱️ This member was already given the 10-minute timeout.", flags: MessageFlags.Ephemeral });
            return;
          }
          // Don't cut a longer timeout someone already gave them down to 10 minutes.
          if (wouldShortenTimeout(member.communicationDisabledUntil, 10 * 60 * 1000)) {
            await i.followUp({ content: `ℹ️ <@${target.id}> is already timed out until <t:${Math.floor(member.communicationDisabledUntil!.getTime() / 1000)}:f>, longer than 10 minutes. Nothing changed.`, flags: MessageFlags.Ephemeral });
            return;
          }
          quickTimedOut = true;
          try {
            await member.timeout(10 * 60 * 1000, auditReason(`Quick escalation from warn: ${reason} (by ${i.user.tag})`));
          } catch (err) {
            quickTimedOut = false;
            logger.warn(`Quick timeout from warn failed for ${target.id} in ${guildId}`, err);
            await i.followUp({ content: `❌ I couldn't time them out. Thalor needs **Timeout Members** (Server Settings → Roles), and its highest role must be above **@${member.roles.highest.name}**, their highest role.`, flags: MessageFlags.Ephemeral });
            return;
          }
          // The quick timeout left no case or log entry before.
          const quickCaseId = await addModerationCase({ guildId, userId: target.id, moderatorId: i.user.id, action: "timeout", reason: `Quick timeout from warning: ${reason}`, details: "Duration: 10m" }).catch(err => { logger.warn("Quick timeout case failed:", err); return null; });
          const quickUntil = Math.floor((Date.now() + 10 * 60 * 1000) / 1000);
          await sendGuildLog(interaction.client, guildId, { title: "⏱️ Quick Timeout (10m)", color: COLORS.warn, description: `**User:** ${userWithId(target)}\n**Until:** <t:${quickUntil}:f> (<t:${quickUntil}:R>)\n**Reason:** ${reason}\n**By:** ${userWithId(i.user)}\n**From warning:** \`${warnId}\`` }, "modActions", [modLogRow(guildId, target.id, quickCaseId ?? null)]);
          buttons.components[2].setDisabled(true).setLabel("Timed Out (10m)");
          await interaction.editReply({ embeds: [embed], components: [buttons] }).catch(() => null);
          await i.followUp({ content: `⚡ **<@${target.id}>** has been placed in a **10-minute timeout** by <@${i.user.id}>, until <t:${quickUntil}:t>.`, allowedMentions: { parse: [] } });
        }
      }));

      collector.on("end", safeListener("warn collector end", async () => {
        // The quick actions expire with the undo window; the case link keeps working.
        await interaction.editReply({ components: [new ActionRowBuilder<ButtonBuilder>().addComponents(
          new ButtonBuilder().setCustomId(`warn_expired_${warnId}`).setLabel("Quick actions expired · use /case or /timeout").setStyle(ButtonStyle.Secondary).setDisabled(true),
          caseLinkButton(guildId, warnId),
        )] }).catch(() => null);
      }));

      await sendGuildLog(interaction.client, guildId, {
        title: `${sev.emoji} Warning Issued — ${sev.label}`,
        color: sev.color,
        description: `**User:** ${userWithId(target)}\n**Reason:** ${reason}\n**Severity:** ${sev.label}\n**Moderator:** ${userWithId(interaction.user)}\n**Total Warnings:** ${totalWarnings}${proof ? `\n**Proof:** ${proof.url}` : ""}${!silent && dmNotice.startsWith("⚠️") ? "\n**DM:** not delivered (their DMs are closed)" : ""}`,
        footer: { text: `Warning ID ${warnId} · User ID ${target.id}` },
      }, "modActions", [modLogRow(guildId, target.id, warnId)]);

      const esc = await checkEscalation(interaction.client, guildId, target.id, interaction.user.id);
      if (esc.triggered) {
        await interaction.followUp({
          content: `⚡ **Auto-escalation triggered**: <@${target.id}> reached **${plural(esc.atWarnings ?? totalWarnings, "warning")}**, so **${esc.action}** was applied automatically. Change the thresholds with \`/escalation\`.`,
          allowedMentions: { parse: [] },
        });
      }
    } catch (err) {
      logger.error(`Failed to issue warning for user ${target.id} in guild ${guildId}`, err);
      await interaction.editReply("❌ Failed to issue the warning. Please try again.");
    }
  },
};

export default command;
