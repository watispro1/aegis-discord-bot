import { siteBaseUrl } from "../../config/links";
import {
  CHANGE_KINDS,
  getChangelog,
  getDashboardChangelog,
  getFrameworkChangelog,
  getWebsiteChangelog,
  releaseCounts,
  sectionKind,
  type ChangeKind,
  type Changelog,
  type ChangelogRelease,
} from "../changelog";
import { DASHBOARD_VERSION, WEBSITE_VERSION } from "../../version";
import { FRAMEWORK_SITE_URL, FRAMEWORK_URL } from "../layout";
import { type SiteConfig, breadcrumb, endNote, escapeHtml, jsonLd, page } from "./shared";

/* Changelog: /changelog (bot), /dashboard/changelog, /changelog/website and /changelog/framework */

/**
 * Releases whose technical details start expanded. Every release shows its
 * plain "In short" list up front, so the details start closed everywhere.
 */
export const OPEN_RELEASES = 0;

function fmtDate(iso: string, opts: Intl.DateTimeFormatOptions = { year: "numeric", month: "long", day: "numeric" }): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}

function plural(n: number, word: string): string {
  return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}

type Product = "bot" | "dashboard" | "website" | "framework";

interface ProductInfo {
  product: Product;
  path: string;
  file: string;
  heading: string;
  lead: string;
  crumb: string;
}

function productInfo(product: Product): ProductInfo {
  if (product === "dashboard") {
    return {
      product,
      path: "/dashboard/changelog",
      file: "DASHBOARD_CHANGELOG.md",
      heading: "What's new in the dashboard",
      lead: "Every dashboard update, newest first. Each one lists what you will notice. Open “Technical details” if you want the full list.",
      crumb: "Dashboard updates",
    };
  }
  if (product === "website") {
    return {
      product,
      path: "/changelog/website",
      file: "WEBSITE_CHANGELOG.md",
      heading: "What's new on the website",
      lead: "Updates to Thalor's public pages (home, features, commands, docs, pricing, status and these changelogs), newest first.",
      crumb: "Website updates",
    };
  }
  if (product === "framework") {
    return {
      product,
      path: "/changelog/framework",
      file: "FRAMEWORK_CHANGELOG.md",
      heading: "What's new in djs-plugin",
      lead: "Updates to the open-source plugin framework Thalor runs on, newest first. Its guides and API reference are on the framework website.",
      crumb: "Framework updates",
    };
  }
  return {
    product,
    path: "/changelog",
    file: "CHANGELOG.md",
    heading: "What's new in Thalor",
    lead: "Every bot update, newest first. Each one lists what you will notice. Open “Technical details” if you want the full list.",
    crumb: "Changelog",
  };
}

/** Bot / Dashboard / Website / Framework switch. Plain links, so it works without JavaScript. */
function productSwitch(current: Product, bot: Changelog, dash: Changelog, fw: Changelog, web: Changelog): string {
  const latest = (log: Changelog) => log.releases.find(r => r.date)?.version;
  const tab = (p: Product, label: string, href: string, version: string | undefined) =>
    `<a class="cl-product-tab" href="${href}"${p === current ? ` aria-current="page"` : ""}>${label}${version ? ` <span class="cl-product-v">v${escapeHtml(version)}</span>` : ""}</a>`;
  return `<nav class="cl-product" aria-label="Which changelog">
      ${tab("bot", "Bot", "/changelog", latest(bot))}
      ${tab("dashboard", "Dashboard", "/dashboard/changelog", latest(dash) ?? DASHBOARD_VERSION)}
      ${tab("website", "Website", "/changelog/website", latest(web) ?? WEBSITE_VERSION)}
      ${tab("framework", "Framework", "/changelog/framework", latest(fw))}
    </nav>`;
}

function kindChip(kind: ChangeKind, title: string): string {
  return `<span class="kchip kc-${kind}">${escapeHtml(title)}</span>`;
}

