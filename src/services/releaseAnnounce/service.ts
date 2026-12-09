/**
 * Posts one embed per Thalor release to the release-notes channel. On startup
 * it posts when the running version is newer than the last one recorded for
 * that channel; `/developer announce-release` reposts on request. A lease in
 * the database keeps two processes from posting the same release.
 */
import { announcementTitle, buildAnnouncement, compareVersions, isNewer, isVersion, releaseNotes, type ReleaseNotes } from "./notes";
import { ANNOUNCE_LEASE_MS, type AnnounceStore, type AnnouncedRecord } from "./store";

/** How many of the channel's recent messages by Thalor are checked for an earlier post. */
export const HISTORY_CHECK = 20;

/** The channel, reduced to what announcing needs, so tests can fake it. */
export interface AnnounceChannel {
  id: string;
  /** An announcement (news) channel, where posts can be published to followers. */
  isAnnouncement: boolean;
  /** Permissions Thalor is missing to post here, by name; empty when it can post. */
  missingPermissions(): string[];
  /** Up to `limit` of the newest messages Thalor sent here, with their first embed's title. */
  recentOwnPosts(limit: number): Promise<Array<{ id: string; title: string | null }>>;
  send(payload: AnnouncePayload): Promise<{ id: string }>;
  crosspost(messageId: string): Promise<void>;
}

export interface AnnouncePayload {
  content?: string;
  embeds: [ReturnType<typeof buildAnnouncement>];
  allowedMentions: { parse: []; roles?: string[] };
}

export interface AnnounceDeps {
  store: AnnounceStore;
  channel: AnnounceChannel;
  /** Unique per process, for the lease. */
  owner: string;
  now: () => Date;
  version: string;
  dashboardVersion: string;
  changelog: string;
  dashboardChangelog: string;
  changelogUrl: string;
  dashboardChangelogUrl: string;
  /** Role to ping with the post; null (the default) pings nobody. */
  pingRoleId: string | null;
}

export type AnnounceStatus = "posted" | "already-posted" | "busy" | "no-permission" | "no-notes" | "failed";

export interface AnnounceResult {
  status: AnnounceStatus;
  version: string;
  messageId: string | null;
  /** Plain sentence for the log or the owner's reply. */
  detail: string;
}

function payload(deps: AnnounceDeps, bot: ReleaseNotes, dashboard: ReleaseNotes | null): AnnouncePayload {
  const embed = buildAnnouncement({ bot, dashboard, changelogUrl: deps.changelogUrl, dashboardChangelogUrl: deps.dashboardChangelogUrl });
  embed.timestamp = deps.now().toISOString();
  if (!deps.pingRoleId) return { embeds: [embed], allowedMentions: { parse: [] } };
  return { content: `<@&${deps.pingRoleId}>`, embeds: [embed], allowedMentions: { parse: [], roles: [deps.pingRoleId] } };
}

/** Post the embed, publish it in an announcement channel, and record it. Crossposting is best effort. */
async function post(deps: AnnounceDeps, bot: ReleaseNotes, dashboard: ReleaseNotes | null, record: AnnouncedRecord | null): Promise<AnnounceResult> {
  const sent = await deps.channel.send(payload(deps, bot, dashboard));
  let detail = `Posted Thalor ${bot.version} in <#${deps.channel.id}>.`;
  if (deps.channel.isAnnouncement) {
    await deps.channel.crosspost(sent.id).then(
      () => { detail += " Published to following servers."; },
      (err: unknown) => { detail += ` Not published to following servers: ${err instanceof Error ? err.message : String(err)}`; },
    );
  }
  // A manual repost of an older version never moves the record backwards.
  if (!record?.version || compareVersions(bot.version, record.version) >= 0) {
    const saved = { version: bot.version, dashboardVersion: dashboard?.version ?? record?.dashboardVersion ?? deps.dashboardVersion, messageId: sent.id };
    await deps.store.save(deps.channel.id, saved, deps.now()).catch((err: unknown) => {
      detail += ` Could not record the post, so the next restart may post it again: ${err instanceof Error ? err.message : String(err)}`;
    });
  }
  return { status: "posted", version: bot.version, messageId: sent.id, detail };
}

