/** Connects release announcements to discord.js: finds the channel, wraps it, and runs the startup post. */
import { randomUUID } from "crypto";
import { readFileSync } from "fs";
import { ChannelType, PermissionFlagsBits, type Client, type NewsChannel, type TextChannel } from "discord.js";
import { DASHBOARD_VERSION, VERSION } from "../../version";
import { siteUrl } from "../../config/links";
import { CHANGELOG_FILE, DASHBOARD_CHANGELOG_FILE, repoFilePath } from "../../web/changelog";
import { logger } from "../../utils/logger";
import { announceConfig, pickNamedChannel, type AnnounceConfig } from "./config";
import { announceOnStartup, type AnnounceChannel, type AnnounceDeps, type AnnounceResult } from "./service";
import { mongoAnnounceStore, type AnnounceStore } from "./store";

/** Prefix for lease owners from this process; each attempt adds its own suffix. */
const PROCESS_OWNER = randomUUID();

const NEEDED: ReadonlyArray<[bigint, string]> = [
  [PermissionFlagsBits.ViewChannel, "View Channel"],
  [PermissionFlagsBits.SendMessages, "Send Messages"],
  [PermissionFlagsBits.EmbedLinks, "Embed Links"],
  [PermissionFlagsBits.ReadMessageHistory, "Read Message History"],
];

type PostChannel = TextChannel | NewsChannel;

function isPostChannel(c: unknown): c is PostChannel {
  const type = (c as { type?: unknown } | null)?.type;
  return type === ChannelType.GuildText || type === ChannelType.GuildAnnouncement;
}

/** The discord.js channel as the announcer sees it. */
export function wrapChannel(client: Client, channel: PostChannel): AnnounceChannel {
  return {
    id: channel.id,
    isAnnouncement: channel.type === ChannelType.GuildAnnouncement,
    missingPermissions() {
      const me = client.user ? channel.permissionsFor(client.user.id) : null;
      return NEEDED.filter(([flag]) => !me?.has(flag)).map(([, name]) => name);
    },
    async recentOwnPosts(limit) {
      const messages = await channel.messages.fetch({ limit: 50 });
      return [...messages.values()]
        .filter(m => m.author.id === client.user?.id)
        .slice(0, limit)
        .map(m => ({ id: m.id, title: m.embeds[0]?.title ?? null }));
    },
    async send(payload) {
      const sent = await channel.send(payload);
      return { id: sent.id };
    },
    async crosspost(messageId) {
      const message = await channel.messages.fetch(messageId);
      await message.crosspost();
    },
  };
}

/** The configured channel, or why there is none. */
export async function resolveChannel(client: Client, config: AnnounceConfig): Promise<{ channel: PostChannel } | { skip: string }> {
  const target = config.target;
  if (target.kind === "off") return { skip: "RELEASE_ANNOUNCE_CHANNEL_ID is off" };
  if (target.kind === "channel") {
    const channel = await client.channels.fetch(target.channelId).catch(() => null);
    return isPostChannel(channel) ? { channel } : { skip: `channel ${target.channelId} is not a text or announcement channel Thalor can see` };
  }
  // Info, not a warning: the official bot relies on this lookup.
  logger.info(`Release notes: RELEASE_ANNOUNCE_CHANNEL_ID is not set, so looking for #${target.name} in the support server.`);
  const guild = client.guilds.cache.get(target.guildId);
  if (!guild) return { skip: "RELEASE_ANNOUNCE_CHANNEL_ID is not set and Thalor is not in the support server" };
  const candidates = [...guild.channels.cache.values()].map(c => ({ id: c.id, name: c.name, postable: isPostChannel(c), channel: c }));
  const hit = pickNamedChannel(candidates, target.name);
  return hit && isPostChannel(hit.channel) ? { channel: hit.channel } : { skip: `no #${target.name} channel in the support server` };
}

function readRepoFile(name: string): string {
  const path = repoFilePath(name);
  try {
    return path ? readFileSync(path, "utf8") : "";
  } catch {
    return "";
  }
}

/** Everything the announcer needs for one channel. */
export function announceDeps(client: Client, channel: PostChannel, config: AnnounceConfig, store: AnnounceStore = mongoAnnounceStore): AnnounceDeps {
  return {
    store,
    channel: wrapChannel(client, channel),
    // Per attempt, not per process: the startup post and /developer announce-release
    // can overlap in one process, and the second must see the lease as busy.
    owner: `${PROCESS_OWNER}:${randomUUID()}`,
    now: () => new Date(),
    version: VERSION,
    dashboardVersion: DASHBOARD_VERSION,
    changelog: readRepoFile(CHANGELOG_FILE),
    dashboardChangelog: readRepoFile(DASHBOARD_CHANGELOG_FILE),
    changelogUrl: siteUrl("/changelog"),
    dashboardChangelogUrl: siteUrl("/dashboard/changelog"),
    pingRoleId: config.pingRoleId,
  };
}

/**
 * Log level for a startup result. Every outcome logs at info or above, so the
 * console of each boot shows whether the release check ran and what it decided.
 */
export function resultLogLevel(status: AnnounceResult["status"]): "info" | "warn" {
  return status === "posted" || status === "already-posted" || status === "busy" ? "info" : "warn";
}

/** One log line for a startup result. */
export function logResult(result: AnnounceResult): void {
  if (resultLogLevel(result.status) === "info") logger.info(`Release notes: ${result.detail}`);
  else logger.warn(`Release notes skipped: ${result.detail}`);
}

/** Called once the client is ready. Never throws. */
export async function announceReleaseOnReady(client: Client): Promise<void> {
  try {
    const config = announceConfig();
    const found = await resolveChannel(client, config);
    if ("skip" in found) {
      logger.info(`Release notes not posted: ${found.skip}.`);
      return;
    }
    logResult(await announceOnStartup(announceDeps(client, found.channel, config)));
  } catch (err) {
    logger.warn("Release notes check failed:", err);
  }
}