export function releaseBlock(r: ChangelogRelease, opts: { latest?: boolean; previous?: string | null; open?: boolean } = {}): string {
  const label = r.date ? `Version ${r.version}` : r.version;
  const id = escapeHtml(r.id);
  const { total } = releaseCounts(r);
  const summary = r.summary ?? [];
  const sections = r.sections.map(sec => {
    const kind = sectionKind(sec.title);
    return `<section class="change-group" data-kind="${kind}">
          <h3 class="change-head">${kindChip(kind, sec.title)}<span class="change-n">${sec.items.length}</span></h3>
          <ul class="changes">
            ${sec.items.map(i => `<li>${i}</li>`).join("\n            ")}
          </ul>
        </section>`;
  }).join("\n        ");
  const notes = r.notes.map(n => `<p class="release-summary">${n}</p>`).join("\n        ");
  const hasDetails = total > 0 || (summary.length > 0 && r.notes.length > 0);

  return `<article class="release${opts.latest ? " is-latest" : ""}" id="${id}" aria-labelledby="${id}-title">
      <header class="release-head">
        <h2 class="release-title" id="${id}-title"><a href="#${id}">${escapeHtml(label)}</a></h2>
        ${opts.latest ? `<span class="release-latest">Newest</span>` : ""}
        ${r.date ? `<time class="release-date" datetime="${escapeHtml(r.date)}">${fmtDate(r.date)}</time>` : `<span class="release-pending">Coming soon</span>`}
        <button class="copy-btn release-copy" type="button" data-js-only data-copy-link="#${id}" aria-label="Copy a link to ${escapeHtml(label)}">Copy link</button>
      </header>
      ${summary.length
        ? `<ul class="release-short">\n        ${summary.map(i => `<li>${i}</li>`).join("\n        ")}\n      </ul>`
        : notes}
      ${hasDetails ? `<details class="release-body"${opts.open ? " open" : ""} data-default-open="${opts.open ? "1" : "0"}">
        <summary class="release-toggle"><span class="when-closed">Technical details${total ? ` (${plural(total, "change")})` : ""}</span><span class="when-open">Hide technical details</span></summary>
        ${summary.length ? notes : ""}
        ${sections}
        <p class="release-nomatch" hidden>Nothing in ${escapeHtml(label)} matches your search.</p>
      </details>` : ""}
    </article>`;
}

/** Version list, grouped by major version ("3.x"), for the sticky sidebar and the mobile jump menu. */
function versionNav(log: Changelog): string {
  const groups = new Map<string, ChangelogRelease[]>();
  for (const r of log.releases) {
    const major = /^\d+/.exec(r.version)?.[0];
    const key = major ? `${major}.x` : r.version;
    const list = groups.get(key) ?? [];
    list.push(r);
    groups.set(key, list);
  }
  return [...groups.entries()].map(([key, list]) => `<div class="toc-group" data-toc-group>
      <p class="side-title toc-group-title">${escapeHtml(key)}</p>
      <ul>
        ${list.map(r => `<li data-release="${escapeHtml(r.id)}"><a href="#${escapeHtml(r.id)}"><span class="toc-v">${escapeHtml(r.version)}</span>${r.date ? `<span class="toc-d">${fmtDate(r.date, { month: "short", day: "numeric" })}</span>` : ""}</a></li>`).join("\n        ")}
      </ul>
      </div>`).join("\n      ");
}

const KIND_LABEL: Record<ChangeKind, string> = {
  added: "Added", changed: "Changed", fixed: "Fixed", security: "Security",
  removed: "Removed", deprecated: "Deprecated", known: "Known issues", other: "Other",
};

/** "Show only" change types with how many changes of each the whole log has (empty types left out). */
export function kindOptions(log: Changelog): { kind: ChangeKind; label: string; count: number }[] {
  const totals = new Map<ChangeKind, number>();
  for (const r of log.releases) {
    for (const [kind, n] of Object.entries(releaseCounts(r).byKind) as [ChangeKind, number][]) {
      totals.set(kind, (totals.get(kind) ?? 0) + n);
    }
  }
  return CHANGE_KINDS.filter(k => (totals.get(k) ?? 0) > 0).map(k => ({ kind: k, label: KIND_LABEL[k], count: totals.get(k) ?? 0 }));
}

