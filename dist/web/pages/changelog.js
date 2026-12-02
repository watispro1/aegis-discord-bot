"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPEN_RELEASES = void 0;
exports.releaseBlock = releaseBlock;
exports.renderChangelog = renderChangelog;
exports.renderDashboardChangelog = renderDashboardChangelog;
const links_1 = require("../../config/links");
const layout_1 = require("../layout");
const changelog_1 = require("../changelog");
const version_1 = require("../../version");
const shared_1 = require("./shared");
/* Changelog: /changelog (bot, CHANGELOG.md) and /dashboard/changelog (DASHBOARD_CHANGELOG.md) */
/**
 * Releases whose technical details start expanded. Every release shows its
 * plain "In short" list up front, so the details start closed everywhere.
 */
exports.OPEN_RELEASES = 0;
function fmtDate(iso, opts = { year: "numeric", month: "long", day: "numeric" }) {
    return new Date(`${iso}T12:00:00Z`).toLocaleDateString("en-US", { ...opts, timeZone: "UTC" });
}
function plural(n, word) {
    return `${n.toLocaleString("en-US")} ${word}${n === 1 ? "" : "s"}`;
}
function productInfo(product) {
    if (product === "dashboard") {
        return {
            product,
            path: "/dashboard/changelog",
            file: "DASHBOARD_CHANGELOG.md",
            heading: "What's new in the dashboard",
            lead: "Every dashboard update, newest first. Each one lists what you will notice. Open “Technical details” if you want the full list.",
        };
    }
    return {
        product,
        path: "/changelog",
        file: "CHANGELOG.md",
        heading: "What's new in Aegis",
        lead: "Every bot update, newest first. Each one lists what you will notice. Open “Technical details” if you want the full list.",
    };
}
/** Bot / Dashboard switch. Plain links, so it works without JavaScript. */
function productSwitch(current, bot, dash) {
    const latest = (log) => log.releases.find(r => r.date)?.version;
    const tab = (p, label, href, version) => `<a class="cl-product-tab" href="${href}"${p === current ? ` aria-current="page"` : ""}>${label}${version ? ` <span class="cl-product-v">v${(0, shared_1.escapeHtml)(version)}</span>` : ""}</a>`;
    return `<nav class="cl-product" aria-label="Which changelog">
      ${tab("bot", "Bot", "/changelog", latest(bot))}
      ${tab("dashboard", "Dashboard", "/dashboard/changelog", latest(dash) ?? version_1.DASHBOARD_VERSION)}
    </nav>`;
}
function kindChip(kind, title) {
    return `<span class="kchip kc-${kind}">${(0, shared_1.escapeHtml)(title)}</span>`;
}
function releaseBlock(r, opts = {}) {
    const label = r.date ? `Version ${r.version}` : r.version;
    const id = (0, shared_1.escapeHtml)(r.id);
    const { total } = (0, changelog_1.releaseCounts)(r);
    const summary = r.summary ?? [];
    const sections = r.sections.map(sec => {
        const kind = (0, changelog_1.sectionKind)(sec.title);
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
        <h2 class="release-title" id="${id}-title"><a href="#${id}">${(0, shared_1.escapeHtml)(label)}</a></h2>
        ${opts.latest ? `<span class="release-latest">Newest</span>` : ""}
        ${r.date ? `<time class="release-date" datetime="${(0, shared_1.escapeHtml)(r.date)}">${fmtDate(r.date)}</time>` : `<span class="release-pending">Coming soon</span>`}
      </header>
      ${summary.length
        ? `<ul class="release-short">\n        ${summary.map(i => `<li>${i}</li>`).join("\n        ")}\n      </ul>`
        : notes}
      ${hasDetails ? `<details class="release-body"${opts.open ? " open" : ""} data-default-open="${opts.open ? "1" : "0"}">
        <summary class="release-toggle"><span class="when-closed">Technical details${total ? ` (${plural(total, "change")})` : ""}</span><span class="when-open">Hide technical details</span></summary>
        ${summary.length ? notes : ""}
        ${sections}
        <p class="release-nomatch" hidden>Nothing in ${(0, shared_1.escapeHtml)(label)} matches your search.</p>
      </details>` : ""}
    </article>`;
}
/** Version list, grouped by major version ("3.x"), for the sticky sidebar and the mobile jump menu. */
function versionNav(log) {
    const groups = new Map();
    for (const r of log.releases) {
        const major = /^\d+/.exec(r.version)?.[0];
        const key = major ? `${major}.x` : r.version;
        const list = groups.get(key) ?? [];
        list.push(r);
        groups.set(key, list);
    }
    return [...groups.entries()].map(([key, list]) => `<div class="toc-group" data-toc-group>
      <p class="side-title toc-group-title">${(0, shared_1.escapeHtml)(key)}</p>
      <ul>
        ${list.map(r => `<li data-release="${(0, shared_1.escapeHtml)(r.id)}"><a href="#${(0, shared_1.escapeHtml)(r.id)}"><span class="toc-v">${(0, shared_1.escapeHtml)(r.version)}</span>${r.date ? `<span class="toc-d">${fmtDate(r.date, { month: "short", day: "numeric" })}</span>` : ""}</a></li>`).join("\n        ")}
      </ul>
      </div>`).join("\n      ");
}
/** Search box and show/hide all. Needs JavaScript, so hidden without it. */
function toolbar(log) {
    const count = log.releases.length;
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
    <span class="cmd-count" id="cl-count" role="status" aria-live="polite">${plural(count, "release")}</span>
  </div>
  <p class="empty-state" id="cl-empty" hidden><strong>Nothing matches.</strong> Try a shorter word, or <button class="linklike" type="button" data-cl-clear>clear the search</button>.</p>`;
}
function renderLog(cfg, product) {
    const info = productInfo(product);
    const bot = (0, changelog_1.getChangelog)();
    const dash = (0, changelog_1.getDashboardChangelog)();
    const log = product === "bot" ? bot : dash;
    const latestIndex = log.releases.findIndex(r => r.date);
    const releases = log.releases.length
        ? log.releases.map((r, index) => releaseBlock(r, {
            latest: index === latestIndex,
            previous: log.releases.slice(index + 1).find(x => x.date)?.version ?? null,
            open: index < exports.OPEN_RELEASES,
        })).join("\n      ")
        : `<p class="empty-state"><strong>The changelog file could not be read.</strong> It lives in the repository as <a href="${layout_1.REPO_URL}/blob/main/${info.file}">${info.file}</a>.</p>`;
    const feeds = [
        product === "bot" ? `<a href="/roadmap">What's coming next</a>` : "",
        product === "bot" ? `<a href="/changelog.xml">Get updates in a feed reader (RSS)</a>` : "",
        `<a href="/changelog.json">JSON</a>`,
        `<a href="${layout_1.REPO_URL}/blob/main/${info.file}">Full file on GitHub</a>`,
    ].filter(Boolean).join(`<span class="sep" aria-hidden="true">·</span>`);
    const nav = versionNav(log);
    const footer = product === "bot"
        ? (0, shared_1.endNote)(cfg, `Aegis is on version ${(0, shared_1.escapeHtml)(cfg.version)}.`)
        : `<div class="end-note"><p>The dashboard is on version ${(0, shared_1.escapeHtml)(version_1.DASHBOARD_VERSION)}.</p><div class="btn-row"><a class="btn" href="/dashboard">Open dashboard</a><a class="btn ghost" href="/changelog">Bot updates</a></div></div>`;
    return `
<div class="wrap cl-page" data-cl-page>
  <div class="page-head cl-head">
    <div class="cl-head-text">
      <h1>${info.heading}</h1>
      <p class="lead">${info.lead}</p>
      <p class="cl-feeds">${feeds}</p>
    </div>
    ${productSwitch(product, bot, dash)}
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
function renderChangelog(cfg) {
    const released = (0, changelog_1.getChangelog)().releases.filter(r => r.date);
    return (0, shared_1.page)(cfg, {
        title: "Changelog | Aegis",
        description: "What's new in the Aegis Discord bot: every update, newest first, in plain words.",
        path: "/changelog",
        body: renderLog(cfg, "bot"),
        headExtra: (0, shared_1.jsonLd)({
            "@context": "https://schema.org",
            "@type": "Blog",
            name: "Aegis changelog",
            url: `${(0, links_1.siteBaseUrl)()}/changelog`,
            blogPost: released.slice(0, 10).map(r => ({
                "@type": "BlogPosting",
                headline: `Aegis ${r.version}`,
                datePublished: r.date,
                url: `${(0, links_1.siteBaseUrl)()}/changelog#${r.id}`,
            })),
        }),
    });
}
/** /dashboard/changelog: rendered from DASHBOARD_CHANGELOG.md. Public, no login. */
function renderDashboardChangelog(cfg) {
    return (0, shared_1.page)(cfg, {
        title: "Dashboard changelog | Aegis",
        description: "What's new in the Aegis web dashboard: every update, newest first, in plain words.",
        path: "/dashboard/changelog",
        body: renderLog(cfg, "dashboard"),
    });
}
