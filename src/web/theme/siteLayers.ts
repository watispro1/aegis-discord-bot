/** Consolidated public-site stylesheet layers (merged from siteRefresh, siteQol, siteAdditions). */
export const cssSiteRefresh = String.raw`/* ── Site refresh ─────────────────────────────────────────────────── */
/* Security */
.sec-head .btn-row { margin-top: 1.1rem; }
.sec-head .eyebrow { display: block; margin-bottom: .35rem; }
.sec-glance { max-width: none; margin: 0 0 2.5rem; padding: 0; border: 0; background: transparent; }
.sec-glance h2 { margin: 0 0 .75rem; font-size: 1rem; }
.sec-glance .sec-glance-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(15rem, 100%), 1fr)); gap: .75rem; counter-reset: glance; }
.sec-glance-list li { position: relative; margin: 0; padding: 2.4rem 1rem 1rem; border: 1px solid var(--border); border-radius: var(--r); background: var(--surface); color: var(--text-2); font-size: .92rem; line-height: 1.5; counter-increment: glance; }
.sec-glance-list li::before { content: "0" counter(glance); position: absolute; top: .85rem; left: 1rem; font: 600 .75rem var(--mono); color: var(--accent); letter-spacing: .05em; }
.sec-split { border-top: 1px solid var(--border); padding-top: 2rem; }
.sec-body > h2, .sec-body > section > h2 { scroll-margin-top: calc(var(--nav-h, 4rem) + 1rem); }
.sec-body > h2 { margin-top: 2.5rem; padding-top: 1.5rem; border-top: 1px solid var(--border); }
.sec-report { padding: 1.1rem 1.25rem; border: 1px solid var(--border); border-left: 3px solid var(--accent); border-radius: var(--r); background: var(--bg-sunk); }
.sec-report h2 { margin-top: 0; }
.sec-steps { padding-left: 1.3rem; }
.sec-steps li { margin: .35rem 0; }
.legal .sec-points { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fit, minmax(min(17rem, 100%), 1fr)); gap: .75rem; }
.sec-points li { margin: 0; padding: .85rem 1rem; border: 1px solid var(--border); border-radius: var(--r); }
.sec-points li strong { display: block; margin-bottom: .2rem; color: var(--text); }
.legal .csp-list { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(16rem, 100%), 1fr)); gap: .35rem; }
.csp-list li { margin: 0; }
.csp-list code.inline { display: block; padding: .35rem .55rem; overflow-wrap: anywhere; white-space: normal; }

/* Why Thalor */
.why-jump { margin: -.5rem 0 2rem; }
.why-jump ul { list-style: none; margin: 0; padding: 0; display: flex; flex-wrap: wrap; gap: .4rem; }
.why-jump a { display: inline-flex; align-items: center; gap: .4rem; min-height: 36px; padding: .3rem .75rem; border: 1px solid var(--border); border-radius: 999px; color: var(--text-2); font-size: .88rem; text-decoration: none; }
.why-jump a:hover { border-color: var(--accent); color: var(--text); }
.why-jump a:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.why-jump-icon { width: 1rem; height: 1rem; }
.why-grid { gap: 1rem; }
.why-card { display: flex; flex-direction: column; padding: 1.2rem 1.25rem 1rem; background: var(--surface); }
.why-card .f-card-head { margin-bottom: .6rem; }
.why-n { display: block; margin-bottom: .2rem; font: 600 .72rem var(--mono); color: var(--accent); letter-spacing: .05em; }
.why-text { flex: 1; }
.why-text p { margin: 0 0 .75rem; line-height: 1.6; color: var(--text-2); }
.why-proof { margin: 0; padding-top: .7rem; border-top: 1px dashed var(--border); font-size: .88rem; }
.why-proof-label { display: inline-block; margin-right: .3rem; font: 600 .68rem var(--mono); text-transform: uppercase; letter-spacing: .06em; color: var(--muted); }
.why-table .f-why tbody th { width: 34%; }
.why-table .f-why td:nth-child(2) { color: var(--text); font-weight: 500; }
@media (max-width: 640px) {
  .why-table { border: 0; overflow: visible; }
  .why-table .f-why tr { padding: .8rem 0; }
  .why-table .f-why tbody th { width: auto; margin-bottom: .3rem; font-size: .8rem; letter-spacing: .04em; }
  .why-table .f-why td { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); gap: .5rem; }
  .why-table .f-why td::before { content: attr(data-label); font: 500 .75rem var(--mono); color: var(--faint); padding-top: .15rem; }
  .sec-report { padding: 1rem; }
}

/* Glass */
[data-theme="glass"] .sec-glance-list li,
[data-theme="glass"] .why-card { background: rgba(255, 255, 255, .03); border-color: rgba(255, 255, 255, .12); border-radius: var(--r-lg); }
[data-theme="glass"] .sec-report { background: rgba(255, 255, 255, .04); border-color: rgba(255, 255, 255, .12); border-left-color: var(--accent); border-radius: var(--r-lg); }
[data-theme="glass"] .sec-points li { border-color: rgba(255, 255, 255, .12); border-radius: var(--r); }
[data-theme="glass"] .why-jump a { border-color: rgba(255, 255, 255, .14); background: rgba(255, 255, 255, .03); }
`;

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
.cl-pick { display: inline-flex; align-items: center; gap: .4rem; }
.cl-pickers label { font-size: .85rem; color: var(--muted); }
/* With JavaScript the "Go to" menu replaces the folded mobile version list. */
html.js .cl-page .toc-mobile { display: none; }
@media (max-width: 640px) {
  .cl-pick { flex: 1 1 100%; }
  .cl-pick label { min-width: 3.2rem; }
  .cl-pick .cl-select { flex: 1; min-height: 44px; }
}
.cl-select {
  min-height: 36px; max-width: 100%; padding: 0 .55rem; font: 400 .85rem var(--sans); color: var(--text);
  background: var(--surface); border: 1px solid var(--border-strong); border-radius: var(--r);
}
.release-copy { margin-left: .25rem; min-height: 32px; padding: 0 .55rem; font-size: .75rem; }

