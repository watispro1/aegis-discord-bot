/** 404 page and legacy route aliases. (The 404 suggestion logic lives in ../notFound.ts.) */
import { buildCatalog, getCommand } from "../catalog";
import { extraSuggestions, searchWordFromPath } from "../notFound";
import { docAnchors } from "./docsData";
import { REPO_URL, SUPPORT_SERVER_INVITE } from "../layout";
import { icon, iconSprite, type IconId } from "./icons";
import { type SiteConfig, endNote, escapeHtml, page, safeUrl } from "./shared";
import { renderFeatures } from "./home";

/* 404 */

const DESTINATIONS: { href: string; title: string; text: string; icon: IconId }[] = [
  { href: "/commands", title: "Commands", text: "Every slash command with its options, searchable.", icon: "gavel" },
  { href: "/docs", title: "Docs", text: "Setup, configuration, permissions and a guide per feature.", icon: "layout" },
  { href: "/troubleshooting", title: "Troubleshooting", text: "Missing commands, role order, automod and tickets.", icon: "check" },
  { href: "/features", title: "Features", text: "What Thalor does, with the command for each part.", icon: "star" },
  { href: "/changelog", title: "Changelog", text: "What changed in each release.", icon: "clock" },
  { href: "/status", title: "Status", text: "Whether the bot is up right now.", icon: "pulse" },
];

/** Commands people most often look up, linked only if they exist. */
const POPULAR = ["ban", "warn", "timeout", "automod", "ticket", "logging", "verify", "diagnostics"];

export function renderNotFound(
  cfg: SiteConfig,
  suggestions: { href: string; label: string }[] = [],
  requestedPath = "",
): string {
  const path = String(requestedPath ?? "").slice(0, 120);
  /* Add docs-section and near-command guesses to the route guesses, without repeats. */
  const merged = [...suggestions];
  if (path) {
    for (const extra of extraSuggestions(path, docAnchors(), buildCatalog().map(c => c.name))) {
      if (merged.length >= 4) break;
      if (!merged.some(s => s.href === extra.href)) merged.push(extra);
    }
  }
  const searchWord = path ? searchWordFromPath(path) : "";
  const suggest = merged.length
    ? `<section class="nf-suggest" aria-labelledby="nf-suggest-title">
    <h2 id="nf-suggest-title">Did you mean</h2>
    <ul class="suggest">
      ${merged.map(s => `<li><a href="${safeUrl(s.href)}">${escapeHtml(s.label)}</a> <span class="faint">${escapeHtml(s.href)}</span></li>`).join("\n      ")}
    </ul>
  </section>`
    : "";

  const popular = POPULAR.filter(n => getCommand(n)).map(n =>
    `<li><a class="cmd-link" href="/commands#cmd-${escapeHtml(n)}"><code class="inline">/${escapeHtml(n)}</code></a></li>`
  ).join("");

  const body = `${iconSprite(DESTINATIONS.map(d => d.icon))}
<div class="wrap nf">
  <header class="nf-head">
    <p class="nf-code" aria-hidden="true">404</p>
    <div>
      <p class="eyebrow">Error 404</p>
      <h1>We can’t find that page.</h1>
      ${path ? `<p class="nf-path">Nothing lives at <code class="inline">${escapeHtml(path)}</code>.</p>` : ""}
      <p class="lead">It may have moved, or the link has a typo. Try one of the pages below. If a link on this site sent you here, please <a href="${SUPPORT_SERVER_INVITE}" rel="noopener noreferrer">tell us in the support server</a>.</p>
    </div>
  </header>

  ${suggest}

  <section class="nf-search-wrap" aria-labelledby="nf-search-title">
    <h2 id="nf-search-title">Search the commands</h2>
    <form class="notfound-search" role="search" action="/commands" method="get">
      <label class="visually-hidden" for="notfound-q">Search commands</label>
      <input id="notfound-q" name="q" type="search" value="${escapeHtml(searchWord)}" placeholder="Search commands, e.g. ban" autocomplete="off" spellcheck="false" maxlength="100">
      <button class="btn" type="submit">Search commands</button>
    </form>
    <p class="muted">Works without JavaScript. With it, press <kbd>Ctrl</kbd> <kbd>K</kbd> to search every page and command.</p>
    <ul class="nf-source" aria-label="On GitHub">
      <li><a class="btn ghost sm" href="${REPO_URL}/issues/new" rel="noopener noreferrer">Open an issue</a></li>
      <li><a class="btn ghost sm" href="${REPO_URL}" rel="noopener noreferrer">Read the source</a></li>
    </ul>
    ${popular ? `<p class="side-title">Popular commands</p><ul class="nf-popular">${popular}</ul>` : ""}
  </section>

  <section aria-labelledby="nf-places-title">
    <h2 id="nf-places-title">Or go to</h2>
    <ul class="nf-places">
      ${DESTINATIONS.map(d => `<li><a href="${d.href}">${icon(d.icon)}<strong>${escapeHtml(d.title)}</strong><span>${escapeHtml(d.text)}</span></a></li>`).join("\n      ")}
    </ul>
    <p><a class="text-link" href="/">&larr; Back to the home page</a></p>
  </section>
  ${endNote(cfg, "Still lost? Ask in the support server and we will point you the right way.")}
</div>`;

  return page(cfg, {
    title: "Page not found | Thalor",
    description: "The requested page could not be found.",
    path: "/404",
    body,
    noindex: true,
    omitCanonical: true,
  });
}

/* Legacy routes */

export function renderPlayground(cfg: SiteConfig): string {
  return renderFeatures(cfg);
}
