/**
 * /channelinfo on the framework. The Overwrites button carries the channel id
 * in a versioned customId and reads the overwrites when pressed, so it stays
 * correct and working after the command's reply is hours old.
 */
import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  OverwriteType,
  PermissionsBitField,
  type Guild,
  type GuildBasedChannel,
} from "discord.js";
import { defineCommand, defineComponent } from "mythicalpluginmk3";
import { channelTypeLabel, slowmodeLabel, yesNo } from "../../services/lookupFormat";
import { dateAndAgo } from "../../services/infoFormat";
import { isObfuscatedChannel } from "../../utils/channels";
import { truncate } from "../../utils/safeText";
import { postAccessLabel } from "../../services/infoAccess";
import { COLORS, footer, permissionName } from "../../utils/embedStyle";
import { replyPagedList } from "../../utils/listPager";
import { channelLink } from "../../commands/shared/inputChecks";
import type { InfoConfig } from "./config";

export const CHANNEL_OVERWRITES = "channel-overwrites";
const SNOWFLAKE = /^\d{17,20}$/;

/** One permission overwrite as a list line: who, then what it allows and denies. Pure. */
export function overwriteLine(o: { id: string; type: OverwriteType; allow: bigint; deny: bigint }, everyoneId: string): string {
  const who = o.id === everyoneId ? "@everyone" : o.type === OverwriteType.Role ? `<@&${o.id}>` : `<@${o.id}>`;
  const names = (bits: bigint) => new PermissionsBitField(bits).toArray().map((f) => permissionName(f));
  const allow = names(o.allow);
  const deny = names(o.deny);
  const parts = [allow.length ? `✅ ${allow.join(", ")}` : "", deny.length ? `❌ ${deny.join(", ")}` : ""].filter(Boolean);
  return `**${who}**\n${parts.join("\n") || "No changes (neutral)"}`;
}

type Field = { name: string; value: string; inline: boolean };

/** Type-specific lines: topic and slowmode for text, bitrate and limit for voice. */
function detailFields(channel: GuildBasedChannel): Field[] {
  const out: Field[] = [];
  if ("topic" in channel && channel.topic) out.push({ name: "Topic", value: truncate(channel.topic, 1024), inline: false });
  if ("rateLimitPerUser" in channel) out.push({ name: "Slowmode", value: slowmodeLabel(channel.rateLimitPerUser), inline: true });
  if ("nsfw" in channel) out.push({ name: "Age-restricted", value: yesNo(Boolean(channel.nsfw)), inline: true });
  if (channel.type === ChannelType.GuildVoice || channel.type === ChannelType.GuildStageVoice) {
    out.push({ name: "Bitrate", value: `${Math.round(channel.bitrate / 1000)} kbps`, inline: true });
    out.push({ name: "User limit", value: channel.userLimit ? String(channel.userLimit) : "None", inline: true });
    out.push({ name: "Connected now", value: String(channel.members.size), inline: true });
  }
  if (channel.type === ChannelType.GuildCategory) out.push({ name: "Channels inside", value: String(channel.children.cache.size), inline: true });
  if ((channel.type === ChannelType.GuildForum || channel.type === ChannelType.GuildMedia) && channel.availableTags.length) {
    out.push({ name: `Tags (${channel.availableTags.length})`, value: truncate(channel.availableTags.map((t) => `\`${t.name}\``).join(" "), 1024), inline: false });
  }
  if (channel.isThread()) {
    out.push({ name: "Archived", value: yesNo(Boolean(channel.archived)), inline: true });
    if (channel.parentId) out.push({ name: "Parent", value: `<#${channel.parentId}>`, inline: true });
    if (typeof channel.memberCount === "number") out.push({ name: "Thread members", value: String(channel.memberCount), inline: true });
  }
  return out;
}

async function findChannel(guild: Guild, id: string): Promise<GuildBasedChannel | null> {
  return guild.channels.cache.get(id) ?? (await guild.channels.fetch(id).catch(() => null));
}

/**
 * True only when the member can be shown to have View Channel there. When
 * their permissions can't be worked out (member not cached and not
 * fetchable), the answer is no: members get no details about channels that
 * might be hidden from them.
 */
export async function memberCanView(channel: GuildBasedChannel, guild: Guild, userId: string): Promise<boolean> {
  if (!("permissionsFor" in channel)) return false;
  let perms = channel.permissionsFor(userId);
  if (!perms) {
    const member = await guild.members.fetch(userId).catch(() => null);
    perms = member ? channel.permissionsFor(member) : null;
  }
  return Boolean(perms?.has("ViewChannel"));
}

function overwritesOf(channel: GuildBasedChannel) {
  return "permissionOverwrites" in channel ? [...channel.permissionOverwrites.cache.values()] : [];
}