/** The dashboard release to mention: only when the dashboard version moved since the last post. */
function dashboardNotes(deps: AnnounceDeps, record: AnnouncedRecord | null): ReleaseNotes | null {
  if (record?.dashboardVersion && compareVersions(deps.dashboardVersion, record.dashboardVersion) <= 0) return null;
  return releaseNotes(deps.dashboardChangelog, deps.dashboardVersion);
}

async function withLease(deps: AnnounceDeps, version: string, run: () => Promise<AnnounceResult>): Promise<AnnounceResult> {
  const missing = deps.channel.missingPermissions();
  if (missing.length) {
    return { status: "no-permission", version, messageId: null, detail: `Thalor can't post in <#${deps.channel.id}>: missing ${missing.join(", ")}.` };
  }
  if (!(await deps.store.claim(deps.channel.id, deps.owner, ANNOUNCE_LEASE_MS, deps.now()))) {
    return { status: "busy", version, messageId: null, detail: "Another Thalor process is posting release notes right now." };
  }
  try {
    return await run();
  } catch (err) {
    return { status: "failed", version, messageId: null, detail: `Release post failed: ${err instanceof Error ? err.message : String(err)}` };
  } finally {
    await deps.store.release(deps.channel.id, deps.owner).catch(() => undefined);
  }
}

/**
 * Startup check: post the running version once per channel. With no record
 * yet, an existing post titled for this version (one of the last 20 by Thalor)
 * counts as announced, so turning the feature on does not repeat a manual post.
 */
export function announceOnStartup(deps: AnnounceDeps): Promise<AnnounceResult> {
  const version = deps.version;
  return withLease(deps, version, async () => {
    const record = await deps.store.get(deps.channel.id);
    if (record && !isNewer(version, record.version)) {
      return { status: "already-posted", version, messageId: record.messageId, detail: `Thalor ${version} was already posted (last: ${record.version}).` };
    }
    if (!record) {
      // Posts made before the rename to Thalor carry the old "Aegis x.y.z" title.
      const titles = new Set([announcementTitle(version), `Aegis ${version}`]);
      const earlier = (await deps.channel.recentOwnPosts(HISTORY_CHECK)).find(m => m.title !== null && titles.has(m.title));
      if (earlier) {
        await deps.store.save(deps.channel.id, { version, dashboardVersion: deps.dashboardVersion, messageId: earlier.id }, deps.now());
        return { status: "already-posted", version, messageId: earlier.id, detail: `Thalor ${version} is already in the channel; recorded it.` };
      }
    }
    const bot = releaseNotes(deps.changelog, version);
    if (!bot) return { status: "no-notes", version, messageId: null, detail: `CHANGELOG.md has no section for ${version}.` };
    return post(deps, bot, dashboardNotes(deps, record), record);
  });
}

/**
 * Owner repost of one version (the running one by default), whatever the
 * record says. The dashboard field is added only for the running version.
 */
export function announceManually(deps: AnnounceDeps, requested: string | null): Promise<AnnounceResult> {
  const version = (requested ?? deps.version).trim();
  if (!isVersion(version)) {
    return Promise.resolve({ status: "no-notes", version, messageId: null, detail: `"${version.slice(0, 20)}" is not a version like 3.16.0.` });
  }
  return withLease(deps, version, async () => {
    const bot = releaseNotes(deps.changelog, version);
    if (!bot) return { status: "no-notes", version, messageId: null, detail: `CHANGELOG.md has no section for ${version}.` };
    const record = await deps.store.get(deps.channel.id);
    const dashboard = version === deps.version ? releaseNotes(deps.dashboardChangelog, deps.dashboardVersion) : null;
    return post(deps, bot, dashboard, record);
  });
}
