/**
 * Gateway wiring for the opt-in channel and member features: sticky messages,
 * auto-thread and auto-publish channels, and nickname cleanup (dehoist).
 *
 * Kept out of client.ts so each feature registers its own listeners. Every
 * handler is a no-op for a server that has not turned the feature on: the
 * channel features check an in-memory index of configured channels, and
 * dehoisting reads a cached per-server switch that defaults to off.
 */
import {
  ChannelType,
  Events,
  MessageType,
  PermissionFlagsBits,
  type Client,
  type GuildBasedChannel,
} from "discord.js";
import { safeListener } from "../../utils/safeListener";
import { logger } from "../../utils/logger";
import { mongoReady, stickyManager, type StickyRow } from "../../services/stickyService";
import { stickyPayload } from "../../services/stickyLogic";
import { autoChannelManager } from "../../services/autoChannelService";
import { dehoistOnMemberEvent } from "../../services/dehoistService";

/** How often to retry loading the channel indexes while MongoDB is not yet connected. */
const INDEX_RETRY_MS = 60_000;

/** Ordinary members' messages and replies; joins, pins and boosts are system messages. */
export function isSystemMessage(type: MessageType): boolean {
  return type !== MessageType.Default && type !== MessageType.Reply;
}

type SendableGuildChannel = Extract<GuildBasedChannel, { send: unknown }>;

function textChannel(client: Client, channelId: string): SendableGuildChannel | null {
  const ch = client.channels.cache.get(channelId);
  if (!ch || ch.isDMBased() || !ch.isTextBased() || !ch.isSendable()) return null;
  return ch;
}

function botCan(channel: GuildBasedChannel, ...flags: bigint[]): boolean {
  const me = channel.guild.members.me;
  const perms = me ? channel.permissionsFor(me) : null;
  return Boolean(perms && flags.every((f) => perms.has(f)));
}

async function postSticky(client: Client, row: StickyRow): Promise<string | null> {
  const channel = textChannel(client, row.channelId);
  if (!channel) return null;
  const needs = [
    PermissionFlagsBits.ViewChannel,
    PermissionFlagsBits.SendMessages,
    ...(row.embed ? [PermissionFlagsBits.EmbedLinks] : []),
  ];
  if (!botCan(channel, ...needs)) return null;
  const sent = await channel.send({
    ...stickyPayload(row.content, row.embed),
    allowedMentions: { parse: [] },
  });
  return sent.id;
}

async function deleteMessage(client: Client, channelId: string, messageId: string): Promise<void> {
  const channel = textChannel(client, channelId);
  if (!channel || !("messages" in channel)) return;
  await channel.messages.delete(messageId).catch(() => undefined);
}

async function startThread(
  client: Client,
  channelId: string,
  messageId: string,
  name: string,
  archive: 60 | 1440 | 4320 | 10080,
): Promise<boolean> {
  const channel = textChannel(client, channelId);
  if (
    !channel ||
    (channel.type !== ChannelType.GuildText && channel.type !== ChannelType.GuildAnnouncement)
  )
    return false;
  if (
    !botCan(
      channel,
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.CreatePublicThreads,
      PermissionFlagsBits.ReadMessageHistory,
    )
  )
    return false;
  await channel.threads.create({
    startMessage: messageId,
    name,
    autoArchiveDuration: archive,
    reason: "Thalor auto-thread channel",
  });
  return true;
}

async function crosspost(client: Client, channelId: string, messageId: string): Promise<boolean> {
  const channel = textChannel(client, channelId);
  if (!channel || channel.type !== ChannelType.GuildAnnouncement) return false;
  if (
    !botCan(
      channel,
      PermissionFlagsBits.ViewChannel,
      PermissionFlagsBits.SendMessages,
      PermissionFlagsBits.ManageMessages,
    )
  )
    return false;
  await channel.messages.crosspost(messageId);
  return true;
}

/** Loads the sticky and auto-channel indexes, retrying until MongoDB answers. */
export function loadFeatureIndexes(retryMs = INDEX_RETRY_MS): void {
  const attempt = async () => {
    if (!mongoReady()) return false;
    const [stickies, autos] = await Promise.all([stickyManager.load(), autoChannelManager.load()]);
    if (stickies || autos)
      logger.info(`Channel features: ${stickies} sticky message(s), ${autos} auto-channel(s).`);
    return true;
  };
  const run = () => {
    attempt()
      .then((ok) => {
        if (!ok) setTimeout(run, retryMs).unref?.();
      })
      .catch((err) => {
        logger.warn("Channel feature index load failed; retrying:", err);
        setTimeout(run, retryMs).unref?.();
      });
  };
  run();
}

export function registerChannelFeatureEvents(client: Client): void {
  stickyManager.attach({
    post: (row) => postSticky(client, row),
    remove: (channelId, messageId) => deleteMessage(client, channelId, messageId),
    botUserId: () => client.user?.id ?? null,
  });
  autoChannelManager.attach({
    startThread: (c, m, n, a) => startThread(client, c, m, n, a),
    crosspost: (c, m) => crosspost(client, c, m),
    botUserId: () => client.user?.id ?? null,
  });

  client.once(Events.ClientReady, () => loadFeatureIndexes());

  client.on(
    Events.MessageCreate,
    safeListener("channelFeatures:messageCreate", async (message) => {
      if (!message.guildId) return;
      const sticky = stickyManager.has(message.channelId);
      const auto = autoChannelManager.get(message.channelId);
      if (!sticky && !auto) return;
      const system = isSystemMessage(message.type);
      if (sticky)
        stickyManager.onMessage({
          channelId: message.channelId,
          authorId: message.author.id,
          system,
        });
      if (auto) {
        await autoChannelManager
          .onMessage({
            channelId: message.channelId,
            messageId: message.id,
            content: message.content ?? "",
            userName:
              message.member?.displayName ?? message.author.globalName ?? message.author.username,
            authorId: message.author.id,
            authorIsBot: message.author.bot,
            webhook: Boolean(message.webhookId),
            system,
            inThread: message.channel.isThread(),
            hasThread: message.hasThread,
            crosspostable: message.crosspostable,
          })
          .catch((err) =>
            logger.warn(`Auto-channel failed in ${message.guildId}/${message.channelId}:`, err),
          );
      }
    }),
  );

  client.on(
    Events.ChannelDelete,
    safeListener("channelFeatures:channelDelete", async (channel) => {
      if (channel.isDMBased()) return;
      if (stickyManager.has(channel.id))
        await stickyManager.clear(channel.id).catch(() => undefined);
      if (autoChannelManager.get(channel.id))
        await autoChannelManager.remove(channel.id).catch(() => undefined);
    }),
  );

  client.on(
    Events.GuildMemberAdd,
    safeListener("channelFeatures:memberAdd", async (member) => {
      await dehoistOnMemberEvent(member).catch((err) =>
        logger.warn(`Dehoist on join failed in ${member.guild.id}:`, err),
      );
    }),
  );

  client.on(
    Events.GuildMemberUpdate,
    safeListener("channelFeatures:memberUpdate", async (oldMember, newMember) => {
      await dehoistOnMemberEvent(newMember, oldMember).catch((err) =>
        logger.warn(`Dehoist on update failed in ${newMember.guild.id}:`, err),
      );
    }),
  );
}
