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
import { autoChannelManager } from "../../services/autoChannelService";
import {
  ARCHIVE_CHOICES,
  AUTO_CHANNEL_MAX,
  autoChannelLine,
  threadTemplateProblem,
} from "../../services/autoChannelLogic";

export const command: Command = {
  data: new SlashCommandBuilder()
    .setName("autochannel")
    .setDescription("Open a thread on every new post in a channel, or auto-publish announcements.")
    .addSubcommandGroup((group) =>
      group
        .setName("thread")
        .setDescription("Auto-thread channels")
        .addSubcommand((sub) =>
          sub
            .setName("add")
            .setDescription("Open a thread on every new message in a channel")
            .addChannelOption((o) =>
              o
                .setName("channel")
                .setDescription("Text or announcement channel")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setRequired(true),
            )
            .addStringOption((o) =>
              o
                .setName("name")
                .setDescription(
                  "Thread name; {user}, {content} and {date} are filled in (default: {content})",
                )
                .setMaxLength(100),
            )
            .addIntegerOption((o) =>
              o
                .setName("archive")
                .setDescription("Archive a quiet thread after (default: 1 day)")
                .addChoices(...ARCHIVE_CHOICES),
            )
            .addBooleanOption((o) =>
              o
                .setName("include_bots")
                .setDescription("Also open threads on bot and webhook posts (default: no)"),
            ),
        )
        .addSubcommand((sub) =>
          sub
            .setName("remove")
            .setDescription("Stop opening threads in a channel")
            .addChannelOption((o) =>
              o
                .setName("channel")
                .setDescription("The channel")
                .addChannelTypes(ChannelType.GuildText, ChannelType.GuildAnnouncement)
                .setRequired(true),
            ),
        ),
    )
    .addSubcommandGroup((group) =>
      group
        .setName("publish")
        .setDescription("Auto-publish announcement channels")
        .addSubcommand((sub) =>
          sub
            .setName("add")
            .setDescription(
              "Publish every new message in an announcement channel to following servers",
            )
            .addChannelOption((o) =>
              o
                .setName("channel")
                .setDescription("Announcement channel")
                .addChannelTypes(ChannelType.GuildAnnouncement)
                .setRequired(true),
            )
            .addBooleanOption((o) =>
              o
                .setName("include_bots")
                .setDescription("Also publish bot and webhook posts, such as feeds (default: no)"),
            ),
        )
        .addSubcommand((sub) =>
          sub
            .setName("remove")
            .setDescription("Stop auto-publishing a channel")
            .addChannelOption((o) =>
              o
                .setName("channel")
                .setDescription("The channel")
                .addChannelTypes(ChannelType.GuildAnnouncement)
                .setRequired(true),
            ),
        ),
    )
    .addSubcommand((sub) =>
      sub.setName("list").setDescription("Show the auto-thread and auto-publish channels"),
    )
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels),

  guildOnly: true,
  userPermissions: [PermissionFlagsBits.ManageChannels],
  // Publishing another member's message needs Manage Messages; threads need
  // Create Public Threads, which is optional (not on the invite) and checked per channel.
  featurePermissions: [PermissionFlagsBits.ManageMessages],

  execute: async (interaction: ChatInputCommandInteraction) => {
    const group = interaction.options.getSubcommandGroup(false);
    const sub = interaction.options.getSubcommand();
    if (!group) await runList(interaction);
    else if (group === "thread")
      await (sub === "add" ? threadAdd(interaction) : threadRemove(interaction));
    else await (sub === "add" ? publishAdd(interaction) : publishRemove(interaction));
  },
};

/** The permissions Thalor is missing for a mode in a channel, as Discord names them. */
export function autoChannelBotMissing(
  perms: { has(flag: bigint): boolean } | null,
  mode: "thread" | "publish",
): string[] {
  const need: [bigint, string][] =
    mode === "thread"
      ? [
          [PermissionFlagsBits.ViewChannel, "View Channel"],
          [PermissionFlagsBits.ReadMessageHistory, "Read Message History"],
          [PermissionFlagsBits.CreatePublicThreads, "Create Public Threads"],
        ]
      : [
          [PermissionFlagsBits.ViewChannel, "View Channel"],
          [PermissionFlagsBits.SendMessages, "Send Messages"],
          [PermissionFlagsBits.ManageMessages, "Manage Messages"],
        ];
  return need.filter(([flag]) => !perms?.has(flag)).map(([, name]) => name);
}

async function channelArg(
  interaction: ChatInputCommandInteraction,
): Promise<{ channel: GuildBasedChannel; perms: { has(flag: bigint): boolean } | null } | null> {
  const guild = interaction.guild!;
  const id = interaction.options.getChannel("channel", true).id;
  const channel =
    guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
  if (!channel) return null;
  const me = guild.members.me ?? (await guild.members.fetchMe().catch(() => null));
  return { channel, perms: me ? channel.permissionsFor(me) : null };
}

/** Refuses a new channel past the cap; existing channels can always be changed. */
async function capProblem(guildId: string, channelId: string): Promise<string | null> {
  const rows = await autoChannelManager.listGuild(guildId);
  if (rows.some((r) => r.channelId === channelId) || rows.length < AUTO_CHANNEL_MAX) return null;
  return `❌ This server already has ${AUTO_CHANNEL_MAX} auto-channels. Remove one first (\`/autochannel list\`).`;
}

