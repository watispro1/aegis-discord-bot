/**
 * Public /changelog/commands page: a command-centric view of CHANGELOG.md.
 * Groups every Added, Changed, Fixed, or Removed release note that mentions a
 * slash command, one card per command, filterable without JavaScript (`?q=`).
 */
import { getChangelog, plainText, type ChangelogRelease } from "../changelog";
import { buildCatalog } from "../catalog";
import { type SiteConfig, breadcrumb, escapeHtml as esc, fmtNum, page } from "./shared";

export type CommandChangeKind = "Added" | "Changed" | "Fixed" | "Removed" | "Security";

export interface CommandChangeEntry {
  readonly version: string;
  readonly releaseId: string;
  readonly date: string;
  readonly kind: CommandChangeKind;
  readonly text: string;
}

export interface CommandHistoryGroup {
  readonly name: string;
  readonly active: boolean;
  readonly entries: readonly CommandChangeEntry[];
}

const TRACKED_SECTIONS = new Set<CommandChangeKind>([
  "Added",
  "Changed",
  "Fixed",
  "Removed",
  "Security",
]);
const COMMAND_TOKEN = /(?:^|[\s(`>])\/([a-z][a-z0-9-]{1,31})(?=[\s.,;:!?`)\]<]|$)/g;

/** Extracts unique slash-command root names mentioned in a changelog item. Pure. */
export function extractCommandNames(itemHtml: string): string[] {
  const text = plainText(itemHtml);
  const found = new Set<string>();
  for (const m of text.matchAll(COMMAND_TOKEN)) {
    const name = m[1];
    // Skip URL path segments (e.g. /changelog, /dashboard, /api, /webhooks, /health, /metrics, /status, /docs, /assets).
    if (
      name === "changelog" ||
      name === "dashboard" ||
      name === "api" ||
      name === "webhooks" ||
      name === "health" ||
      name === "metrics" ||
      name === "assets" ||
      name === "commands" ||
      name === "features" ||
      name === "pricing" ||
      name === "terms" ||
      name === "privacy" ||
      name === "roadmap" ||
      name === "security" ||
      name === "support" ||
      name === "docs" ||
      name === "why" ||
      name === "invite" ||
      name === "refunds"
    ) {
      continue;
    }
    found.add(name);
  }
  return [...found];
}

/** Builds per-command history groups from dated bot releases, newest entry first per command. Pure. */
export function buildCommandChangelog(
  releases: readonly ChangelogRelease[],
  liveCommandNames: ReadonlySet<string>,
): CommandHistoryGroup[] {
  const map = new Map<string, CommandChangeEntry[]>();
  for (const r of releases) {
    if (!r.date) continue;
    for (const sec of r.sections) {
      if (!TRACKED_SECTIONS.has(sec.title as CommandChangeKind)) continue;
      const kind = sec.title as CommandChangeKind;
      for (const item of sec.items) {
        const names = extractCommandNames(item);
        if (!names.length) continue;
        const summary = plainText(item);
        for (const name of names) {
          // Only include real live commands or commands explicitly mentioned with a slash in Removed sections.
          if (!liveCommandNames.has(name) && kind !== "Removed") continue;
          let list = map.get(name);
          if (!list) {
            list = [];
            map.set(name, list);
          }
          list.push({
            version: r.version,
            releaseId: r.id,
            date: r.date,
            kind,
            text: summary.length > 260 ? `${summary.slice(0, 257).trimEnd()}…` : summary,
          });
        }
      }
    }
  }
  return [...map.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([name, entries]) => ({
      name,
      active: liveCommandNames.has(name),
      entries,
    }));
}

/**
 * Commands that are new (website 1.3.0): a live command whose oldest
 * changelog entry is an "Added" note in one of the `recent` newest dated
 * releases. Maps the name to the version that added it. Pure.
 */
export function newCommandVersions(
  releases: readonly ChangelogRelease[],
  liveCommandNames: ReadonlySet<string>,
  recent = 2,
): Map<string, string> {
  const dated = releases.filter((r) => r.date);
  const recentVersions = new Set(dated.slice(0, Math.max(0, recent)).map((r) => r.version));
  const out = new Map<string, string>();
  if (!recentVersions.size) return out;
  for (const g of buildCommandChangelog(dated, liveCommandNames)) {
    if (!g.active) continue;
    const oldest = g.entries[g.entries.length - 1];
    if (oldest && oldest.kind === "Added" && recentVersions.has(oldest.version))
      out.set(g.name, oldest.version);
  }
  return out;
}