/** Search box, change-type filter, version jump and show/hide all. Needs JavaScript, so hidden without it. */
function toolbar(log: Changelog): string {
  const count = log.releases.length;
  const kinds = kindOptions(log);
  const pickers = `<div class="cl-pickers">
      ${kinds.length > 1 ? `<span class="cl-pick"><label for="cl-type">Show</label>
      <select class="cl-select" id="cl-type" aria-controls="cl-releases">
        <option value="all">All changes</option>
        ${kinds.map(k => `<option value="${k.kind}">${escapeHtml(k.label)} (${k.count.toLocaleString("en-US")})</option>`).join("\n        ")}
      </select></span>` : ""}
      <span class="cl-pick"><label for="cl-jump">Go to</label>
      <select class="cl-select" id="cl-jump">
        <option value="">Pick a version…</option>
        ${log.releases.map(r => `<option value="${escapeHtml(r.id)}">${escapeHtml(r.version)}${r.date ? ` · ${fmtDate(r.date, { year: "numeric", month: "short", day: "numeric" })}` : ""}</option>`).join("\n        ")}
      </select></span>
    </div>`;
  return `<div class="cl-toolbar" data-js-only>
    <div class="release-search">
      <div class="search">
        <span class="icon" aria-hidden="true">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
        </span>
        <label class="visually-hidden" for="cl-search">Search updates</label>
        <input id="cl-search" type="search" placeholder="Search updates, like “tickets” or “3.14”" autocomplete="off" spellcheck="false" aria-controls="cl-releases" aria-describedby="cl-count">
      </div>
      <button class="btn ghost sm" type="button" data-cl-expand aria-pressed="false">Expand all</button>
    </div>
    ${pickers}
    <span class="cmd-count" id="cl-count" role="status" aria-live="polite">${plural(count, "release")}</span>
  </div>
  <p class="empty-state" id="cl-empty" hidden><strong>Nothing matches.</strong> Try a shorter word, or <button class="linklike" type="button" data-cl-clear>clear the search</button>.</p>`;
}

