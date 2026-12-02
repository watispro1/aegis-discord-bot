"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderNotFound = renderNotFound;
exports.renderPlayground = renderPlayground;
/** 404 page and legacy route aliases. (The 404 suggestion logic lives in ../notFound.ts.) */
const catalog_1 = require("../catalog");
const layout_1 = require("../layout");
const icons_1 = require("./icons");
const shared_1 = require("./shared");
const home_1 = require("./home");
/* 404 */
const DESTINATIONS = [
    { href: "/commands", title: "Commands", text: "Every slash command with its options, searchable.", icon: "gavel" },
    { href: "/docs", title: "Docs", text: "Setup, configuration, permissions and a guide per feature.", icon: "layout" },
    { href: "/troubleshooting", title: "Troubleshooting", text: "Missing commands, role order, automod and tickets.", icon: "check" },
    { href: "/features", title: "Features", text: "What Aegis does, with the command for each part.", icon: "star" },
    { href: "/changelog", title: "Changelog", text: "What changed in each release.", icon: "clock" },
    { href: "/status", title: "Status", text: "Whether the bot is up right now.", icon: "pulse" },
];
/** Commands people most often look up, linked only if they exist. */
const POPULAR = ["ban", "warn", "timeout", "automod", "ticket", "logging", "verify", "diagnostics"];
function renderNotFound(cfg, suggestions = [], requestedPath = "") {
    const path = String(requestedPath ?? "").slice(0, 120);
    const suggest = suggestions.length
        ? `<section class="nf-suggest" aria-labelledby="nf-suggest-title">
    <h2 id="nf-suggest-title">Did you mean</h2>
    <ul class="suggest">
      ${suggestions.map(s => `<li><a href="${(0, shared_1.safeUrl)(s.href)}">${(0, shared_1.escapeHtml)(s.label)}</a> <span class="faint">${(0, shared_1.escapeHtml)(s.href)}</span></li>`).join("\n      ")}
    </ul>
  </section>`
        : "";
    const popular = POPULAR.filter(n => (0, catalog_1.getCommand)(n)).map(n => `<li><a class="cmd-link" href="/commands#cmd-${(0, shared_1.escapeHtml)(n)}"><code class="inline">/${(0, shared_1.escapeHtml)(n)}</code></a></li>`).join("");
    const body = `${(0, icons_1.iconSprite)(DESTINATIONS.map(d => d.icon))}
<div class="wrap nf">
  <header class="nf-head">
    <p class="nf-code" aria-hidden="true">404</p>
    <div>
      <p class="eyebrow">Error 404</p>
      <h1>We can’t find that page.</h1>
      ${path ? `<p class="nf-path">Nothing lives at <code class="inline">${(0, shared_1.escapeHtml)(path)}</code>.</p>` : ""}
      <p class="lead">It may have moved, or the link has a typo. Try one of the pages below. If a link on this site sent you here, please <a href="${layout_1.REPO_URL}/issues" rel="noopener noreferrer">report it on GitHub</a>.</p>
    </div>
  </header>

  ${suggest}

  <section class="nf-search-wrap" aria-labelledby="nf-search-title">
    <h2 id="nf-search-title">Search the commands</h2>
    <form class="notfound-search" role="search" action="/commands" method="get">
      <label class="visually-hidden" for="notfound-q">Search commands</label>
      <input id="notfound-q" name="q" type="search" placeholder="Search commands, e.g. ban" autocomplete="off" spellcheck="false" maxlength="100">
      <button class="btn" type="submit">Search commands</button>
    </form>
    <p class="muted">Works without JavaScript. With it, press <kbd>Ctrl</kbd> <kbd>K</kbd> to search every page and command.</p>
    ${popular ? `<p class="side-title">Popular commands</p><ul class="nf-popular">${popular}</ul>` : ""}
  </section>

  <section aria-labelledby="nf-places-title">
    <h2 id="nf-places-title">Or go to</h2>
    <ul class="nf-places">
      ${DESTINATIONS.map(d => `<li><a href="${d.href}">${(0, icons_1.icon)(d.icon)}<strong>${(0, shared_1.escapeHtml)(d.title)}</strong><span>${(0, shared_1.escapeHtml)(d.text)}</span></a></li>`).join("\n      ")}
    </ul>
    <p><a class="text-link" href="/">&larr; Back to the home page</a></p>
  </section>
  ${(0, shared_1.endNote)(cfg, cfg.supportUrl ? "Still lost? Ask in the support server or open an issue on GitHub." : "Still lost? Open an issue on GitHub.")}
</div>`;
    return (0, shared_1.page)(cfg, {
        title: "Page not found | Aegis",
        description: "The requested page could not be found.",
        path: "/404",
        body,
        noindex: true,
        omitCanonical: true,
    });
}
/* Legacy routes */
function renderPlayground(cfg) {
    return (0, home_1.renderFeatures)(cfg);
}
