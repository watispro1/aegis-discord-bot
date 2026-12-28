/**
 * Public /changelog/archive page: every bot release in one compact list
 * (version, date, number of changes and its first "In short" line), each
 * linked to its full notes at /changelog#v<version>, plus a full-text search
 * across all release notes that works without JavaScript (`?q=`).
 */
import { getChangelog, plainText, releaseCounts, type ChangelogRelease } from "../changelog";
import { type SiteConfig, breadcrumb, escapeHtml, fmtNum, page } from "./shared";

/** Plain text of everything in a release, for searching. */
export function releaseText(r: ChangelogRelease): string {
  return plainText(
    [r.version, ...r.summary, ...r.notes, ...r.sections.flatMap((s) => [s.title, ...s.items])].join(
      " ",
    ),
  ).toLowerCase();
}

/** Releases whose notes contain every word of `query` (case-insensitive). All of them for an empty query. */
export function searchReleases(
  releases: readonly ChangelogRelease[],
  query: string,
): ChangelogRelease[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean).slice(0, 8);
  if (!words.length) return [...releases];
  return releases.filter((r) => {
    const text = releaseText(r);
    return words.every((w) => text.includes(w));
  });
}

function firstQuery(raw: unknown): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === "string" ? v.trim().slice(0, 100) : "";
}

export function renderChangelogArchive(
  cfg: SiteConfig,
  query: Record<string, unknown> = {},
  releases: readonly ChangelogRelease[] = getChangelog().releases.filter((r) => r.date),
): string {
  const q = firstQuery(query.q);
  const shown = searchReleases(releases, q);
  const rows = shown
    .map((r) => {
      const counts = releaseCounts(r);
      const lead = r.summary[0] ? plainText(r.summary[0]) : "";
      return `<tr>
        <th scope="row"><a href="/changelog#${escapeHtml(r.id)}">${escapeHtml(r.version)}</a></th>
        <td data-label="Date"><time datetime="${escapeHtml(r.date ?? "")}">${escapeHtml(r.date ?? "")}</time></td>
        <td data-label="Changes">${fmtNum(counts.total)}</td>
        <td data-label="In short">${escapeHtml(lead)}</td>
      </tr>`;
    })
    .join("\n      ");
  const result = q
    ? `<p class="archive-count" role="status">${fmtNum(shown.length)} of ${fmtNum(releases.length)} releases mention “${escapeHtml(q)}”. <a href="/changelog/archive">Show all</a></p>`
    : `<p class="archive-count">${fmtNum(releases.length)} releases, newest first.</p>`;

  const body = `
<div class="wrap">
  ${breadcrumb("Changelog archive")}
  <div class="page-head">
    <h1>Changelog archive</h1>
    <p class="lead">Every Thalor release on one page. Search all the release notes at once, for example to find when a command or setting shipped; each version links to its full notes on <a href="/changelog">What's new</a>.</p>
  </div>
  <form class="notfound-search archive-search" role="search" action="/changelog/archive" method="get">
    <label class="visually-hidden" for="archive-q">Search every release</label>
    <input id="archive-q" name="q" type="search" value="${escapeHtml(q)}" placeholder="Search every release, e.g. sticky or 4.2" autocomplete="off" spellcheck="false" maxlength="100">
    <button class="btn" type="submit">Search</button>
  </form>
  ${result}
  ${
    shown.length
      ? `<div class="table-wrap archive-table">
    <table>
      <thead><tr><th scope="col">Version</th><th scope="col">Date</th><th scope="col">Changes</th><th scope="col">In short</th></tr></thead>
      <tbody>
      ${rows}
      </tbody>
    </table>
  </div>`
      : `<p class="empty-state"><strong>Nothing matches.</strong> Try one word, or a version number.</p>`
  }
  <p><a class="text-link" href="/changelog">&larr; What's new</a> · <a class="text-link" href="/changelog/commands">Command history</a> · <a class="text-link" href="/changelog.xml">Get updates by RSS</a></p>
</div>`;

  return page(cfg, {
    title: "Changelog archive | Thalor",
    description: "Every Thalor release in one list, with a search across all the release notes.",
    path: "/changelog/archive",
    body,
  });
}
