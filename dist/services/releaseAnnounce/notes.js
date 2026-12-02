"use strict";
/**
 * Release announcement content: the version compare, the raw "In short" lines
 * of one changelog release, and the embed built from them. Pure, so the post's
 * shape and Discord's embed limits are tested without a client.
 *
 * The changelog is read as Markdown, not the site's rendered HTML: Discord
 * renders the same `code`, **bold** and [links](https://…) the file uses.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.ANNOUNCE_COLOR = exports.DESCRIPTION_BUDGET = exports.EMBED_LIMITS = void 0;
exports.isVersion = isVersion;
exports.compareVersions = compareVersions;
exports.isNewer = isNewer;
exports.releaseNotes = releaseNotes;
exports.fitBullets = fitBullets;
exports.announcementTitle = announcementTitle;
exports.buildAnnouncement = buildAnnouncement;
exports.embedLength = embedLength;
/** Discord embed limits used here. */
exports.EMBED_LIMITS = { title: 256, description: 4096, fieldValue: 1024, footer: 2048, total: 6000 };
/** Description budget, well under the 4096 limit so the whole embed stays below 6000. */
exports.DESCRIPTION_BUDGET = 3500;
const DASHBOARD_FIELD_BUDGET = 900;
const SEMVER = /^(\d+)\.(\d+)\.(\d+)$/;
/** True for a plain `major.minor.patch` version. */
function isVersion(v) {
    return SEMVER.test(v.trim());
}
/** Compare two `major.minor.patch` versions: negative, zero or positive. An invalid version sorts first. */
function compareVersions(a, b) {
    const pa = SEMVER.exec(a.trim());
    const pb = SEMVER.exec(b.trim());
    if (!pa || !pb)
        return (pa ? 1 : 0) - (pb ? 1 : 0);
    for (let i = 1; i <= 3; i++) {
        const d = Number(pa[i]) - Number(pb[i]);
        if (d !== 0)
            return d;
    }
    return 0;
}
/** True when `current` is newer than `announced`; anything is newer than nothing. */
function isNewer(current, announced) {
    if (!announced)
        return isVersion(current);
    return compareVersions(current, announced) > 0;
}
const RELEASE_HEADING = /^##\s+\[([^\]]+)\](?:\s*-\s*(\d{4}-\d{2}-\d{2}))?\s*$/;
/** One release's heading date and "In short" bullets, or null when the file has no such version. */
function releaseNotes(markdown, version) {
    const lines = markdown.split(/\r?\n/);
    const start = lines.findIndex(l => RELEASE_HEADING.exec(l)?.[1] === version);
    if (start < 0)
        return null;
    const date = RELEASE_HEADING.exec(lines[start])?.[2] ?? null;
    const summary = [];
    let inShort = false;
    for (const line of lines.slice(start + 1)) {
        if (/^##\s/.test(line))
            break;
        const heading = /^###\s+(.*)$/.exec(line);
        if (heading) {
            if (inShort)
                break;
            inShort = /^in short$/i.test(heading[1].trim());
            continue;
        }
        if (!inShort)
            continue;
        const bullet = /^[-*]\s+(.*)$/.exec(line);
        if (bullet)
            summary.push(bullet[1].trim());
        else if (/^\s+\S/.test(line) && summary.length)
            summary[summary.length - 1] += ` ${line.trim()}`;
    }
    return { version, date, summary };
}
/** Bullets joined under a budget; when they don't all fit, the rest are counted in one closing line. */
function fitBullets(bullets, budget, more) {
    const out = [];
    let used = 0;
    for (let i = 0; i < bullets.length; i++) {
        let line = `- ${bullets[i]}`;
        const tail = i < bullets.length - 1 ? more(bullets.length - i - 1).length + 1 : 0;
        // A bullet too long for the whole post is shortened, not dropped, when it comes first.
        const room = budget - tail - 1;
        if (!out.length && line.length > room && room > 1)
            line = `${line.slice(0, room - 1)}…`;
        if (used + line.length + 1 + tail > budget) {
            out.push(more(bullets.length - i));
            return out.join("\n");
        }
        out.push(line);
        used += line.length + 1;
    }
    return out.join("\n");
}
exports.ANNOUNCE_COLOR = 0x5865f2;
/** The embed title for a version; also how an earlier post is recognised in the channel. */
function announcementTitle(version) {
    return `Aegis ${version}`.slice(0, exports.EMBED_LIMITS.title);
}
/** The release embed. Everything stays inside Discord's per-field and 6000-character limits. */
function buildAnnouncement(input) {
    const { bot, dashboard } = input;
    const dated = bot.date ? `Released ${bot.date}.` : "New release.";
    const more = (n) => `…and ${n} more in the [full changelog](${input.changelogUrl}).`;
    const body = bot.summary.length ? fitBullets(bot.summary, exports.DESCRIPTION_BUDGET - dated.length - 2, more) : `See the [full changelog](${input.changelogUrl}).`;
    const fields = [];
    if (dashboard) {
        const dashMore = (n) => `…and ${n} more in the [dashboard changelog](${input.dashboardChangelogUrl}).`;
        const value = dashboard.summary.length
            ? fitBullets(dashboard.summary, DASHBOARD_FIELD_BUDGET, dashMore)
            : `See the [dashboard changelog](${input.dashboardChangelogUrl}).`;
        fields.push({ name: `Dashboard ${dashboard.version}`.slice(0, 256), value: value.slice(0, exports.EMBED_LIMITS.fieldValue), inline: false });
    }
    fields.push({ name: "Full notes", value: `[Changelog](${input.changelogUrl})`.slice(0, exports.EMBED_LIMITS.fieldValue), inline: false });
    return {
        title: announcementTitle(bot.version),
        url: input.changelogUrl,
        description: `${dated}\n\n${body}`.slice(0, exports.EMBED_LIMITS.description),
        color: exports.ANNOUNCE_COLOR,
        fields,
        footer: { text: "Aegis release notes" },
    };
}
/** Total characters Discord counts toward the 6000 limit. */
function embedLength(e) {
    return e.title.length + e.description.length + e.footer.text.length + e.fields.reduce((n, f) => n + f.name.length + f.value.length, 0);
}