async function threadAdd(interaction: ChatInputCommandInteraction) {
  const arg = await channelArg(interaction);
  if (!arg)
    return interaction.reply({
      content: "❌ That channel could not be found.",
      flags: MessageFlags.Ephemeral,
    });
  const name = interaction.options.getString("name")?.trim() ?? "";
  const nameProblem = threadTemplateProblem(name);
  if (nameProblem)
    return interaction.reply({ content: nameProblem, flags: MessageFlags.Ephemeral });
  const missing = autoChannelBotMissing(arg.perms, "thread");
  if (missing.length) {
    return interaction.reply({
      content: `❌ Thalor needs ${missing.map((m) => `**${m}**`).join(", ")} in <#${arg.channel.id}> to open threads there. Create Public Threads isn't on Thalor's invite, so give it to Thalor's role in that channel first.`,
      flags: MessageFlags.Ephemeral,
    });
  }
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const cap = await capProblem(interaction.guildId!, arg.channel.id);
  if (cap) return interaction.editReply(cap);
  const row = await autoChannelManager.update(interaction.guildId!, arg.channel.id, {
    thread: true,
    threadName: name || null,
    archiveMinutes: interaction.options.getInteger("archive") ?? 1440,
    threadBots: interaction.options.getBoolean("include_bots") ?? false,
  });
  return interaction.editReply(
    row
      ? `🧵 Every new message in <#${arg.channel.id}> now gets its own thread.\n${autoChannelLine(row)}`
      : "❌ The setting could not be saved. Try again in a moment.",
  );
}

async function threadRemove(interaction: ChatInputCommandInteraction) {
  const channelId = interaction.options.getChannel("channel", true).id;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const had =
    autoChannelManager.get(channelId)?.thread ??
    (await autoChannelManager.listGuild(interaction.guildId!)).some(
      (r) => r.channelId === channelId && r.thread,
    );
  if (!had) return interaction.editReply(`ℹ️ <#${channelId}> isn't an auto-thread channel.`);
  await autoChannelManager.update(interaction.guildId!, channelId, { thread: false });
  return interaction.editReply(
    `✅ Thalor no longer opens threads in <#${channelId}>. Threads it already opened stay.`,
  );
}

async function publishAdd(interaction: ChatInputCommandInteraction) {
  const arg = await channelArg(interaction);
  if (!arg)
    return interaction.reply({
      content: "❌ That channel could not be found.",
      flags: MessageFlags.Ephemeral,
    });
  if (arg.channel.type !== ChannelType.GuildAnnouncement) {
    return interaction.reply({
      content:
        "❌ Only announcement channels can be published. Turn the channel into an announcement channel in its settings first.",
      flags: MessageFlags.Ephemeral,
    });
  }
  const missing = autoChannelBotMissing(arg.perms, "publish");
  if (missing.length)
    return interaction.reply({
      content: `❌ Thalor needs ${missing.map((m) => `**${m}**`).join(", ")} in <#${arg.channel.id}> to publish messages there.`,
      flags: MessageFlags.Ephemeral,
    });
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const cap = await capProblem(interaction.guildId!, arg.channel.id);
  if (cap) return interaction.editReply(cap);
  const row = await autoChannelManager.update(interaction.guildId!, arg.channel.id, {
    publish: true,
    publishBots: interaction.options.getBoolean("include_bots") ?? false,
  });
  return interaction.editReply(
    row
      ? `📣 New messages in <#${arg.channel.id}> are now published to following servers. Discord allows 10 per channel per hour; past that, Thalor skips until the hour is up.\n${autoChannelLine(row)}`
      : "❌ The setting could not be saved. Try again in a moment.",
  );
}

async function publishRemove(interaction: ChatInputCommandInteraction) {
  const channelId = interaction.options.getChannel("channel", true).id;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const had =
    autoChannelManager.get(channelId)?.publish ??
    (await autoChannelManager.listGuild(interaction.guildId!)).some(
      (r) => r.channelId === channelId && r.publish,
    );
  if (!had) return interaction.editReply(`ℹ️ <#${channelId}> isn't auto-published.`);
  await autoChannelManager.update(interaction.guildId!, channelId, { publish: false });
  return interaction.editReply(`✅ Thalor no longer publishes messages in <#${channelId}>.`);
}

async function runList(interaction: ChatInputCommandInteraction) {
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  const rows = await autoChannelManager.listGuild(interaction.guildId!);
  const embed = new EmbedBuilder()
    .setColor(COLORS.brand)
    .setTitle("⚙️ Auto-channels")
    .setDescription(
      rows.length
        ? rows.map(autoChannelLine).join("\n").slice(0, 4000)
        : "None yet. `/autochannel thread add` opens a thread on every post; `/autochannel publish add` publishes announcements automatically.",
    )
    .setFooter(footer(`${rows.length} of ${AUTO_CHANNEL_MAX} channels`));
  return interaction.editReply({ embeds: [embed] });
}