/* Commands: a category with no match for the current search gets a dashed outline (no fading, so text keeps its contrast) */
.tab.is-empty { border-style: dashed; }

/* Commands: the Premium tag and its note */
.tag.tag-premium { color: var(--accent); border-color: var(--accent); }

/* Pricing: how much more Premium gives */
.limit-x { font: 500 .8rem var(--mono); color: var(--muted); white-space: nowrap; }
.limits-table caption { caption-side: bottom; text-align: left; padding: .6rem .75rem; font-size: .85rem; color: var(--muted); }

/* Status: copy an endpoint's full URL */
.endpoint-copy { margin-left: .35rem; min-height: 32px; padding: 0 .5rem; font-size: .72rem; vertical-align: middle; }

/* In-page jumps (tables of contents, section links) glide unless reduced motion is asked for. */
@media (prefers-reduced-motion: no-preference) {
  html { scroll-behavior: smooth; }
}

/* Status: on a phone the description column needs the room; the URL is a tap away anyway. */
@media (max-width: 640px) {
  .endpoint-copy { display: none; }
}

/* Paper is white: every theme prints with the Light palette, so a page printed
   from Dark, Steel or Glass is not light-grey text on white. */
@media print {
  html[data-theme] {
    --bg: #ffffff; --bg-sunk: #f3f2ee; --surface: #ffffff; --text: #1b1b19; --text-2: #3a3a36;
    --muted: #5d5c57; --faint: #686762; --border: #e2e0da; --border-strong: #cfccc4;
    --accent: #17695a; --accent-soft: #e5f0ed; --link: #17695a; --code-bg: #f1efea;
    --ok: #1d7a43; --warn: #9a5b00; --danger: #b3261e; --on-fill: #ffffff;
    --glass-surface: #ffffff; --glass-raised: #ffffff; --glass-strong: #ffffff;
    color-scheme: light;
  }
  html[data-theme] body { background: #ffffff; }
  html[data-theme] body::before, html[data-theme] body::after { display: none; }
  html[data-theme] * { box-shadow: none !important; text-shadow: none !important; -webkit-backdrop-filter: none !important; backdrop-filter: none !important; }
}

@media print {
  .to-top, .h-anchor, .copy-btn, .cl-toolbar, .cl-pickers, .st-actions, .st-refresh, .skip-link, #toast-container, .end-note .btn-row { display: none !important; }
  .ext-link::after { content: " (" attr(href) ")"; opacity: 1; font-size: .85em; }
  h1, h2, h3 { break-after: avoid; }
  pre, table, .release, .panel-card, .pricing-card, .component { break-inside: avoid; }
  a { color: #000; }
}
`;

export const cssSiteAdditions = String.raw`/* ── Status banner (statusBanner.ts) ─────────────────────────────── */
.status-banner { border-bottom: 1px solid var(--border); background: var(--surface); color: var(--text); font-size: .92rem; }
.status-banner-inner { display: flex; align-items: center; gap: .6rem; min-height: 44px; padding-top: .4rem; padding-bottom: .4rem; }
.status-banner p { margin: 0; }
.status-banner a { font-weight: 600; }
.status-banner-dot { flex: none; width: .6rem; height: .6rem; border-radius: 50%; background: var(--warn); }
.status-banner.warn { border-left: 4px solid var(--warn); }
.status-banner.danger { border-left: 4px solid var(--danger); }
.status-banner.danger .status-banner-dot { background: var(--danger); }
.status-banner.info { border-left: 4px solid var(--accent); }
.status-banner.info .status-banner-dot { background: var(--accent); }

/* ── Docs: the section menu stays in reach while you scroll ───────── */
@media (max-width: 960px) {
  .toc-mobile.toc-sticky { position: sticky; top: calc(var(--nav-h) + env(safe-area-inset-top)); z-index: 6; background: var(--surface); }
  .toc-mobile.toc-sticky[open] nav { max-height: 60vh; overflow-y: auto; overscroll-behavior: contain; }
  .docs-prose .doc-h { scroll-margin-top: calc(var(--nav-h) + 4rem); }
}
.doc-edit { font-weight: 600; }

/* ── 404: GitHub links ─────────────────────────────────────────────── */
.nf-source { display: flex; flex-wrap: wrap; gap: .5rem; list-style: none; padding: 0; margin: 0 0 1.25rem; }
.nf-source li { margin: 0; }

/* ── /support ──────────────────────────────────────────────────────── */
.support-guide { min-width: 0; }
.support-sec { margin: 0 0 2rem; }
.support-sec h2 { scroll-margin-top: calc(var(--nav-h) + 1rem); }

/* ── /changelog/archive ────────────────────────────────────────────── */
.archive-search { margin-top: 0; }
.archive-count { color: var(--text-2); }
.archive-table td[data-label="In short"] { min-width: 14rem; }
@media (max-width: 640px) {
  .archive-table thead { display: none; }
  .archive-table tr { display: block; padding: .6rem 0; border-bottom: 1px solid var(--border); }
  .archive-table th, .archive-table td { display: block; border: 0; padding: .15rem 0; }
  .archive-table td[data-label="In short"] { min-width: 0; }
}
`;
