import { confirmationExpiredText } from "../../utils/confirmation";
import { safeListener } from "../../utils/safeListener";
import { COLORS, caseFooter, confirmFooter } from "../../utils/embedStyle";
import { guardCollect } from "../../utils/collectorGuard";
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
import { unbanMember } from "../../services/unban";
import type { AutocompleteInteraction } from "discord.js";
import { forgetBanList, respondBannedUsers } from "./lib/bannedUsers";
import { stripTempBanMarker } from "./lib/prompt";
import { UNBAN_REASON_PRESETS, presetSuggestions } from "./lib/presets";
import { caseActionsRow } from "../../services/modLogLinks";
import { truncate } from "../../utils/safeText";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("unban")
    .setDescription("Lift a ban: pick the banned user, review why they were banned, then confirm.")
    .addStringOption(opt =>
      opt.setName("user_id").setMaxLength(100).setDescription("The banned user: start typing a name or paste their ID").setRequired(true).setAutocomplete(true)
    )
    .addStringOption(opt =>
      opt.setName("reason").setDescription("Reason for the unban (suggestions as you type)").setMaxLength(512).setRequired(false).setAutocomplete(true)
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),

  guildOnly: true,
  userPermissions: [PermissionFlagsBits.BanMembers],
  botPermissions:  [PermissionFlagsBits.BanMembers],

  autocomplete: async (interaction: AutocompleteInteraction) => {
    const focused = interaction.options.getFocused(true);
    if (focused.name === "user_id") return respondBannedUsers(interaction);
    await interaction.respond(focused.name === "reason" ? presetSuggestions(String(focused.value ?? ""), UNBAN_REASON_PRESETS) : []);
  },

  execute: async (interaction: ChatInputCommandInteraction) => {
    const rawUserId = interaction.options.getString("user_id", true).trim();
    const userId    = rawUserId.replace(/[<@!>]/g, "").trim();
    const reason    = interaction.options.getString("reason")?.trim() || "No reason provided.";
    const guildId   = interaction.guildId!;

    if (!/^\d{17,20}$/.test(userId)) {
      return interaction.reply({ content: "❌ That doesn't look like a user ID. Pick the user from the list as you type, or paste their ID (17–20 digits).", flags: MessageFlags.Ephemeral });
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    try {
      const ban = await interaction.guild!.bans.fetch(userId).catch(() => null);

      if (!ban) {
        await interaction.editReply({
          embeds: [
            new EmbedBuilder()
              .setColor(COLORS.warn)
              .setTitle("⚠️ User Not Banned")
              .setDescription(`No active ban found for user ID \`${userId}\`.`)
              .addFields({ name: "💡 Tip", value: "The user may have already been unbanned or was never banned. Start typing in `user_id` to pick from this server's current bans.", inline: false })
              .setTimestamp(),
          ],
        });
        return;
      }

      // Temporary bans carry a "[temp:ref]" marker for the timed unban; moderators don't need to see it.
      const banReason = truncate(stripTempBanMarker(ban.reason) || "No reason recorded.", 1024);
      const confirmEmbed = new EmbedBuilder()
        .setColor(COLORS.ok)
        .setTitle("🔓 Unban Confirmation")
        .setThumbnail(ban.user.displayAvatarURL())
        .setDescription(
          `You are about to **unban** ${ban.user.tag}.\n\nThe user will **not** receive an automatic invite — you will need to send one manually if desired.`
        )
        .addFields(
          { name: "👤 User",         value: `${ban.user.tag} (\`${ban.user.id}\`)`, inline: false },
          { name: "📋 Ban Reason",   value: banReason, inline: false },
          { name: "📝 Unban Reason", value: reason, inline: false },
          { name: "🛡️ Moderator",   value: interaction.user.tag, inline: true },
        )
        .setFooter(confirmFooter())
        .setTimestamp();

      const confirmRow = new ActionRowBuilder<ButtonBuilder>().addComponents(
        new ButtonBuilder()
          .setCustomId("unban_confirm")
          .setLabel("Confirm Unban")
          .setStyle(ButtonStyle.Success)
          .setEmoji("🔓"),
        new ButtonBuilder()
          .setCustomId("unban_cancel")
          .setLabel("Cancel")
          .setStyle(ButtonStyle.Secondary)
          .setEmoji("✖️"),
      );

      const sent = await interaction.editReply({ embeds: [confirmEmbed], components: [confirmRow] });

      const collector = sent.createMessageComponentCollector({
        componentType: ComponentType.Button,
        time: 30_000,
        filter: (i) => i.user.id === interaction.user.id,
        max: 1,
      });

      collector.on("collect", (i) => void guardCollect("unban", i, async () => {
        if (i.customId === "unban_cancel") {
          await i.update({ content: `Cancelled. ${ban.user.tag} is still banned.`, embeds: [], components: [], allowedMentions: { parse: [] } });
          return;
        }

        await i.deferUpdate();
        const result = await unbanMember(interaction.guild!, userId, { id: interaction.user.id, tag: interaction.user.tag }, reason);
        forgetBanList(guildId);
        if (!result.ok) {
          await i.editReply({
            content: result.reason === "not_banned" ? "⚠️ That user is no longer banned." : "❌ Discord refused the unban. Thalor needs **Ban Members** on its role (Server Settings → Roles). Run `/diagnostics` to check.",
            embeds: [],
            components: [],
          });
          return;
        }

        const resultEmbed = new EmbedBuilder()
          .setColor(COLORS.ok)
          .setTitle("🔓 User Unbanned")
          .setThumbnail(ban.user.displayAvatarURL())
          .addFields(
            { name: "👤 User",         value: `${ban.user.tag} (<@${userId}>)`, inline: false },
            { name: "📋 Was Banned For", value: banReason.slice(0, 512), inline: false },
            { name: "📝 Unban Reason",  value: reason, inline: false },
            { name: "🛡️ Unbanned By",  value: interaction.user.tag, inline: true },
          )
          .setTimestamp();

        resultEmbed.setFooter(caseFooter(result.caseId));
        await i.editReply({ content: null, embeds: [resultEmbed], components: result.caseId ? [caseActionsRow(guildId, userId, result.caseId)] : [], allowedMentions: { parse: [] } });
      }));

      collector.on("end", safeListener("unban collector end", async (_, stopReason) => {
        if (stopReason === "time") {
          await interaction.editReply({ content: confirmationExpiredText(interaction.commandName, 30_000), embeds: [], components: [] }).catch(() => null);
        }
      }));
    } catch (err) {
      logger.error(`Failed to lookup ban for ${userId} in guild ${guildId}`, err);
      await interaction.editReply("❌ Failed to look up the ban. Check the user ID (17–20 digits), and that Thalor has **Ban Members** (Server Settings → Roles).");
    }
  },
};

export default command;
