"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CHANGE_KINDS = exports.DASHBOARD_CHANGELOG_FILE = exports.CHANGELOG_FILE = exports.SUMMARY_HEADING = void 0;
exports.renderInline = renderInline;
exports.parseChangelog = parseChangelog;
exports.readChangelogFile = readChangelogFile;
exports.repoFilePath = repoFilePath;
exports.loadChangelog = loadChangelog;
exports.getChangelog = getChangelog;
exports.getDashboardChangelog = getDashboardChangelog;
exports.getReleases = getReleases;
exports.sectionKind = sectionKind;
exports.releaseCounts = releaseCounts;
exports.versionBump = versionBump;
exports.plainText = plainText;
exports.changelogJson = changelogJson;
exports.atomFeed = atomFeed;
/**
 * Reads a Keep a Changelog file and turns it into structured releases, so the
 * site can't drift from the files in the repository. CHANGELOG.md feeds
 * /changelog and /changelog.xml; DASHBOARD_CHANGELOG.md feeds
 * /dashboard/changelog.
 *
 * The parser only understands the subset of Markdown the changelog uses:
 * `## [version] - date` release headings, `### Section` headings, paragraphs,
 * `- ` list items (continuation lines indented), one level of nested `- `
 * items (indented two or more spaces under a parent item), inline code, bold,
 * inline links and reference links.
 */
