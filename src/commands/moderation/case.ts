import { footer } from "../../utils/embedStyle";
import { caseLinkButton, modLogRow, userHistoryButton } from "../../services/modLogLinks";
import { historyLine, memberHistoryCounts } from "../../services/memberHistory";
import { pluralWord, formatNumber, userWithId } from "../../utils/format";
import {
  ActionRowBuilder,
  ButtonBuilder,
  PermissionFlagsBits,
  SlashCommandBuilder,
  EmbedBuilder,
  AttachmentBuilder,
  MessageFlags,
} from "discord.js";
import type { Command } from "../../types/discord";
import { isValidObjectId } from "mongoose";
import { ModerationCaseModel } from "../../database/mongo";
import { sendGuildLog } from "../../services/logging";
import { deleteModerationCase, editCaseReason } from "../../services/moderationCases";
import { caseAuthorityRefusal } from "./lib/caseAuthority";
import { CASE_USER_ACTIONS } from "../../services/casePaging";
import { premiumLimit } from "../../services/premium";
import { premiumUpsell } from "../../services/premiumLimits";
import { CASE_ACTION_ICONS, runCaseUser } from "./case/user";
import { truncate as clip } from "../../utils/safeText";
import { rankChoices, shortAge, type AutocompleteItem } from "../../utils/autocomplete";
import { requestConfirmation } from "../../utils/confirmation";
import { addCaseSearchSubcommand, runCaseSearch } from "../shared/caseSearch";
import { caseColor, findCaseOrWarning, recentWarningsForAutocomplete } from "./lib/caseLookup";
import { generalReasonSuggestions } from "./lib/presets";

/** Discord's attachment limit for a bot is 10 MiB; stay under it with room for the request itself. */
export const CASE_EXPORT_MAX_BYTES = 9_500_000;

/** Why /case export can't send a file, or null when it can. Pure. */
export function caseExportProblem(found: number, max: number, bytes: number, upsell = ""): string | null {
  if (found > max) {
    return `❌ This server has more than ${max.toLocaleString("en-US")} moderation cases, the most one export holds. The Cases page on the dashboard exports a filtered range as CSV.${upsell}`;
  }
  if (bytes > CASE_EXPORT_MAX_BYTES) return "❌ The export is larger than Discord lets a bot attach. The Cases page on the dashboard exports a filtered range as CSV.";
  return null;
}
/** How many recent cases the case_id autocomplete searches. */
export const CASE_AUTOCOMPLETE_SCAN = 200;

/** Shown when a case ID is malformed or unknown, pointing at where IDs come from. */
export function caseIdHelp(caseId: string, problem: "invalid" | "missing"): string {
  const shown = caseId.length > 40 ? `${caseId.slice(0, 40)}…` : caseId;
  return problem === "invalid"
    ? `❌ \`${shown}\` is not a case ID. Pick one from the list as you type, or find it with \`/case user\`.`
    : `❌ No case \`${shown}\` in this server. It may have been deleted or expired; \`/case user\` lists a member's cases.`;
}

