/**
 * The Discord side of /voice (4.10.0): the destination-channel check both
 * move and moveall use, and /voice moveall itself. The rules are in logic.ts.
 */
import {
  ChatInputCommandInteraction,
  GuildMember,
  MessageFlags,
  PermissionFlagsBits,
  escapeMarkdown,
  type GuildBasedChannel,
  type VoiceBasedChannel,
} from "discord.js";
import { sendGuildLog } from "../../../services/logging";
import { logger } from "../../../utils/logger";
import { moveAllPlan, moveAllSummary } from "./logic";

export const VOICE_LOG_COLOR = 0x5865f2;

export const isVoice = (c: GuildBasedChannel | null | undefined): c is VoiceBasedChannel =>
  Boolean(c && c.isVoiceBased());

/**
 * Why members can't be moved into this channel, or null when they can: the
 * moderator must be able to join it themselves, and Thalor needs to see it,
 * connect to it and move members there.
 */
export function destinationProblem(
  channel: VoiceBasedChannel,
  moderator: GuildMember | null,
  me: GuildMember,
): string | null {
  if (
    moderator &&
    !channel
      .permissionsFor(moderator)
      .has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.Connect])
  ) {
    return `❌ You can't join <#${channel.id}> yourself, so you can't move people into it.`;
  }
  const mine = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.Connect,
    PermissionFlagsBits.MoveMembers,
  ];
  if (!channel.permissionsFor(me).has(mine)) {
    return `❌ I need **View Channel**, **Connect** and **Move Members** in <#${channel.id}>.`;
  }
  return null;
}

/** /voice moveall: everyone Thalor may move, from one voice channel to another. */
export async function runMoveAll(
  interaction: ChatInputCommandInteraction,
  me: GuildMember,
  reason: string | null,
  audit: string,
): Promise<void> {
  const guild = interaction.guild!;
  const ephemeral = async (content: string) => {
    await interaction.reply({
      content,
      flags: MessageFlags.Ephemeral,
      allowedMentions: { parse: [] },
    });
  };
  const from = interaction.options.getChannel("from", true) as GuildBasedChannel;
  const to = interaction.options.getChannel("to", true) as GuildBasedChannel;
  if (!isVoice(from) || !isVoice(to))
    return ephemeral("❌ Both channels must be voice or stage channels.");
  if (from.id === to.id) return ephemeral("ℹ️ Pick two different channels.");
  const moderator =
    interaction.member instanceof GuildMember
      ? interaction.member
      : await guild.members.fetch(interaction.user.id).catch(() => null);
  if (!moderator) return ephemeral("❌ I couldn't look up your roles. Try again in a moment.");
  const problem = destinationProblem(to, moderator, me);
  if (problem) return ephemeral(problem);

  const plan = moveAllPlan({
    members: [...from.members.values()].map((m) => ({
      id: m.id,
      isBot: m.user.bot,
      topRolePosition: m.roles.highest.position,
    })),
    ownerId: guild.ownerId,
    moderatorId: moderator.id,
    moderatorTopPosition: moderator.roles.highest.position,
    skipBots: !(interaction.options.getBoolean("include_bots") ?? false),
  });
  if (!plan.move.length)
    return ephemeral(`ℹ️ Nobody in <#${from.id}> that I can move. ${moveAllSummary(0, 0, plan)}`);

  await interaction.deferReply();
  let moved = 0;
  let failed = 0;
  // One at a time: discord.js queues per route anyway, and this keeps the rate-limit bucket calm.
  for (const id of plan.move) {
    const member = from.members.get(id);
    if (!member?.voice.channelId) {
      failed++;
      continue;
    }
    try {
      await member.voice.setChannel(to, audit);
      moved++;
    } catch (err) {
      failed++;
      logger.debug(`voice moveall: could not move ${id} in ${guild.id}`, err);
    }
  }
  const summary = moveAllSummary(moved, failed, plan);
  await interaction.editReply({
    content: `✅ <#${from.id}> → <#${to.id}>. ${summary}`,
    allowedMentions: { parse: [] },
  });
  await sendGuildLog(
    interaction.client,
    guild.id,
    {
      title: "🔊 Voice Channel Moved",
      color: VOICE_LOG_COLOR,
      description:
        `**From:** <#${from.id}>\n**To:** <#${to.id}>\n**Result:** ${summary}\n` +
        `**Moderator:** ${escapeMarkdown(interaction.user.tag)}${reason ? `\n**Reason:** ${escapeMarkdown(reason)}` : ""}`,
    },
    "modActions",
  );
}
