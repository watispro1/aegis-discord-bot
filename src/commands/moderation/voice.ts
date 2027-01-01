/**
 * /voice (4.10.0): voice-channel moderation. Disconnect, move, server-mute
 * and server-deafen one member, or move everyone from one voice channel to
 * another. Each action is logged to the mod log (modActions); mute, deafen
 * and move offer a 60-second Undo. Thalor needs Move, Mute or Deafen Members
 * only for the subcommand that uses it, so those are optional permissions and
 * not on the invite (see OPTIONAL_BOT_PERMISSIONS).
 */
import {
  ChannelType,
  ChatInputCommandInteraction,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  SlashCommandBuilder,
  escapeMarkdown,
  type AutocompleteInteraction,
  type GuildBasedChannel,
  type VoiceBasedChannel,
} from "discord.js";
import { Command } from "../../types/discord";
import { isRoleHierarchyValid } from "../../permissions/hierarchy";
import { hierarchyRefusalText } from "../../permissions/hierarchyExplain";
import { sendGuildLog } from "../../services/logging";
import { auditReason } from "../../utils/safeText";
import { logger } from "../../utils/logger";
import { offerQuickUndo, quickUndoId, quickUndoRow } from "../../utils/quickUndo";
import { VOICE_REASON_PRESETS, presetSuggestions } from "./lib/presets";
import { VOICE_LOG_COLOR, destinationProblem, isVoice, runMoveAll } from "./voice/moveAll";
import { voiceActionVerb, voicePermission, voicePlan, type VoiceAction } from "./voice/logic";

const VOICE_CHANNEL_TYPES = [ChannelType.GuildVoice, ChannelType.GuildStageVoice] as const;

function addReason(sub: import("discord.js").SlashCommandSubcommandBuilder) {
  return sub.addStringOption((o) =>
    o
      .setName("reason")
      .setDescription("Why (audit log and mod log; suggestions as you type)")
      .setMaxLength(256)
      .setAutocomplete(true)
      .setRequired(false),
  );
}

function memberSub(name: VoiceAction, description: string) {
  return (sub: import("discord.js").SlashCommandSubcommandBuilder) =>
    addReason(
      sub
        .setName(name)
        .setDescription(description)
        .addUserOption((o) =>
          o.setName("user").setDescription("The member in voice").setRequired(true),
        ),
    );
}

/** Apply one action to a member (destination is required for move). */
async function apply(
  member: GuildMember,
  action: VoiceAction,
  reason: string,
  destination?: VoiceBasedChannel,
): Promise<void> {
  switch (action) {
    case "disconnect":
      await member.voice.disconnect(reason);
      return;
    case "move":
      await member.voice.setChannel(destination!, reason);
      return;
    case "mute":
      await member.voice.setMute(true, reason);
      return;
    case "unmute":
      await member.voice.setMute(false, reason);
      return;
    case "deafen":
      await member.voice.setDeaf(true, reason);
      return;
    case "undeafen":
      await member.voice.setDeaf(false, reason);
      return;
  }
}