const fs_1 = require("fs");
const path_1 = require("path");
function esc(s) {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
function safeHref(url) {
    const u = url.trim();
    if (/^https?:\/\//i.test(u) || u.startsWith("/") || u.startsWith("#"))
        return u;
    return null;
}
/** Inline Markdown to HTML: `code`, **bold**, [text](url) and [text] references. */
function renderInline(md, refs = new Map()) {
    // Pull code spans out first so nothing inside them is treated as Markdown.
    const codes = [];
    let s = md.replace(/`([^`]+)`/g, (_m, code) => {
        codes.push(`<code class="inline">${esc(code)}</code>`);
        return `\u0000${codes.length - 1}\u0000`;
    });
    s = esc(s);
    s = s.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
    s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, text, url) => {
        const href = safeHref(url.replace(/&amp;/g, "&"));
        return href ? `<a href="${esc(href)}">${text}</a>` : text;
    });
    s = s.replace(/\[([^\]]+)\]\[([^\]]+)\]/g, (m, text, label) => {
        const url = refs.get(label.toLowerCase());
        const href = url ? safeHref(url) : null;
        return href ? `<a href="${esc(href)}">${text}</a>` : m;
    });
    s = s.replace(/\[([^\]]+)\](?![(\[])/g, (m, text) => {
        const url = refs.get(text.toLowerCase());
        const href = url ? safeHref(url) : null;
        return href ? `<a href="${esc(href)}">${text}</a>` : m;
    });
    return s.replace(/\u0000(\d+)\u0000/g, (_m, i) => codes[Number(i)]);
}
function slug(version) {
    return version.toLowerCase() === "unreleased" ? "unreleased" : `v${version.replace(/[^\w.-]/g, "")}`;
}
/** Heading of the short, plain-English list at the top of each release. */
exports.SUMMARY_HEADING = /^in short$/i;
function parseChangelog(md) {
    const lines = md.replace(/\r\n/g, "\n").split("\n");
    // Reference-style link definitions: [label]: url
    const refs = new Map();
    for (const line of lines) {
        const m = line.match(/^\[([^\]]+)\]:\s*(\S+)\s*$/);
        if (m)
            refs.set(m[1].toLowerCase(), m[2]);
    }
    const intro = [];
    const releases = [];
    let release = null;
    let section = null;
    let para = [];
    let item = null;
    /** Nested items of the current item, each a list of wrapped lines. */
    let subs = [];
    const flushItem = () => {
        if (item && section) {
            const nested = subs.length
                ? `<ul>${subs.map(sub => `<li>${renderInline(sub.join(" "), refs)}</li>`).join("")}</ul>`
                : "";
            section.items.push(renderInline(item.join(" "), refs) + nested);
        }
        item = null;
        subs = [];
    };
    const flushPara = () => {
        if (para.length) {
            const html = renderInline(para.join(" "), refs);
            if (release)
                release.notes.push(html);
            else
                intro.push(html);
        }
        para = [];
    };
    for (const raw of lines) {
        const line = raw.trimEnd();
        if (/^\[[^\]]+\]:\s*\S+$/.test(line))
            continue; // reference definitions
        if (/^#\s/.test(line))
            continue; // the "# Changelog" title
        const rel = line.match(/^##\s+\[?([^\]\s]+)\]?(?:\s+[-–—]\s+(\d{4}-\d{2}-\d{2}))?\s*$/);
        if (rel) {
            flushItem();
            flushPara();
            const version = rel[1];
            release = {
                version,
                date: rel[2] ?? null,
                id: slug(version),
                notes: [],
                summary: [],
                sections: [],
                compareUrl: refs.get(version.toLowerCase()) ?? null,
            };
            releases.push(release);
            section = null;
            continue;
        }
        const sec = line.match(/^###\s+(.+)$/);
        if (sec && release) {
            flushItem();
            flushPara();
            const title = sec[1].trim();
            if (exports.SUMMARY_HEADING.test(title)) {
                // Items land straight in release.summary; the heading is not a change type.
                section = { title, items: release.summary };
            }
            else {
                section = { title, items: [] };
                release.sections.push(section);
            }
            continue;
        }
        const li = line.match(/^-\s+(.*)$/);
        if (li && section) {
            flushItem();
            item = [li[1]];
            continue;
        }
        if (line.trim() === "") {
            flushItem();
            flushPara();
            continue;
        }
        const nested = line.match(/^\s{2,}[-*]\s+(.*)$/);
        if (item && nested) {
            subs.push([nested[1].trim()]);
            continue;
        }
        if (item && /^\s+\S/.test(line)) {
            // A continuation line belongs to the nested item it follows, if any.
            if (subs.length)
                subs[subs.length - 1].push(line.trim());
            else
                item.push(line.trim());
            continue;
        }
        flushItem();
        para.push(line.trim());
    }
    flushItem();
    flushPara();
    return { intro, releases };
}
const EMPTY = { intro: [], releases: [] };
/** Bot changelog file name, at the repository root. */
exports.CHANGELOG_FILE = "CHANGELOG.md";
/** Dashboard changelog file name, at the repository root. */
exports.DASHBOARD_CHANGELOG_FILE = "DASHBOARD_CHANGELOG.md";
/** Parses one changelog file. A missing or unreadable file gives an empty changelog. */
function readChangelogFile(path) {
    try {
        return parseChangelog((0, fs_1.readFileSync)(path, "utf8"));
    }
    catch {
        return EMPTY;
    }
}
/**
 * Changelog files sit at the repository root. From src/web (tsx) and dist/web
 * (compiled) that is two levels up; the working directory is a fallback.
 */
function repoFilePath(fileName) {
    const candidates = [(0, path_1.join)(__dirname, "..", "..", fileName), (0, path_1.join)(process.cwd(), fileName)];
    return candidates.find((p) => (0, fs_1.existsSync)(p)) ?? null;
}
const cache = new Map();
/** Parsed changelog for a root-level file, read once per process. */
function loadChangelog(fileName) {
    const hit = cache.get(fileName);
    if (hit)
        return hit;
    const file = repoFilePath(fileName);
    const log = file ? readChangelogFile(file) : EMPTY;
    cache.set(fileName, log);
    return log;
}
/** The bot changelog (CHANGELOG.md). */
function getChangelog() {
    return loadChangelog(exports.CHANGELOG_FILE);
}
/** The dashboard changelog (DASHBOARD_CHANGELOG.md). */
function getDashboardChangelog() {
    return loadChangelog(exports.DASHBOARD_CHANGELOG_FILE);
}
/** Released versions only (skips Unreleased), newest first. */
function getReleases() {
    return getChangelog().releases.filter((r) => r.date !== null);
}
/** Display order of change types on the site. */
exports.CHANGE_KINDS = ["added", "changed", "fixed", "security", "removed", "deprecated", "known", "other"];
/** Maps a section heading ("Added", "Known limitations", ...) to its change type. */
function sectionKind(title) {
    const t = title.trim().toLowerCase();
    if (t === "added")
        return "added";
    if (t === "changed")
        return "changed";
    if (t === "fixed")
        return "fixed";
    if (t === "security")
        return "security";
    if (t === "removed")
        return "removed";
    if (t === "deprecated")
        return "deprecated";
    if (t.startsWith("known"))
        return "known";
    return "other";
}
/** Number of top-level changes in a release, per change type, plus the total. */
function releaseCounts(r) {
    const byKind = {};
    let total = 0;
    for (const s of r.sections) {
        const k = sectionKind(s.title);
        byKind[k] = (byKind[k] ?? 0) + s.items.length;
        total += s.items.length;
    }
    return { total, byKind };
}
function semverParts(v) {
    const m = v.match(/^v?(\d+)\.(\d+)\.(\d+)/);
    return m ? [Number(m[1]), Number(m[2]), Number(m[3])] : null;
}
/**
 * What kind of release `version` is compared with the release before it
 * (`previous`, the next one down the newest-first list). The oldest release is
 * "initial"; anything that is not x.y.z counts as a patch.
 */
function versionBump(version, previous) {
    const cur = semverParts(version);
    if (!previous)
        return "initial";
    const prev = semverParts(previous);
    if (!cur || !prev)
        return "patch";
    if (cur[0] !== prev[0])
        return "major";
    if (cur[1] !== prev[1])
        return "minor";
    return "patch";
}
/** Strips tags and collapses whitespace: rendered changelog HTML to plain text. */
function plainText(html) {
    return html
        .replace(/<[^>]*>/g, " ")
        .replace(/&lt;/g, "<")
        .replace(/&gt;/g, ">")
        .replace(/&quot;/g, '"')
        .replace(/&#39;/g, "'")
        .replace(/&amp;/g, "&")
        .replace(/\s+/g, " ")
        .trim();
}
/** Changelog as JSON for /changelog.json: plain text and HTML per change, released versions only. */
function changelogJson(base) {
    const map = (log, path) => log.releases.filter((r) => r.date !== null).map((r) => ({
        version: r.version,
        date: r.date,
        url: `${base}${path}#${r.id}`,
        compareUrl: r.compareUrl,
        summary: r.summary.map(plainText),
        notes: r.notes.map(plainText),
        sections: r.sections.map((s) => ({
            title: s.title,
            kind: sectionKind(s.title),
            items: s.items.map((html) => ({ text: plainText(html), html })),
        })),
    }));
    return { version: 1, bot: map(getChangelog(), "/changelog"), dashboard: map(getDashboardChangelog(), "/dashboard/changelog") };
}
function xml(s) {
    return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
/** Atom feed of released versions. `base` is the site origin ("" for relative links). */
function atomFeed(base) {
    const releases = getReleases();
    const updated = releases[0]?.date ?? "2026-01-01";
    const entries = releases
        .map((r) => {
        const link = `${base}/changelog#${r.id}`;
        const html = [
            ...(r.summary.length ? [`<ul>${r.summary.map((i) => `<li>${i}</li>`).join("")}</ul>`] : []),
            ...r.notes.map((n) => `<p>${n}</p>`),
            ...r.sections.map((s) => `<h3>${esc(s.title)}</h3><ul>${s.items.map((i) => `<li>${i}</li>`).join("")}</ul>`),
        ].join("");
        return `  <entry>
    <title>Aegis ${xml(r.version)}</title>
    <id>${xml(link)}</id>
    <link rel="alternate" type="text/html" href="${xml(link)}"/>
    <updated>${xml(r.date ?? updated)}T00:00:00Z</updated>
    <content type="html"><![CDATA[${html.replace(/]]>/g, "]]&gt;")}]]></content>
  </entry>`;
    })
        .join("\n");
    return `<?xml version="1.0" encoding="utf-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Aegis changelog</title>
  <subtitle>Release history for the Aegis Discord bot</subtitle>
  <id>${xml(base + "/changelog.xml")}</id>
  <link rel="self" type="application/atom+xml" href="${xml(base + "/changelog.xml")}"/>
  <link rel="alternate" type="text/html" href="${xml(base + "/changelog")}"/>
  <updated>${xml(updated)}T00:00:00Z</updated>
${entries}
</feed>
`;
}