export const channelinfoCommand = defineCommand<InfoConfig>({
  name: "channelinfo",
  description: "Show a channel's type, category, topic, slowmode, permission overwrites and creation date.",
  guildOnly: true,
  cooldown: 2000,
  options: (b) =>
    b
      .addChannelOption((o) => o.setName("channel").setDescription("The channel to look up (defaults to this one)").setRequired(false))
      .addBooleanOption((o) => o.setName("private").setDescription("Only you can see the reply (default: false)").setRequired(false)),
  async run(ctx) {
    const { interaction } = ctx;
    const guild = interaction.guild;
    const picked = interaction.options.getChannel("channel") ?? interaction.channel;
    const channel = guild && picked ? await findChannel(guild, picked.id) : null;
    if (!guild || !channel) {
      await interaction.reply({ content: "❌ I couldn't find that channel in this server. Pick one from the list, or run this inside the channel.", flags: MessageFlags.Ephemeral });
      return;
    }
    if (!(await memberCanView(channel, guild, interaction.user.id))) {
      await interaction.reply({ content: "❌ You can't see that channel.", flags: MessageFlags.Ephemeral });
      return;
    }

    const overwriteCount = overwritesOf(channel).length;
    const botMember = guild.members.me;
    const botPerms = botMember && "permissionsFor" in channel ? channel.permissionsFor(botMember) : null;
    const postLabel = postAccessLabel({
      isThread: channel.isThread(),
      isPrivateThread: channel.type === ChannelType.PrivateThread,
      botInThread: channel.isThread() && botMember ? channel.members.cache.has(botMember.id) : false,
      locked: channel.isThread() ? Boolean(channel.locked) : false,
      has: (permission) => Boolean(botPerms?.has(permission)),
    });

    const embed = new EmbedBuilder()
      .setColor(COLORS.brand)
      .setTitle(`#${truncate(channel.name, 200)}`)
      .addFields(
        { name: "ID", value: `\`${channel.id}\``, inline: true },
        { name: "Type", value: channelTypeLabel(channel.type), inline: true },
        { name: "Category", value: channel.parent ? truncate(channel.parent.name, 100) : "None", inline: true },
        ...detailFields(channel),
        { name: "Permission overwrites", value: String(overwriteCount), inline: true },
        { name: "Thalor can send", value: postLabel, inline: true },
        { name: "Created", value: dateAndAgo(channel.createdTimestamp ?? Date.now()), inline: true },
      )
      .setFooter(footer(isObfuscatedChannel(channel) ? "Thalor can't view this channel, so some details may be missing." : "Overwrites button: who is allowed or denied what"));

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      new ButtonBuilder().setLabel("Open channel").setStyle(ButtonStyle.Link).setURL(channelLink(guild.id, channel.id)).setEmoji("🔗"),
      new ButtonBuilder()
        .setCustomId(ctx.customId(CHANNEL_OVERWRITES, channel.id))
        .setLabel(`Overwrites (${overwriteCount})`)
        .setStyle(ButtonStyle.Secondary)
        .setEmoji("🔐")
        .setDisabled(overwriteCount === 0),
    );
    const ephemeral = interaction.options.getBoolean("private") ?? ctx.config.privateByDefault;
    await interaction.reply({
      embeds: [embed],
      components: [row],
      allowedMentions: { parse: [] },
      ...(ephemeral ? { flags: MessageFlags.Ephemeral as const } : {}),
    });
  },
});

export const channelOverwrites = defineComponent<InfoConfig>({
  name: CHANNEL_OVERWRITES,
  version: 1,
  label: "/channelinfo",
  cooldown: 2000,
  async run(ctx) {
    const i = ctx.interaction;
    if (!i.isButton()) return;
    const channelId = ctx.args[0] ?? "";
    const channel = i.guild && SNOWFLAKE.test(channelId) ? await findChannel(i.guild, channelId) : null;
    if (!i.guild || !channel) {
      await ctx.replyPrivately("❌ That channel no longer exists.");
      return;
    }
    // Anyone can press a button on a public reply, so check the presser can see the channel too.
    if (!(await memberCanView(channel, i.guild, i.user.id))) {
      await ctx.replyPrivately("❌ You can't see that channel.");
      return;
    }
    const guild = i.guild;
    // Roles first (highest first), then members.
    const sorted = overwritesOf(channel).sort(
      (a, b) => a.type - b.type || (guild.roles.cache.get(b.id)?.position ?? 0) - (guild.roles.cache.get(a.id)?.position ?? 0),
    );
    if (!sorted.length) {
      await ctx.replyPrivately("This channel has no permission overwrites now.");
      return;
    }
    await replyPagedList(i, {
      title: `🔐 Overwrites in #${truncate(channel.name, 180)} (${sorted.length})`,
      lines: sorted.map((o) => overwriteLine({ id: o.id, type: o.type, allow: o.allow.bitfield, deny: o.deny.bitfield }, guild.id)),
      perPage: 8,
      ephemeral: true,
    });
  },
});