const UNDO: Partial<Record<VoiceAction, VoiceAction>> = {
  mute: "unmute",
  unmute: "mute",
  deafen: "undeafen",
  undeafen: "deafen",
  move: "move",
};

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("voice")
    .setDescription(
      "Voice moderation: disconnect, move, server-mute or deafen members, or move a whole channel.",
    )
    .addSubcommand(memberSub("disconnect", "Disconnect a member from voice"))
    .addSubcommand((sub) =>
      addReason(
        sub
          .setName("move")
          .setDescription("Move a member to another voice channel")
          .addUserOption((o) =>
            o.setName("user").setDescription("The member in voice").setRequired(true),
          )
          .addChannelOption((o) =>
            o
              .setName("channel")
              .setDescription("Where to move them")
              .addChannelTypes(...VOICE_CHANNEL_TYPES)
              .setRequired(true),
          ),
      ),
    )
    .addSubcommand(memberSub("mute", "Server-mute a member in voice"))
    .addSubcommand(memberSub("unmute", "Lift a member's server mute"))
    .addSubcommand(memberSub("deafen", "Server-deafen a member in voice"))
    .addSubcommand(memberSub("undeafen", "Lift a member's server deafen"))
    .addSubcommand((sub) =>
      addReason(
        sub
          .setName("moveall")
          .setDescription("Move everyone from one voice channel to another (up to 50 at a time)")
          .addChannelOption((o) =>
            o
              .setName("from")
              .setDescription("The channel to empty")
              .addChannelTypes(...VOICE_CHANNEL_TYPES)
              .setRequired(true),
          )
          .addChannelOption((o) =>
            o
              .setName("to")
              .setDescription("Where everyone goes")
              .addChannelTypes(...VOICE_CHANNEL_TYPES)
              .setRequired(true),
          )
          .addBooleanOption((o) =>
            o
              .setName("include_bots")
              .setDescription("Move bots too, such as music bots (default: no)")
              .setRequired(false),
          ),
      ),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.MoveMembers),

  guildOnly: true,
  // Each subcommand checks its own permission (Move, Mute or Deafen Members) for the moderator and for Thalor.

  autocomplete: async (interaction: AutocompleteInteraction) => {
    const focused = interaction.options.getFocused(true);
    await interaction.respond(
      focused.name === "reason"
        ? presetSuggestions(String(focused.value ?? ""), VOICE_REASON_PRESETS)
        : [],
    );
  },

  execute: async (interaction: ChatInputCommandInteraction) => {
    const guild = interaction.guild;
    if (!guild) return;
    const sub = interaction.options.getSubcommand() as VoiceAction | "moveall";
    const reason = interaction.options.getString("reason")?.trim() || null;
    const need = voicePermission(sub);

    if (!interaction.memberPermissions?.has(need.flag)) {
      await interaction.reply({
        content: `❌ You need **${need.label}** to use \`/voice ${sub}\`.`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
    if (!me?.permissions.has(need.flag)) {
      await interaction.reply({
        content: `❌ I need **${need.label}** for \`/voice ${sub}\`. Give it to my role in Server Settings → Roles (it's optional, so it isn't on my invite).`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const audit = auditReason(`${reason ?? "No reason given"} | By ${interaction.user.tag}`);

    if (sub === "moveall") return runMoveAll(interaction, me, reason, audit);

    const action: VoiceAction = sub;
    const user = interaction.options.getUser("user", true);
    const target =
      (interaction.options.getMember("user") as GuildMember | null) ??
      (await guild.members.fetch(user.id).catch(() => null));
    if (!target) {
      await interaction.reply({
        content: "❌ That user isn't a member of this server.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const destination =
      action === "move"
        ? (interaction.options.getChannel("channel", true) as GuildBasedChannel)
        : undefined;
    if (destination && !isVoice(destination)) {
      await interaction.reply({
        content: "❌ Pick a voice or stage channel.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    const plan = voicePlan({
      action,
      moderatorId: interaction.user.id,
      destinationId: destination?.id ?? null,
      target: {
        id: target.id,
        channelId: target.voice.channelId,
        serverMute: Boolean(target.voice.serverMute),
        serverDeaf: Boolean(target.voice.serverDeaf),
      },
    });
    if (!plan.ok) {
      await interaction.reply({
        content: `${plan.kind === "noop" ? "ℹ️" : "❌"} ${plan.message}`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    // Moving yourself needs no seniority; everything else does, like /timeout.
    if (
      target.id !== interaction.user.id &&
      !(await isRoleHierarchyValid(interaction.client, guild.id, interaction.user.id, target.id))
    ) {
      await interaction.reply({
        content: await hierarchyRefusalText(
          guild,
          "you",
          interaction.user.id,
          target.id,
          action === "move" ? "move" : action,
          target.user.tag,
        ),
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    if (isVoice(destination)) {
      const moderator = interaction.member instanceof GuildMember ? interaction.member : null;
      const problem = destinationProblem(destination, moderator, me);
      if (problem) {
        await interaction.reply({ content: problem, flags: MessageFlags.Ephemeral });
        return;
      }
    }

    const fromChannelId = target.voice.channelId;
    await interaction.deferReply();
    try {
      await apply(target, action, audit, isVoice(destination) ? destination : undefined);
    } catch (err) {
      logger.warn(`voice ${action} failed for ${target.id} in ${guild.id}`, err);
      await interaction.editReply({
        content: `❌ I couldn't do that. Check that I have **${need.label}** in their voice channel${destination ? " and the destination" : ""}.`,
      });
      return;
    }

    const tag = escapeMarkdown(target.user.tag);
    const verb = voiceActionVerb(action);
    const where = action === "move" && destination ? ` → <#${destination.id}>` : "";
    const inverse = UNDO[action];
    const undoId = quickUndoId(interaction.id);
    const sent = await interaction.editReply({
      content: `✅ ${verb} **${tag}**${where}.${reason ? ` Reason: ${escapeMarkdown(reason)}` : ""}`,
      allowedMentions: { parse: [] },
      components: inverse ? [quickUndoRow(undoId)] : [],
    });
    if (inverse) {
      offerQuickUndo(interaction, {
        message: sent,
        customId: undoId,
        actionAtMs: Date.now(),
        undo: async () => {
          const member = await guild.members.fetch(target.id).catch(() => null);
          if (!member?.voice.channelId)
            return { ok: false, message: "❌ They left voice, so there is nothing to undo." };
          // Roles may have changed in the last minute: same check as the action itself.
          if (
            member.id !== interaction.user.id &&
            !(await isRoleHierarchyValid(
              interaction.client,
              guild.id,
              interaction.user.id,
              member.id,
            ))
          )
            return { ok: false, message: "❌ You no longer outrank them, so I can't undo that." };
          const back =
            action === "move" && fromChannelId
              ? guild.channels.cache.get(fromChannelId)
              : undefined;
          if (action === "move" && !isVoice(back))
            return { ok: false, message: "❌ The channel they came from is gone." };
          await apply(
            member,
            inverse,
            auditReason(`Undo by ${interaction.user.tag}`),
            isVoice(back) ? back : undefined,
          );
          return { ok: true, message: `↩️ Undone for **${tag}**.` };
        },
      });
    }
    await sendGuildLog(
      interaction.client,
      guild.id,
      {
        title: `🔊 Voice: ${verb}`,
        color: VOICE_LOG_COLOR,
        description: `**User:** ${tag} (<@${target.id}>)${fromChannelId ? `\n**Channel:** <#${fromChannelId}>${where}` : ""}\n**Moderator:** ${escapeMarkdown(interaction.user.tag)}${reason ? `\n**Reason:** ${escapeMarkdown(reason)}` : ""}`,
      },
      "modActions",
    );
  },
};
