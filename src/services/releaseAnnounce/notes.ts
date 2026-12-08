/**
 * Release announcement content: the version compare, the raw "In short" lines
 * of one changelog release, and the embed built from them. Pure, so the post's
 * shape and Discord's embed limits are tested without a client.
 *
 * The changelog is read as Markdown, not the site's rendered HTML: Discord
 * renders the same `code`, **bold** and [links](https://…) the file uses.
 */

/** Discord embed limits used here. */
export const EMBED_LIMITS = { title: 256, description: 4096, fieldValue: 1024, footer: 2048, total: 6000 } as const;

/** Description budget, well under the 4096 limit so the whole embed stays below 6000. */
export const DESCRIPTION_BUDGET = 3500;
const DASHBOARD_FIELD_BUDGET = 900;

const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;

/** True for a plain `major.minor.patch` version. */
export function isVersion(v: string): boolean {
  return SEMVER.test(v.trim());
}

/** Compare two `major.minor.patch` versions: negative, zero or positive. An invalid version sorts first. */
export function compareVersions(a: string, b: string): number {
  const pa = SEMVER.exec(a.trim());
  const pb = SEMVER.exec(b.trim());
  if (!pa || !pb) return (pa ? 1 : 0) - (pb ? 1 : 0);
  for (let i = 1; i <= 3; i++) {
    const d = Number(pa[i]) - Number(pb[i]);
    if (d !== 0) return d;
  }
  return 0;
}

/** True when `current` is newer than `announced`; anything is newer than nothing. */
export function isNewer(current: string, announced: string | null | undefined): boolean {
  if (!announced) return isVersion(current);
  return compareVersions(current, announced) > 0;
}

export interface ReleaseNotes {
  version: string;
  /** ISO date from the heading, or null. */
  date: string | null;
  /** The "In short" bullets as written, Markdown kept, one entry per bullet. */
  summary: string[];
}

const RELEASE_HEADING = /^##\s+\[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/;

/** One release's heading date and "In short" bullets, or null when the file has no such version. */
export function releaseNotes(markdown: string, version: string): ReleaseNotes | null {
  const lines = markdown.split(/\r?\n/);
  const start = lines.findIndex(l => RELEASE_HEADING.exec(l)?.[1] === version);
  if (start < 0) return null;
  const date = RELEASE_HEADING.exec(lines[start])?.[2] ?? null;
  const summary: string[] = [];
  let inShort = false;
  for (const line of lines.slice(start + 1)) {
    if (/^##\s/.test(line)) break;
    const heading = /^###\s+(.*)$/.exec(line);
    if (heading) {
      if (inShort) break;
      inShort = /^in short$/i.test(heading[1].trim());
      continue;
    }
    if (!inShort) continue;
    const bullet = /^[-*]\s+(.*)$/.exec(line);
    if (bullet) summary.push(bullet[1].trim());
    else if (/^\s+\S/.test(line) && summary.length) summary[summary.length - 1] += ` ${line.trim()}`;
  }
  return { version, date, summary };
}

/** Bullets joined under a budget; when they don't all fit, the rest are counted in one closing line. */
export function fitBullets(bullets: readonly string[], budget: number, more: (n: number) => string): string {
  const out: string[] = [];
  let used = 0;
  for (let i = 0; i < bullets.length; i++) {
    let line = `- ${bullets[i]}`;
    const tail = i < bullets.length - 1 ? more(bullets.length - i - 1).length + 1 : 0;
    // A bullet too long for the whole post is shortened, not dropped, when it comes first.
    const room = budget - tail - 1;
    if (!out.length && line.length > room && room > 1) line = `${line.slice(0, room - 1)}…`;
    if (used + line.length + 1 + tail > budget) {
      out.push(more(bullets.length - i));
      return out.join("\n");
    }
    out.push(line);
    used += line.length + 1;
  }
  return out.join("\n");
}

export interface AnnouncementInput {
  bot: ReleaseNotes;
  /** Dashboard release to mention, only when its version changed since the last post. */
  dashboard: ReleaseNotes | null;
  /** Public changelog page, e.g. https://example.com/changelog. */
  changelogUrl: string;
  dashboardChangelogUrl: string;
}

export interface AnnouncementEmbed {
  title: string;
  url: string;
  description: string;
  color: number;
  fields: Array<{ name: string; value: string; inline: boolean }>;
  footer: { text: string };
  timestamp?: string;
}

export const ANNOUNCE_COLOR = 0x5865f2;

/** The embed title for a version; also how an earlier post is recognised in the channel. */
export function announcementTitle(version: string): string {
  return `Thalor ${version}`.slice(0, EMBED_LIMITS.title);
}

/** The release embed. Everything stays inside Discord's per-field and 6000-character limits. */
export function buildAnnouncement(input: AnnouncementInput): AnnouncementEmbed {
  const { bot, dashboard } = input;
  const dated = bot.date ? `Released ${bot.date}.` : "New release.";
  const more = (n: number) => `…and ${n} more in the [full changelog](${input.changelogUrl}).`;
  const body = bot.summary.length ? fitBullets(bot.summary, DESCRIPTION_BUDGET - dated.length - 2, more) : `See the [full changelog](${input.changelogUrl}).`;
  const fields: AnnouncementEmbed["fields"] = [];
  if (dashboard) {
    const dashMore = (n: number) => `…and ${n} more in the [dashboard changelog](${input.dashboardChangelogUrl}).`;
    const value = dashboard.summary.length
      ? fitBullets(dashboard.summary, DASHBOARD_FIELD_BUDGET, dashMore)
      : `See the [dashboard changelog](${input.dashboardChangelogUrl}).`;
    fields.push({ name: `Dashboard ${dashboard.version}`.slice(0, 256), value: value.slice(0, EMBED_LIMITS.fieldValue), inline: false });
  }
  fields.push({ name: "Full notes", value: `[Changelog](${input.changelogUrl})`.slice(0, EMBED_LIMITS.fieldValue), inline: false });
  return {
    title: announcementTitle(bot.version),
    url: input.changelogUrl,
    description: `${dated}\n\n${body}`.slice(0, EMBED_LIMITS.description),
    color: ANNOUNCE_COLOR,
    fields,
    footer: { text: "Thalor release notes" },
  };
}

/** Total characters Discord counts toward the 6000 limit. */
export function embedLength(e: AnnouncementEmbed): number {
  return e.title.length + e.description.length + e.footer.text.length + e.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
}
