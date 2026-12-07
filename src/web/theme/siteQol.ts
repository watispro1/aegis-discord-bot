/**
 * Public-site quality-of-life pass (4.2): section links on every heading, the
 * floating Back to top button, external-link marks, the search palette's
 * highlights and "Try instead" list, the mobile menu's scroll lock, the
 * changelog's type and version pickers, the Premium filter on /commands and
 * print styles. Theme tokens only, so every theme works; Glass touches are
 * scoped to [data-theme="glass"].
 */
export const cssSiteQol = String.raw`
/* ── Site QoL ──────────────────────────────────────────────────────── */
main:focus { outline: none; }

/* Section links added to headings by site.js */
.has-anchor .h-anchor { margin-left: .35rem; }
.has-anchor:hover .h-anchor, .has-anchor .h-anchor:focus-visible { opacity: 1; }
/* Zero specificity: pages with a sticky toolbar (commands, changelog) keep their larger offsets. */
:where(main h2[id], main h3[id], main section[id]) { scroll-margin-top: calc(var(--nav-h, 4rem) + 1rem); }

/* External links: a small arrow after the text (hidden from screen readers, which get a note instead). */
.ext-link::after { content: "↗" / ""; display: inline-block; margin-left: .15em; font-size: .8em; text-decoration: none; opacity: .7; }

/* Back to top */
.to-top {
  position: fixed; right: max(1rem, env(safe-area-inset-right)); bottom: max(1rem, env(safe-area-inset-bottom)); z-index: 60;
  display: inline-flex; align-items: center; justify-content: center; width: 44px; height: 44px;
  font: 600 1.1rem/1 var(--sans); color: var(--text); background: var(--surface);
  border: 1px solid var(--border-strong); border-radius: 999px; cursor: pointer;
  box-shadow: 0 2px 10px rgba(0, 0, 0, .12);
}
.to-top[hidden] { display: none; }
.to-top:hover { color: var(--accent); border-color: var(--accent); }
[data-theme="glass"] .to-top { background: var(--glass-strong, rgba(20, 24, 34, .9)); box-shadow: var(--shadow-glass); }
@supports ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  [data-theme="glass"] .to-top { -webkit-backdrop-filter: blur(14px); backdrop-filter: blur(14px); }
}
@media (prefers-reduced-transparency: reduce) {
  [data-theme="glass"] .to-top { -webkit-backdrop-filter: none; backdrop-filter: none; background: var(--surface); }
}

/* Mobile menu: the page behind it does not scroll. */
@media (max-width: 1040px) {
  html.nav-open, html.nav-open body { overflow: hidden; }
}

/* Search palette */
.site-search-result-copy mark { background: var(--accent-soft); color: inherit; border-radius: 2px; padding: 0 1px; }
.site-search-group-row { display: flex; align-items: center; justify-content: space-between; gap: .5rem; }
.site-search-clear-recent {
  background: none; border: 0; padding: .15rem .35rem; min-height: 32px; cursor: pointer;
  font: 400 .75rem var(--sans); color: var(--muted); text-transform: none; letter-spacing: 0;
}
.site-search-clear-recent:hover, .site-search-clear-recent:focus-visible { color: var(--accent); }

/* Changelog: type filter and version jump */
.cl-pickers { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; }
.cl-pickers label { font-size: .85rem; color: var(--muted); }
.cl-select {
  min-height: 36px; max-width: 100%; padding: 0 .55rem; font: 400 .85rem var(--sans); color: var(--text);
  background: var(--surface); border: 1px solid var(--border-strong); border-radius: var(--r);
}
.release-copy { margin-left: .25rem; min-height: 32px; padding: 0 .55rem; font-size: .75rem; }

/* Commands: a category with no match for the current search is dimmed (still clickable) */
.tab.is-empty { opacity: .55; }

/* Commands: the Premium tag and its note */
.tag.tag-premium { color: var(--accent); border-color: var(--accent); }
.cmd-premium-note { margin: 0; padding: .55rem .8rem; font-size: .88rem; color: var(--text-2); border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: var(--r); background: var(--bg-sunk); }

/* Pricing: how much more Premium gives */
.limit-x { font: 500 .8rem var(--mono); color: var(--muted); white-space: nowrap; }
.limits-table caption { caption-side: bottom; text-align: left; padding: .6rem .75rem; font-size: .85rem; color: var(--muted); }

/* Status: copy an endpoint's full URL */
.endpoint-copy { margin-left: .35rem; min-height: 32px; padding: 0 .5rem; font-size: .72rem; vertical-align: middle; }

/* In-page jumps (tables of contents, section links) glide unless reduced motion is asked for. */
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}

@media print {
  .to-top, .h-anchor, .copy-btn, .cmd-pin, .cl-toolbar, .cl-pickers, .st-actions, .st-refresh, .skip-link, #toast-container, .end-note .btn-row { display: none !important; }
  .ext-link::after { content: " (" attr(href) ")"; opacity: 1; font-size: .85em; }
  h1, h2, h3 { break-after: avoid; }
  pre, table, .release, .cmd-card, .panel-card, .pricing-card, .component { break-inside: avoid; }
  a { color: #000; }
}
`;