/** One autocomplete entry for a case: action, reason and age, with the full ID as the value. */
export function caseChoice(
  record: { _id: unknown; action: string; reason?: string | null; userId: string; createdAt: Date | string },
  now = Date.now(),
): AutocompleteItem {
  const id = String(record._id);
  const reason = (record.reason || "No reason").replace(/\s+/g, " ");
  return {
    name: `${record.action.toUpperCase()} · ${shortAge(record.createdAt, now)} · ${reason.slice(0, 48)} · …${id.slice(-6)}`,
    value: id,
    keywords: `${record.userId} ${reason}`,
  };
}

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("case")
    .setDescription("Moderation case lookup, search, reason edits, deletion, and log export.")
    .setDMPermission(false)
    .addSubcommand(sub =>
      sub
        .setName("view")
        .setDescription("View one moderation case or warning in full.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true))
    )
    .addSubcommand(sub =>
      sub
        .setName("user")
        .setDescription("List a member's moderation cases, newest first, with paging.")
        .addUserOption(opt => opt.setName("user").setDescription("The member whose cases to list").setRequired(true))
        .addStringOption(opt => opt.setName("action").setDescription("Only cases with this action")
          .addChoices(...CASE_USER_ACTIONS.map(a => ({ name: a, value: a }))))
        .addBooleanOption(opt => opt.setName("hide_revoked").setDescription("Leave out cases that were undone (default: show them)"))
    )
    .addSubcommand(addCaseSearchSubcommand)
    .addSubcommand(sub =>
      sub
        .setName("edit")
        .setDescription("Rewrite the reason on a moderation case or warning.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true))
        .addStringOption(opt => opt.setName("reason").setDescription("The new reason: pick a preset or type your own").setRequired(true).setMaxLength(512).setAutocomplete(true))
    )
    .addSubcommand(sub =>
      sub
        .setName("delete")
        .setDescription("Permanently delete a case record (Administrator). Does not undo the action.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true))
    )
    .addSubcommand(sub =>
      sub
        .setName("export")
        .setDescription("Download this server's moderation cases as a JSON file (Manage Server).")
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),

  category: "moderation",
  guildOnly: true,
  userPermissions: [PermissionFlagsBits.ModerateMembers],

  async autocomplete(interaction) {
    // Autocomplete skips the executor's permission check, so check here:
    // case reasons are staff-only.
    if (!interaction.guildId || !interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
      await interaction.respond([]);
      return;
    }
    const focused = interaction.options.getFocused(true);
    if (focused.name === "reason") {
      await interaction.respond(generalReasonSuggestions(String(focused.value ?? "")));
      return;
    }
    if (focused.name !== "case_id") {
      await interaction.respond([]);
      return;
    }
    const sub = interaction.options.getSubcommand(false);
    // View and edit also accept warning IDs; delete removes cases only.
    const [records, warnings] = await Promise.all([
      ModerationCaseModel.find({ guildId: interaction.guildId })
        .select("_id action reason userId createdAt")
        .sort({ createdAt: -1 })
        .limit(CASE_AUTOCOMPLETE_SCAN)
        .lean()
        .catch(() => []),
      sub === "delete" ? Promise.resolve([]) : recentWarningsForAutocomplete(interaction.guildId, 50),
    ]);
    const merged = [...records, ...warnings].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    const now = Date.now();
    await interaction.respond(rankChoices(merged.map(r => caseChoice(r, now)), String(focused.value)));
  },

  async execute(interaction) {
    if (!interaction.guild) return;
    const subcommand = interaction.options.getSubcommand();


    if (subcommand === "search") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "❌ You need `Moderate Members` permission to search cases.", flags: MessageFlags.Ephemeral });
        return;
      }
      await runCaseSearch(interaction);
      return;
    }

    if (subcommand === "view") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "❌ You need `Moderate Members` permission to view cases.", flags: MessageFlags.Ephemeral });
        return;
      }

      const caseId = interaction.options.getString("case_id", true);
      if (!isValidObjectId(caseId)) {
        await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: MessageFlags.Ephemeral });
        return;
      }
      const record = await findCaseOrWarning(interaction.guild.id, caseId);
      if (!record) {
        await interaction.reply({ content: caseIdHelp(caseId, "missing"), flags: MessageFlags.Ephemeral });
        return;
      }

      const icon = CASE_ACTION_ICONS[record.action.toLowerCase()] ?? "📜";
      const at = Math.floor(record.createdAt.getTime() / 1000);
      const historyText = historyLine(await memberHistoryCounts(interaction.guild.id, record.userId));
      const embed = new EmbedBuilder()
        .setTitle(`${icon} ${record.kind === "warning" ? "Warning" : "Moderation Case"} …${caseId.slice(-6)}${record.revoked ? " (revoked)" : ""}`)
        .setColor(caseColor(record.action, record.revoked))
        .addFields(
          { name: "👤 Target User", value: `<@${record.userId}> (\`${record.userId}\`)`, inline: true },
          { name: "🛡️ Moderator",   value: `<@${record.moderatorId}> (\`${record.moderatorId}\`)`, inline: true },
          { name: "⚖️ Action",      value: `\`${record.action.toUpperCase()}\``, inline: true },
          { name: "📝 Reason",      value: clip(record.reason, 1024), inline: false },
          ...(record.details ? [{ name: "ℹ️ Details", value: clip(record.details, 1024), inline: false }] : []),
          ...(record.proofUrl ? [{ name: "📎 Proof", value: `[Attachment](${record.proofUrl})`, inline: false }] : []),
          ...(record.revoked ? [{
            name: "↩️ Revoked",
            value: `By ${record.revokedBy ? `<@${record.revokedBy}>` : "staff"}${record.revokedAt ? ` <t:${Math.floor(record.revokedAt.getTime() / 1000)}:R>` : ""}`,
            inline: false,
          }] : []),
          { name: "📅 Timestamp",   value: `<t:${at}:F> (<t:${at}:R>)`, inline: false },
          ...(historyText ? [{ name: "🗂️ Member history", value: `${historyText}\n-# \`/case user user:${record.userId}\` lists them`, inline: false }] : []),
        )
        .setFooter(footer(`ID: ${caseId} · /case edit to change the reason`))
        .setTimestamp();

      const links = new ActionRowBuilder<ButtonBuilder>().addComponents(
        ...(record.kind === "warning" ? [] : [caseLinkButton(interaction.guild.id, caseId, "Open on dashboard")]),
        userHistoryButton(interaction.guild.id, record.userId),
      );
      await interaction.reply({ embeds: [embed], components: [links], flags: MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
      return;
    }

    if (subcommand === "user") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "❌ You need `Moderate Members` permission to view cases.", flags: MessageFlags.Ephemeral });
        return;
      }

      await runCaseUser(interaction);
      return;
    }

    if (subcommand === "edit") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ModerateMembers)) {
        await interaction.reply({ content: "❌ You need `Moderate Members` permission to edit cases.", flags: MessageFlags.Ephemeral });
        return;
      }

      const caseId = interaction.options.getString("case_id", true);
      if (!isValidObjectId(caseId)) {
        await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: MessageFlags.Ephemeral });
        return;
      }
      const newReason = interaction.options.getString("reason", true).trim();
      if (!newReason) {
        await interaction.reply({ content: "❌ The new reason can't be empty.", flags: MessageFlags.Ephemeral });
        return;
      }

      // Acknowledge before the database write so a slow lookup never shows "This interaction failed".
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const existing = await findCaseOrWarning(interaction.guild.id, caseId);
      if (!existing) {
        await interaction.editReply({ content: caseIdHelp(caseId, "missing") });
        return;
      }
      const editRefusal = await caseAuthorityRefusal(interaction.guild, { id: interaction.user.id, permissions: interaction.memberPermissions }, existing.moderatorId, "edit");
      if (editRefusal) {
        await interaction.editReply({ content: editRefusal, allowedMentions: { parse: [] } });
        return;
      }
      const edited = await editCaseReason(interaction.guild.id, caseId, newReason);

      if (!edited) {
        await interaction.editReply({ content: caseIdHelp(caseId, "missing") });
        return;
      }
      const warning = edited.kind === "warning";
      const targetId = edited.userId;
      const previous = { reason: edited.previousReason };
      if (previous.reason === newReason) {
        await interaction.editReply({ content: `ℹ️ That ${warning ? "warning" : "case"} already has this reason. Nothing changed.` });
        return;
      }
      await interaction.editReply({
        content: `✅ Updated the reason on ${warning ? "warning" : "case"} \`${caseId}\`.\n**Before:** ${clip(previous.reason ?? "None", 700)}\n**After:** ${clip(newReason, 700)}`,
        allowedMentions: { parse: [] },
      });
      await sendGuildLog(interaction.client, interaction.guild.id, {
        title: "✏️ Case Reason Edited",
        color: 0x3498DB,
        description: `**${warning ? "Warning" : "Case"}:** \`${caseId}\`${targetId ? `\n**User:** <@${targetId}> · \`${targetId}\`` : ""}\n**Old reason:** ${clip(previous?.reason ?? "Unknown", 1500)}\n**New reason:** ${clip(newReason, 1500)}\n**Edited by:** ${userWithId(interaction.user)}`,
      }, "modActions", targetId ? [modLogRow(interaction.guild.id, targetId, warning ? null : caseId)] : undefined).catch(() => null);
      return;
    }

    if (subcommand === "delete") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)) {
        await interaction.reply({ content: "❌ You need `Administrator` permission to delete moderation cases.", flags: MessageFlags.Ephemeral });
        return;
      }

      const caseId = interaction.options.getString("case_id", true);
      if (!isValidObjectId(caseId)) {
        await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: MessageFlags.Ephemeral });
        return;
      }
      // Acknowledge before the lookup; the confirmation then edits this ephemeral reply.
      await interaction.deferReply({ flags: MessageFlags.Ephemeral });
      const record = await ModerationCaseModel.findOne({ guildId: interaction.guild.id, _id: caseId }).lean().catch(() => null);
      if (!record) {
        const other = await findCaseOrWarning(interaction.guild.id, caseId);
        await interaction.editReply({
          content: other?.kind === "warning"
            ? `ℹ️ \`${caseId}\` is a warning, not a case. Edit its reason with \`/case edit\`, or remove the member's warnings with \`/clearwarnings\`.`
            : caseIdHelp(caseId, "missing"),
        });
        return;
      }

      const deleteRefusal = await caseAuthorityRefusal(interaction.guild, { id: interaction.user.id, permissions: interaction.memberPermissions }, record.moderatorId, "delete");
      if (deleteRefusal) {
        await interaction.editReply({ content: deleteRefusal, allowedMentions: { parse: [] } });
        return;
      }

      const icon = CASE_ACTION_ICONS[record.action.toLowerCase()] ?? "📜";
      const answer = await requestConfirmation(interaction, {
        embeds: [
          new EmbedBuilder()
            .setColor(0xED4245)
            .setTitle("Delete this case?")
            .setDescription(
              `${icon} \`${record.action.toUpperCase()}\` on <@${record.userId}> by <@${record.moderatorId}>, <t:${Math.floor(new Date(record.createdAt).getTime() / 1000)}:R>\n` +
              `**Reason:** ${(record.reason || "No reason provided").slice(0, 900)}\n\n` +
              "The record is removed for good. It does not undo the action itself.",
            )
            .setFooter({ text: `Case ${caseId}` }),
        ],
        confirmLabel: "Delete case",
      });
      if (answer !== "confirmed") return;

      const removed = await deleteModerationCase(interaction.guild.id, caseId);
      if (!removed) {
        await interaction.editReply({ content: caseIdHelp(caseId, "missing"), embeds: [] });
        return;
      }
      await interaction.editReply({ content: `🗑️ Case \`${caseId}\` deleted.`, embeds: [] });
      await sendGuildLog(interaction.client, interaction.guild.id, {
        title: "🗑️ Case Deleted",
        color: 0xED4245,
        description: `**Case:** \`${caseId}\`\n**Action:** ${record.action.toUpperCase()} on <@${record.userId}> · \`${record.userId}\`\n**Moderator was:** <@${record.moderatorId}> · \`${record.moderatorId}\`\n**Reason was:** ${clip(record.reason || "None", 500)}\n**Deleted by:** ${userWithId(interaction.user)}`,
      }, "modActions").catch(() => null);
      return;
    }

    if (subcommand === "export") {
      if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        await interaction.reply({ content: "❌ You need `Manage Server` permission to export logs.", flags: MessageFlags.Ephemeral });
        return;
      }

      await interaction.deferReply({ flags: MessageFlags.Ephemeral });

      const max = await premiumLimit(interaction.guild.id, "caseExport");
      const cases = await ModerationCaseModel.find({ guildId: interaction.guild.id })
        .select("guildId userId moderatorId action reason details proofUrl revoked revokedBy revokedAt createdAt")
        .sort({ createdAt: -1 })
        .limit(max + 1)
        .lean();
      const buffer = cases.length > max ? Buffer.alloc(0) : Buffer.from(JSON.stringify(cases, null, 2), "utf-8");
      const problem = caseExportProblem(cases.length, max, buffer.length, premiumUpsell("caseExport", max));
      if (problem) {
        await interaction.editReply(problem);
        return;
      }
      const attachment = new AttachmentBuilder(buffer, { name: `moderation-export-${interaction.guild.id}-${new Date().toISOString().slice(0, 10)}.json` });

      await interaction.editReply({
        content: `📊 Exported **${formatNumber(cases.length)}** moderation ${pluralWord(cases.length, "case")} for ${interaction.guild.name}, newest first.${cases.length ? ` They run from <t:${Math.floor(new Date(cases[cases.length - 1].createdAt).getTime() / 1000)}:D> to <t:${Math.floor(new Date(cases[0].createdAt).getTime() / 1000)}:D>.` : ""}`,
        allowedMentions: { parse: [] },
        files: [attachment],
      });
      return;
    }
  },
};

export default command;
