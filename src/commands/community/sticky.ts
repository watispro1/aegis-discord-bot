import {
  SlashCommandBuilder,
  ChatInputCommandInteraction,
  PermissionFlagsBits,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  type GuildBasedChannel,
} from "discord.js";
import { Command } from "../../types/discord";
import { COLORS, footer } from "../../utils/embedStyle";
import { memberPermsIn, postRefusal } from "../../utils/channelAccess";
import { premiumLimit } from "../../services/premium";
import { premiumUpsell } from "../../services/premiumLimits";
import { mongoStickyStore, stickyManager } from "../../services/stickyService";
import { STICKY_MAX_LENGTH, normalizeStickyText, stickyListLine } from "../../services/stickyLogic";

const CHANNEL_TYPES = [ChannelType.GuildText, ChannelType.GuildAnnouncement] as const;

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("sticky")
    .setDescription("Keep a message at the bottom of a channel (rules, a how-to, a link).")
    .addSubcommand((sub) =>
      sub
        .setName("set")
        .setDescription("Set or replace a channel's sticky message")
        .addStringOption((o) =>
          o
            .setName("message")
            .setDescription(
              `The text to keep at the bottom. Type \\n for a new line (up to ${STICKY_MAX_LENGTH} characters)`,
            )
            .setMaxLength(STICKY_MAX_LENGTH)
            .setRequired(true),
        )
        .addChannelOption((o) =>
          o
            .setName("channel")
            .setDescription("Channel (default: this one)")
            .addChannelTypes(...CHANNEL_TYPES),
        )
        .addStringOption((o) =>
          o
            .setName("style")
            .setDescription("How it looks (default: card)")
            .addChoices(
              { name: "Card (embed)", value: "card" },
              { name: "Plain text", value: "text" },
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub
        .setName("remove")
        .setDescription("Stop a channel's sticky message and delete its last copy")
        .addChannelOption((o) =>
          o
            .setName("channel")
            .setDescription("Channel (default: this one)")
            .addChannelTypes(...CHANNEL_TYPES),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("list").setDescription("Show every sticky message in this server"),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),

  guildOnly: true,
  userPermissions: [PermissionFlagsBits.ManageMessages],

  execute: async (interaction: ChatInputCommandInteraction) => {
    const sub = interaction.options.getSubcommand();
    if (sub === "set") await runSet(interaction);
    else if (sub === "remove") await runRemove(interaction);
    else await runList(interaction);
  },
};

function pickChannel(interaction: ChatInputCommandInteraction): GuildBasedChannel | null {
  const picked = interaction.options.getChannel("channel");
  const id = picked?.id ?? interaction.channelId;
  const channel = interaction.guild!.channels.cache.get(id) ?? null;
  if (!channel || !(CHANNEL_TYPES as readonly ChannelType[]).includes(channel.type)) return null;
  return channel;
}

/** What Thalor is missing to post the sticky in a channel; null when it can. */
export function stickyBotProblem(
  perms: { has(flag: bigint): boolean } | null,
  channelId: string,
  embed: boolean,
): string | null {
  const need: [bigint, string][] = [
    [PermissionFlagsBits.ViewChannel, "View Channel"],
    [PermissionFlagsBits.SendMessages, "Send Messages"],
    ...(embed ? [[PermissionFlagsBits.EmbedLinks, "Embed Links"] as [bigint, string]] : []),
  ];
  const missing = need.filter(([flag]) => !perms?.has(flag)).map(([, name]) => `**${name}**`);
  return missing.length
    ? `❌ Thalor needs ${missing.join(", ")} in <#${channelId}> to post a sticky message there.`
    : null;
}

async function runSet(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild!;
  const channel = pickChannel(interaction);
  if (!channel)
    return interaction.reply({
      content: "❌ Pick a text or announcement channel.",
      flags: MessageFlags.Ephemeral,
    });
  const text = normalizeStickyText(interaction.options.getString("message", true));
  if (!text.ok) return interaction.reply({ content: text.error, flags: MessageFlags.Ephemeral });
  const embed = (interaction.options.getString("style") ?? "card") === "card";

  const refusal = postRefusal(await memberPermsIn(interaction, channel.id), channel.id);
  if (refusal)
    return interaction.reply({ content: `❌ ${refusal}`, flags: MessageFlags.Ephemeral });
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  const botProblem = stickyBotProblem(me ? channel.permissionsFor(me) : null, channel.id, embed);
  if (botProblem) return interaction.reply({ content: botProblem, flags: MessageFlags.Ephemeral });

  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const existing = await mongoStickyStore.listGuild(guild.id);
  const max = await premiumLimit(guild.id, "stickyMessages");
  const replacing = existing.some((r) => r.channelId === channel.id);
  if (!replacing && existing.length >= max) {
    return interaction.editReply(
      `❌ This server already has ${existing.length} of ${max} sticky messages. Remove one with \`/sticky remove\` first.${premiumUpsell("stickyMessages", max)}`,
    );
  }

  const row = await mongoStickyStore.upsert({
    guildId: guild.id,
    channelId: channel.id,
    content: text.text,
    embed,
    createdBy: interaction.user.id,
  });
  if (!row)
    return interaction.editReply(
      "❌ The sticky message could not be saved. Try again in a moment.",
    );
  stickyManager.track(guild.id, channel.id);
  const posted = await stickyManager.repost(channel.id).catch(() => null);
  return interaction.editReply(
    posted
      ? `📌 ${replacing ? "Updated" : "Set"} the sticky message in <#${channel.id}>. Thalor moves it back to the bottom a few seconds after people post.`
      : `📌 Saved the sticky message for <#${channel.id}>, but the first copy could not be posted yet. It goes up after the next message there.`,
  );
}

async function runRemove(interaction: ChatInputCommandInteraction) {
  const channel = pickChannel(interaction);
  const channelId =
    channel?.id ?? interaction.options.getChannel("channel")?.id ?? interaction.channelId;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const removed = await stickyManager.clear(channelId);
  return interaction.editReply(
    removed
      ? `🗑️ Removed the sticky message from <#${channelId}>.`
      : `ℹ️ <#${channelId}> has no sticky message. \`/sticky list\` shows the ones this server has.`,
  );
}

async function runList(interaction: ChatInputCommandInteraction) {
  const guild = interaction.guild!;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rows = await mongoStickyStore.listGuild(guild.id);
  const max = await premiumLimit(guild.id, "stickyMessages");
  const embed = new EmbedBuilder()
    .setColor(COLORS.brand)
    .setTitle("📌 Sticky messages")
    .setDescription(
      rows.length
        ? rows.map(stickyListLine).join("\n").slice(0, 4000)
        : "None yet. `/sticky set message:<text>` keeps a message at the bottom of a channel.",
    )
    .setFooter(footer(`${rows.length} of ${max} used`));
  return interaction.editReply({ embeds: [embed] });
}