/** Filters command history groups by command name or entry text (case-insensitive). Pure. */
export function filterCommandChangelog(
  groups: readonly CommandHistoryGroup[],
  query: string,
): CommandHistoryGroup[] {
  const clean = query.trim().toLowerCase().replace(/^\/+/, "");
  if (!clean) return [...groups];
  const words = clean.split(/\s+/).filter(Boolean).slice(0, 6);
  return groups.filter((g) => {
    const hay =
      `${g.name} ${g.entries.map((e) => `${e.version} ${e.kind} ${e.text}`).join(" ")}`.toLowerCase();
    return words.every((w) => hay.includes(w));
  });
}

function firstQuery(raw: unknown): string {
  const v = Array.isArray(raw) ? raw[0] : raw;
  return typeof v === "string" ? v.trim().slice(0, 100) : "";
}

function kindClass(kind: CommandChangeKind): string {
  return `cc-badge cc-badge-${kind.toLowerCase()}`;
}

export function renderChangelogCommands(
  cfg: SiteConfig,
  query: Record<string, unknown> = {},
  releases: readonly ChangelogRelease[] = getChangelog().releases.filter((r) => r.date),
): string {
  const q = firstQuery(query.q);
  const liveNames = new Set(buildCatalog().map((c) => c.name));
  const all = buildCommandChangelog(releases, liveNames);
  const shown = filterCommandChangelog(all, q);

  const popular = [...all]
    .sort((a, b) => b.entries.length - a.entries.length || a.name.localeCompare(b.name))
    .slice(0, 10);

  const chips = popular
    .map(
      (g) =>
        `<a class="cc-chip" href="/changelog/commands?q=${encodeURIComponent(g.name)}">/${esc(g.name)} <span class="cc-chip-n">${g.entries.length}</span></a>`,
    )
    .join("");

  const cards = shown
    .map((g) => {
      const items = g.entries
        .map(
          (e) => `<li class="cc-item">
          <div class="cc-item-meta">
            <a class="cc-ver" href="/changelog#${esc(e.releaseId)}">v${esc(e.version)}</a>
            <time datetime="${esc(e.date)}">${esc(e.date)}</time>
            <span class="${kindClass(e.kind)}">${esc(e.kind)}</span>
          </div>
          <p class="cc-item-text">${esc(e.text)}</p>
        </li>`,
        )
        .join("\n        ");

      const refLink = g.active
        ? `<a class="text-link" href="/commands#cmd-${esc(g.name)}">Command reference &rarr;</a>`
        : `<span class="tag">Retired</span>`;

      return `<article class="cc-card" id="cmd-${esc(g.name)}">
      <header class="cc-card-head">
        <h2><code>/${esc(g.name)}</code> <span class="cc-count">${fmtNum(g.entries.length)} change${g.entries.length === 1 ? "" : "s"}</span></h2>
        ${refLink}
      </header>
      <ul class="cc-list">
        ${items}
      </ul>
    </article>`;
    })
    .join("\n    ");

  const statusLine = q
    ? `<p class="archive-count" role="status">${fmtNum(shown.length)} of ${fmtNum(all.length)} commands match “${esc(q)}”. <a href="/changelog/commands">Show all</a></p>`
    : `<p class="archive-count">${fmtNum(all.length)} commands with recorded release history, newest change first per command.</p>`;

  const body = `
<div class="wrap cc-page">
  ${breadcrumb("Command changelog")}
  <div class="page-head">
    <h1>Command changelog</h1>
    <p class="lead">Every added, changed, fixed, or removed slash command across Thalor's releases, grouped by command. Filter by command name or keyword without JavaScript.</p>
  </div>
  <form class="notfound-search archive-search" role="search" action="/changelog/commands" method="get">
    <label class="visually-hidden" for="cmd-cl-q">Filter command history</label>
    <input id="cmd-cl-q" name="q" type="search" value="${esc(q)}" placeholder="Filter by command or keyword, e.g. ban, vote, ping" autocomplete="off" spellcheck="false" maxlength="100">
    <button class="btn" type="submit">Filter</button>
  </form>
  ${!q && chips ? `<nav class="cc-chips" aria-label="Most updated commands"><span class="cc-chips-label">Most updated:</span>${chips}</nav>` : ""}
  ${statusLine}
  ${
    shown.length
      ? `<div class="cc-grid">
    ${cards}
  </div>`
      : `<p class="empty-state"><strong>No command history matches.</strong> Try a slash command name like <code>ban</code>, <code>trust</code>, or <code>vote</code>.</p>`
  }
  <p class="cc-foot"><a class="text-link" href="/changelog">&larr; What's new</a> · <a class="text-link" href="/changelog/archive">Changelog archive</a> · <a class="text-link" href="/commands">All commands</a></p>
</div>`;

  return page(cfg, {
    title: "Command changelog | Thalor",
    description:
      "Every added, changed, fixed, or removed Thalor slash command across releases, grouped by command.",
    path: "/changelog/commands",
    body,
  });
}