function renderLog(cfg: SiteConfig, product: Product): string {
  const info = productInfo(product);
  const bot = getChangelog();
  const dash = getDashboardChangelog();
  const fw = getFrameworkChangelog();
  const web = getWebsiteChangelog();
  const log = product === "bot" ? bot : product === "dashboard" ? dash : product === "website" ? web : fw;
  const latestIndex = log.releases.findIndex(r => r.date);

  const releases = log.releases.length
    ? log.releases.map((r, index) => releaseBlock(r, {
        latest: index === latestIndex,
        previous: log.releases.slice(index + 1).find(x => x.date)?.version ?? null,
        open: index < OPEN_RELEASES,
      })).join("\n      ")
    : `<p class="empty-state"><strong>The changelog file could not be read.</strong> Please try again later.</p>`;

  const feeds = [
    product === "bot" ? `<a href="/roadmap">What's coming next</a>` : "",
    product === "bot" ? `<a href="/changelog/commands">Command history</a>` : "",
    product === "bot" ? `<a href="/changelog/archive">Archive and full-text search</a>` : "",
    product === "bot" ? `<a href="/changelog.xml">Get updates in a feed reader (RSS)</a>` : "",
    product === "framework" ? `<a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">djs-plugin website</a>` : "",
    product === "framework" ? `<a href="${FRAMEWORK_URL}" rel="noopener noreferrer">djs-plugin on GitHub</a>` : "",
    `<a href="/changelog.json">JSON</a>`,
  ].filter(Boolean).join(`<span class="sep" aria-hidden="true">·</span>`);

  const nav = versionNav(log);
  const footer = product === "bot"
    ? endNote(cfg, `Thalor is on version ${escapeHtml(cfg.version)}.`)
    : product === "dashboard"
      ? `<div class="end-note"><p>The dashboard is on version ${escapeHtml(DASHBOARD_VERSION)}.</p><div class="btn-row"><a class="btn" href="/dashboard">Open dashboard</a><a class="btn ghost" href="/changelog">Bot updates</a></div></div>`
      : product === "website"
        ? `<div class="end-note"><p>The website is on version ${escapeHtml(WEBSITE_VERSION)}, served by Thalor ${escapeHtml(cfg.version)}.</p><div class="btn-row"><a class="btn" href="/">Home</a><a class="btn ghost" href="/changelog">Bot updates</a></div></div>`
        : `<div class="end-note"><p>djs-plugin is open-source under the MIT license.</p><div class="btn-row"><a class="btn" href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a><a class="btn ghost" href="${FRAMEWORK_URL}" rel="noopener noreferrer">View on GitHub</a><a class="btn ghost" href="/changelog">Bot updates</a></div></div>`;

  return `
<div class="wrap cl-page" data-cl-page>
  ${breadcrumb(info.crumb)}
  <div class="page-head cl-head">
    <div class="cl-head-text">
      <h1>${info.heading}</h1>
      <p class="lead">${info.lead}</p>
      <p class="cl-feeds">${feeds}</p>
    </div>
    ${productSwitch(product, bot, dash, fw, web)}
  </div>
  ${log.releases.length ? toolbar(log) : ""}

  ${log.releases.length ? `<details class="toc-mobile">
    <summary>Jump to a version</summary>
    <nav aria-label="Versions">
      ${nav}
    </nav>
  </details>` : ""}

  <div class="split cl-split">
    ${log.releases.length ? `<aside class="toc cl-toc" aria-label="Versions">
      ${nav}
      <a class="cl-top" href="#main">Back to top</a>
    </aside>` : "<div></div>"}
    <div class="cl-timeline" id="cl-releases">
      ${releases}
      ${footer}
    </div>
  </div>
</div>`;
}

export function renderChangelog(cfg: SiteConfig): string {
  const released = getChangelog().releases.filter(r => r.date);
  return page(cfg, {
    title: "Changelog | Thalor",
    description: "What's new in the Thalor Discord bot: every update, newest first, in plain words.",
    path: "/changelog",
    body: renderLog(cfg, "bot"),
    headExtra: jsonLd({
      "@context": "https://schema.org",
      "@type": "Blog",
      name: "Thalor changelog",
      url: `${siteBaseUrl()}/changelog`,
      blogPost: released.slice(0, 10).map(r => ({
        "@type": "BlogPosting",
        headline: `Thalor ${r.version}`,
        datePublished: r.date,
        url: `${siteBaseUrl()}/changelog#${r.id}`,
      })),
    }),
  });
}

/** /dashboard/changelog: rendered from DASHBOARD_CHANGELOG.md. Public, no login. */
export function renderDashboardChangelog(cfg: SiteConfig): string {
  return page(cfg, {
    title: "Dashboard changelog | Thalor",
    description: "What's new in the Thalor web dashboard: every update, newest first, in plain words.",
    path: "/dashboard/changelog",
    body: renderLog(cfg, "dashboard"),
  });
}

/** /changelog/framework: rendered from FRAMEWORK_CHANGELOG.md (djs-plugin). */
export function renderFrameworkChangelog(cfg: SiteConfig): string {
  return page(cfg, {
    title: "Framework changelog | Thalor",
    description: "What's new in djs-plugin, the open-source plugin framework Thalor runs on.",
    path: "/changelog/framework",
    body: renderLog(cfg, "framework"),
  });
}

/** /changelog/website: rendered from WEBSITE_CHANGELOG.md (the public site). */
export function renderWebsiteChangelog(cfg: SiteConfig): string {
  return page(cfg, {
    title: "Website changelog | Thalor",
    description: "What's new on the Thalor website: design, navigation and page updates, newest first.",
    path: "/changelog/website",
    body: renderLog(cfg, "website"),
  });
}
