/** Consolidated dashboard stylesheet layers (merged from dashboardRedesign, dashboardRefresh, dashboardRevamp, dashboardPolish). */
export const cssDashboardRedesign = String.raw`
/* Stats strip: modern SaaS metric band with crisp dividers and subtle hover. */
.stat-grid { gap: 0; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); overflow: hidden; grid-template-columns: repeat(auto-fit, minmax(min(10.5rem, 100%), 1fr)); box-shadow: 0 1px 3px rgba(0,0,0,.02); }
.stat-grid > .stat, .stat-grid > .stat-link > .stat, .stat-grid > li { border: 0; border-radius: 0; background: transparent; box-shadow: none; }
.stat-grid > * { border-left: 1px solid var(--border); border-top: 1px solid var(--border); margin: -1px 0 0 -1px; min-width: 0; }
.stat { padding: 1.1rem 1.25rem; transition: background .15s ease; }
.stat:hover, .stat-link:hover .stat { background: var(--bg-sunk); box-shadow: none; border-color: var(--border); transform: none; }
.stat dt { font: 600 .72rem/1.4 var(--mono); color: var(--faint); text-transform: uppercase; letter-spacing: .06em; margin-bottom: .3rem; }
.stat dd { font: 700 1.65rem/1.1 var(--mono); font-variant-numeric: tabular-nums; color: var(--text); }
.stat dd small { font: 500 .8rem var(--sans); color: var(--muted); background: var(--bg-sunk); padding: .1rem .4rem; border-radius: 4px; vertical-align: middle; margin-left: .3rem; }
.stat-link:hover .stat dd, .stat-link:hover dd { color: var(--accent); }
.guild-item, .dash-fact { box-shadow: none; }

/* Sidebar: brand, filter, footer */
.side-brand-name { font-weight: 600; font-size: .95rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
[data-nav-item][hidden], .nav-group[hidden] { display: none; }
.side-link mark { background: var(--accent-soft); color: inherit; border-radius: 2px; }
.switcher-filter { padding: .4rem .5rem; }
.switcher-filter input { width: 100%; min-height: 36px; padding: .3rem .6rem; font: inherit; font-size: .88rem; color: var(--text); background: var(--bg); border: 1px solid var(--border-strong); border-radius: var(--r); }
.switcher-list li[hidden] { display: none; }

/* Sidebar collapse toggle and collapsed state (desktop only; set by dashboard.js). */
.side-collapse { display: inline-flex; align-items: center; justify-content: center; width: 36px; height: 36px; border: 1px solid var(--border); border-radius: var(--r-lg, var(--r)); background: transparent; color: var(--muted); cursor: pointer; transition: color .12s ease, border-color .12s ease, background .12s ease; }
.side-collapse:hover { color: var(--text); border-color: var(--border-strong); background: var(--bg-sunk); }
.side-collapse[aria-pressed="true"] span[aria-hidden] { display: inline-block; transform: scaleX(-1); }
.app[data-collapsed] { grid-template-columns: 4rem minmax(0, 1fr); }
.app[data-collapsed] .app-side { padding-left: .5rem; padding-right: .5rem; overflow-x: hidden; }
.app[data-collapsed] .nav-group-title { display: none; }
.app[data-collapsed] .side-link { justify-content: center; padding: .4rem; font-size: 0; gap: 0; }
.app[data-collapsed] .side-link .side-icon { font-size: 1.15rem; width: auto; }

/* Page header */
.dash-head { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: .85rem 1.5rem; margin: 0 0 1.75rem; padding: 0 0 1.25rem; border-bottom: 1px solid var(--border); }
.dash-head-text { min-width: 0; flex: 1 1 22rem; }
.dash-head h1 { margin: .15rem 0 .4rem; font-size: 1.85rem; font-weight: 700; letter-spacing: -.02em; }
.dash-head .lead { margin: 0; max-width: 72ch; font-size: .98rem; color: var(--muted); line-height: 1.5; }
.dash-eyebrow { display: block; font: 600 .74rem/1.4 var(--mono); color: var(--accent); text-transform: uppercase; letter-spacing: .08em; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin-bottom: .25rem; }
.dash-head-actions { display: flex; flex-wrap: wrap; gap: .6rem; align-items: center; }

/* Navigation progress bar */
.nav-progress { position: fixed; top: 0; left: 0; z-index: 1000; height: 3px; width: 0; background: var(--accent); opacity: 0; pointer-events: none; }
.nav-progress.is-active { opacity: 1; width: 80%; transition: width 8s cubic-bezier(.1,.7,.2,1), opacity .1s; }
.nav-progress.is-done { opacity: 0; width: 100%; transition: width .15s, opacity .3s .15s; }

/* Unsaved bar */
.unsaved-text { display: inline-flex; align-items: center; gap: .6rem; font-weight: 500; }
.unsaved-dot { width: 9px; height: 9px; border-radius: 50%; background: var(--warn, #b7791f); flex: none; box-shadow: 0 0 0 3px rgba(183, 121, 31, .2); }
.unsaved-count { font: 600 .82rem var(--mono); color: var(--faint); }
.unsaved-count:empty { display: none; }
.unsaved-kbd { margin-left: .45rem; padding: .1rem .4rem; font: 600 .72rem var(--mono); border: 1px solid currentColor; border-radius: 4px; opacity: .85; }

/* Empty states */
.empty-state { display: flex; align-items: flex-start; gap: 1rem; padding: 1.25rem 1.4rem; border: 1px dashed var(--border-strong); border-radius: 12px; background: var(--surface); color: var(--muted); }
.empty-state[hidden] { display: none; }
.empty-icon { flex: none; display: inline-grid; place-items: center; width: 2.25rem; height: 2.25rem; border: 1px solid var(--border); border-radius: 8px; font: 600 1.1rem var(--mono); color: var(--faint); background: var(--bg-sunk); }
.empty-body strong { color: var(--text); }
.empty-action { margin-left: .5rem; }

/* Error page */
.dash-error { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 2.25rem; align-items: start; max-width: 54rem; margin: 3rem auto; padding: 2rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); box-shadow: 0 4px 20px rgba(0,0,0,.04); }
.dash-error-code { display: flex; flex-direction: column; align-items: center; justify-content: center; min-width: 8rem; padding: 1.25rem; border: 1px solid var(--border); border-radius: 10px; background: var(--bg); }
.dash-error-code span { font: 700 2.6rem/1 var(--mono); color: var(--accent); font-variant-numeric: tabular-nums; }
.dash-error[data-status^="5"] .dash-error-code span { color: var(--danger, #b42318); }
.dash-error-code small { margin-top: .4rem; font: 600 .72rem var(--mono); color: var(--faint); text-transform: uppercase; letter-spacing: .06em; text-align: center; }
.dash-error-body h1 { margin-top: 0; }
.dash-error-hints { margin-top: 1.25rem; padding-top: 1.25rem; border-top: 1px solid var(--border); }
.dash-error-hints h2 { margin: 0 0 .5rem; font: 600 .75rem var(--mono); color: var(--faint); text-transform: uppercase; letter-spacing: .06em; }
.dash-error-hints ul { margin: 0; padding-left: 1.25rem; color: var(--muted); line-height: 1.5; }

/* Landing hero */
.dash-landing { display: grid; grid-template-columns: minmax(0, 1.3fr) minmax(0, 1fr); gap: 2.5rem; align-items: center; margin: 2.5rem 0 2rem; padding: 2.25rem 2rem; border: 1px solid var(--border); border-radius: 16px; background: var(--surface); box-shadow: 0 4px 24px rgba(0,0,0,.03); }
.dash-landing-text h1 { margin: .25rem 0 .75rem; font-size: 2rem; letter-spacing: -.02em; }
.dash-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(16rem, 100%), 1fr)); gap: 0; list-style: none; padding: 0; margin: 0 0 2.5rem; border: 1px solid var(--border); border-radius: 12px; overflow: hidden; }
.dash-fact { display: grid; grid-template-columns: auto 1fr; gap: .2rem .85rem; padding: 1.2rem 1.35rem; border-left: 1px solid var(--border); border-top: 1px solid var(--border); margin: -1px 0 0 -1px; background: var(--surface); }
.dash-fact-icon { grid-row: span 2; color: var(--accent); font: 600 1.2rem var(--mono); }
.dash-fact span:last-child { color: var(--muted); font-size: .9rem; line-height: 1.45; }

/* Server picker cards */
.picker-tools { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; margin: 0 0 1.25rem; }
.guild-list { list-style: none; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(min(19rem, 100%), 1fr)); gap: .85rem; }
.guild-list li[hidden] { display: none; }
.guild-item { display: flex; align-items: center; gap: .85rem; min-height: 68px; padding: .85rem 1.15rem; border: 1px solid var(--border); border-radius: 12px; background: var(--surface); color: var(--text); text-decoration: none; transition: border-color .15s ease, box-shadow .15s ease, transform .15s ease; }
.guild-item:hover { border-color: var(--accent); box-shadow: 0 6px 20px rgba(0,0,0,.05); transform: translateY(-1px); }
.guild-item.last-used { border-color: var(--border-strong); }
.guild-text { display: flex; flex-direction: column; min-width: 0; flex: 1; }
.guild-text .name { font-weight: 600; font-size: .98rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.guild-role { font: 500 .76rem var(--mono); color: var(--faint); margin-top: .15rem; }
.guild-go { color: var(--faint); font-size: 1.15rem; transition: transform .15s ease, color .15s ease; }
.guild-item:hover .guild-go { color: var(--accent); transform: translateX(3px); }
.picker-icon { flex: none; width: 44px; height: 44px; border-radius: 10px; font-size: 1.1rem; }
.picker-icon.has-img { object-fit: cover; }
.guild-list-invite .guild-item { border-style: dashed; background: transparent; }

/* Footer */
.dash-foot-links, .dash-foot-v { white-space: nowrap; }

/* Focus rings */
.side-link:focus-visible, .guild-item:focus-visible, .side-collapse:focus-visible, .stat-link:focus-visible, .empty-action:focus-visible, .dash-head-actions :focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px;
}

@media (prefers-reduced-motion: reduce) {
  .nav-progress, .nav-progress.is-active, .nav-progress.is-done, .guild-item, .guild-go { transition: none; }
}

@media (max-width: 900px) {
  .side-collapse { display: none; }
  .app[data-collapsed] { grid-template-columns: minmax(0, 1fr); }
  .app[data-collapsed] .nav-group-title { display: flex; }
  .app[data-collapsed] .side-link { justify-content: flex-start; font-size: .91rem; gap: .65rem; padding: .35rem .65rem; }
  .dash-landing { grid-template-columns: minmax(0, 1fr); gap: 1.75rem; margin-top: 1.5rem; padding: 1.5rem; }
  .dash-error { grid-template-columns: minmax(0, 1fr); gap: 1.25rem; margin: 1.5rem 0; padding: 1.25rem; }
  .dash-error-code { flex-direction: row; gap: 1rem; justify-content: flex-start; min-width: 0; }
  .dash-error-code span { font-size: 2rem; }
  .dash-head { align-items: flex-start; flex-direction: column; }
  .dash-head-text { flex: 0 1 auto; width: 100%; }
}
@media (max-width: 560px) {
  .stat-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .stat dd { font-size: 1.35rem; }
  .guild-list { grid-template-columns: minmax(0, 1fr); }
  .unsaved-kbd { display: none; }
}
`;

export const cssDashboardRefresh = String.raw`/* ── Dashboard refresh ───────────────────────────────────────────── */
/* Empty states. Older markup without the icon/body wrapper stacks as one block
   instead of turning every text node into a flex column. */
.empty-state:not([hidden]):not(:has(> .empty-body)) { display: block; }
.empty-body { flex: 1; min-width: 0; }
.empty-body > strong:first-child { display: block; margin-bottom: .2rem; }
.empty-actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; }
.empty-actions .empty-action { margin-left: 0; }
.app-content .empty-state { margin: 0 0 1.5rem; }

/* Toasts move above the unsaved bar while it is showing, so Save and Discard stay reachable. */
body[data-unsaved="true"] .toast-region,
body:has(.unsaved-bar:not([hidden])) .toast-region { bottom: 5.5rem; }

/* Common settings on the overview */

/* Case filters: a plain panel on wide screens, a foldable one on phones */
.filter-panel { margin: 0 0 1.25rem; }
.filter-panel > .filter-bar { margin-bottom: 0; }
.filter-panel-summary { display: flex; align-items: center; gap: .5rem; min-height: 44px; padding: .45rem .9rem; border: 1px solid var(--border); border-radius: var(--r); background: var(--surface); font-weight: 600; cursor: pointer; list-style: none; }
.filter-panel-summary::-webkit-details-marker { display: none; }
.filter-panel-summary::after { content: "▾"; margin-left: auto; color: var(--faint); }
.filter-panel[open] > .filter-panel-summary { margin-bottom: .75rem; }
.filter-panel[open] > .filter-panel-summary::after { content: "▴"; }
.filter-count { padding: 0 .45rem; border-radius: 999px; background: var(--accent-soft); color: var(--text); font: 500 .75rem var(--mono); }
@media (min-width: 721px) {
  .filter-panel > .filter-panel-summary { display: none; }
}

@media (max-width: 640px) {
  /* The site-wide tab bleed is for the public pages' wider gutters; inside the app it overflowed the page. */
  .app-content .tabs { margin-right: 0; padding-right: 0; }
  /* Toasts drop from the top on phones, clear of the unsaved bar and the thumb. */
  .toast-region,
  body[data-unsaved="true"] .toast-region,
  body:has(.unsaved-bar:not([hidden])) .toast-region { top: .75rem; bottom: auto; left: 1rem; right: 1rem; width: auto; }
  .unsaved-bar { bottom: .75rem; }
  .unsaved-bar .btn-row { width: 100%; }
  .unsaved-bar .btn-row .btn { flex: 1 1 0; }
  .unsaved-kbd { display: none; }
}
/* Keyboard-shortcut help is no use on touch screens. */
@media (hover: none) and (pointer: coarse) {
  .app-top [data-shortcuts-open] { display: none; }
}

/* Dashboard sign-in page */
.dash-landing-v2 { align-items: center; padding: 1rem 0 2.5rem; border-bottom: 1px solid var(--border); margin-bottom: 2rem; }
.dash-landing-v2 h1 { font-size: clamp(2rem, 4vw, 2.8rem); line-height: 1.1; }
.landing-fine { margin: 1rem 0 0; font-size: .85rem; }
.landing-steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 0; border: 1px solid var(--border); border-radius: var(--r-lg, var(--r)); background: var(--surface); counter-reset: none; }
.landing-step { display: grid; grid-template-columns: 2.25rem minmax(0, 1fr); gap: .8rem; padding: 1rem 1.1rem; border-top: 1px solid var(--border); }
.landing-step:first-child { border-top: 0; }
.landing-step-n { display: inline-flex; align-items: center; justify-content: center; width: 2.25rem; height: 2.25rem; border-radius: 50%; background: var(--accent-soft); color: var(--text); font: 600 .9rem var(--mono); }
.landing-step-text { display: grid; gap: .15rem; }
.landing-step-text span { color: var(--muted); font-size: .9rem; }
.landing-facts .dash-facts { gap: .75rem; border: 0; }
.landing-facts .dash-fact { margin: 0; border: 1px solid var(--border); border-radius: var(--r); }

/* Server picker */
.dash-head-actions .picker-refresh { margin: 0; }
.picker-section { margin: 0 0 2rem; }
.picker-section .section-title { margin-top: 0; }
.picker-invite { padding: 1.1rem 1.25rem; border: 1px dashed var(--border-strong); border-radius: var(--r-lg, var(--r)); }
.picker-invite .guild-list { margin-bottom: 1rem; }
.picker-invite .invite-help { margin-bottom: 0; font-size: .88rem; }
.picker-foot { font-size: .88rem; }

/* Glass touches for these pieces live in glassDashboard.ts with the rest of Glass. */
`;

export const cssDashboardRevamp = String.raw`/* Dashboard revamp */

/* Health tiles: a row under the health card's summary. */
.ov-health .ov-tiles { grid-column: 1 / -1; }
.ov-tiles { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(13rem, 100%), 1fr)); gap: .6rem; margin: .35rem 0 0; padding: 0; list-style: none; }
.ov-tile {
  --tile: var(--accent);
  display: flex; flex-direction: column; gap: .2rem; min-width: 0; margin: 0; padding: .75rem .85rem;
  border: 1px solid var(--border); border-radius: var(--d-r); background: var(--bg-sunk, var(--surface));
}
.ov-tile[data-tone="ok"] { --tile: var(--ok); }
.ov-tile[data-tone="warn"] { --tile: var(--warn); }
.ov-tile[data-tone="bad"] { --tile: var(--danger); border-color: color-mix(in srgb, var(--danger) 45%, var(--border)); }
.ov-tile-label { display: inline-flex; align-items: center; gap: .4rem; font: 600 .7rem/1.3 var(--mono); letter-spacing: .06em; text-transform: uppercase; color: var(--muted); }
.ov-tile-dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--tile); box-shadow: 0 0 0 3px color-mix(in srgb, var(--tile) 22%, transparent); }
.ov-tile-value { font-size: 1.02rem; font-weight: 650; color: var(--text); font-variant-numeric: tabular-nums; }
.ov-tile-detail { font-size: .82rem; line-height: 1.45; color: var(--muted); overflow-wrap: anywhere; }
.ov-tile-detail strong { color: var(--text); font-weight: 600; }
.ov-tile-link { margin-top: auto; padding-top: .25rem; font-size: .82rem; font-weight: 600; }
.ov-progress { display: block; width: 100%; height: 6px; margin: .3rem 0 .1rem; border: 0; border-radius: 99px; overflow: hidden; background: var(--border); color: var(--tile); appearance: none; -webkit-appearance: none; }
.ov-progress::-webkit-progress-bar { background: var(--border); border-radius: 99px; }
.ov-progress::-webkit-progress-value { background: var(--tile); border-radius: 99px; }
.ov-progress::-moz-progress-bar { background: var(--tile); border-radius: 99px; }

/* Six stat cards: three per row, all six on one row on wide screens, two on phones.
   The icon sits in the card's bottom corner so the label has the full width
   and "Automod hits, 7 days" stays on one line. */
.app-body .app-content .ov-stats { grid-template-columns: repeat(3, minmax(0, 1fr)); }
@media (min-width: 1400px) { .app-body .app-content .ov-stats { grid-template-columns: repeat(6, minmax(0, 1fr)); } }
.app-body .ov-stats .stat { position: relative; }
.app-body .ov-stats .stat dt { display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.app-body .ov-stats .stat-ico { position: absolute; right: .8rem; bottom: .8rem; }
.app-body .ov-stats dd { padding-right: 2.1rem; }
.app-body .ov-stats dd small { display: block; margin: .15rem 0 0; padding: 0; border: 0; background: none; font-size: .74rem; font-weight: 500; color: var(--muted); }

/* Copy buttons in tables show on row hover or focus, so IDs stop crowding the cells. */
@media (hover: hover) {
  .app-body .case-table .copy-id { opacity: 0; transition: opacity .12s var(--d-ease, ease); }
  .app-body .case-table tr:hover .copy-id, .app-body .case-table .copy-id:focus-visible { opacity: 1; }
}
.app-body .case-table td .faint { font-family: var(--mono); font-size: .74rem; white-space: nowrap; }

/* Recent cases on the overview: when the card is narrow, each case wraps onto
   two labelled lines instead of scrolling sideways. */
.ov-cases { container-type: inline-size; }
@container (max-width: 44rem) {
  .app-body .ov-cases .case-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .app-body .ov-cases .case-table, .app-body .ov-cases .case-table tbody { display: block; width: 100%; }
  .app-body .ov-cases .case-table tr { display: flex; flex-wrap: wrap; align-items: baseline; gap: .3rem 1rem; padding: .6rem .75rem; border-bottom: 1px solid var(--border); }
  .app-body .ov-cases .case-table td { display: inline-flex; flex-wrap: wrap; align-items: baseline; gap: .2rem .4rem; min-width: 0; padding: 0; border: 0; white-space: normal; overflow-wrap: anywhere; }
  .app-body .ov-cases .case-table td[data-label]::before { content: attr(data-label); font: 600 .66rem/1.6 var(--mono); letter-spacing: .05em; text-transform: uppercase; color: var(--faint); }
  .app-body .ov-cases .case-table td[data-label="Reason"] { flex-basis: 100%; }
  .app-body .ov-cases .table-wrap { overflow: visible; }
}

/* Open tickets: who and when on one line, wrapping cleanly on phones. */
.ov-ticket { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .2rem 1rem; }
.ov-ticket-main { min-width: 0; overflow-wrap: anywhere; }
.ov-ticket-meta { font-size: .84rem; color: var(--muted); white-space: nowrap; }

/* Sidebar: the Alpha tag sits on the Premium group's title. */
.nav-group-title .theme-beta { margin-left: .35rem; vertical-align: 1px; }

/* Loading skeleton, shown by dashboard.js when the next page takes a moment. */
.page-skeleton { display: grid; gap: .7rem; margin: 0 0 var(--d-gap, 1rem); }
.page-skeleton[hidden] { display: none; }
.skeleton { display: block; height: .9rem; border-radius: 6px; background: linear-gradient(90deg, var(--border) 0%, var(--hover, var(--border)) 50%, var(--border) 100%); background-size: 200% 100%; animation: sk-shimmer 1.2s linear infinite; }
.sk-title { width: min(18rem, 60%); height: 1.6rem; }
.sk-line { width: min(36rem, 90%); }
.sk-block { height: 6.5rem; border-radius: var(--d-r-lg, 10px); }
.app-content[data-loading] > :not(.page-skeleton) { opacity: .45; pointer-events: none; transition: opacity .15s; }
@keyframes sk-shimmer { from { background-position: 100% 0; } to { background-position: -100% 0; } }
@media (prefers-reduced-motion: reduce) {
  .skeleton { animation: none; }
  .app-content[data-loading] > :not(.page-skeleton) { transition: none; }
}

/* Focus rings that read on every theme and never vanish behind a hover style. */
.app-body :is(a, button, summary, input, select, textarea, [tabindex]):focus-visible {
  outline: 2px solid var(--accent); outline-offset: 2px; box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 25%, transparent);
}
.app-body .side-link:focus-visible { outline-offset: -2px; }

/* Empty states: centred, with the icon in a soft circle. */
.app-body .empty-state { align-items: center; padding: 1.4rem 1.2rem; border: 1px dashed var(--border); border-radius: var(--d-r); }
.app-body .empty-icon { display: grid; place-items: center; flex: none; width: 2.5rem; height: 2.5rem; border-radius: 50%; background: var(--accent-soft); color: var(--accent); }

@media (max-width: 640px) {
  .ov-tiles { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: .45rem; }
  .ov-tile { padding: .6rem .65rem; }
  .ov-tile-detail { font-size: .78rem; }
  .app-body .app-content .ov-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }

  /* Case tables become one card per row, each cell labelled from data-label. */
  .app-body .case-table thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .app-body .case-table, .app-body .case-table tbody, .app-body .case-table tr, .app-body .case-table td { display: block; width: 100%; }
  .app-body .case-table tr { padding: .55rem .2rem; border-bottom: 1px solid var(--border); }
  .app-body .case-table td { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25rem .4rem; padding: .3rem .5rem; border: 0; white-space: normal; }
  .app-body .case-table td[data-label]::before { content: attr(data-label); flex: 0 0 6rem; font: 600 .7rem/1.6 var(--mono); letter-spacing: .05em; text-transform: uppercase; color: var(--faint); }
  .app-body .case-table td:first-child { font-size: .82rem; }
  .app-body .table-wrap:has(.case-table) { overflow: visible; border: 0; }
  .ov-ticket-meta { white-space: normal; }
}
@media (max-width: 520px) {
  .ov-tiles { grid-template-columns: minmax(0, 1fr); }
  .ov-tile-link { padding-top: .1rem; }
}
/* ── Dashboard polish ─────────────────────────────────────────────── */
.session-bar, .offline-bar { position: fixed; z-index: 58; left: 50%; top: .75rem; transform: translateX(-50%); width: min(40rem, calc(100vw - 2rem)); display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: .6rem 1rem; padding: .7rem 1rem; border: 1px solid var(--warn); border-radius: 10px; background: var(--surface); color: var(--text); box-shadow: 0 10px 30px rgba(0,0,0,.18); }
.session-bar p, .offline-bar p { margin: 0; font-size: .92rem; }
.session-bar[hidden], .offline-bar[hidden] { display: none; }
.session-bar[data-ended] { border-color: var(--danger); }
.offline-bar { top: auto; bottom: 5.5rem; }
.unsaved-fields { font-weight: 400; opacity: .85; overflow-wrap: anywhere; }
.req-mark { color: var(--danger); font-weight: 600; margin-left: .15rem; }
.insert-row { display: flex; flex-wrap: wrap; align-items: center; gap: .35rem; margin: -.25rem 0 .75rem; }
.insert-row[hidden] { display: none; }
.insert-row .btn { font-family: var(--mono, ui-monospace, monospace); }
.channel-open { display: inline-block; margin-top: .3rem; font-size: .85rem; }
.channel-open[hidden] { display: none; }
.discord-link, .person-link { white-space: nowrap; }
.person-link { color: inherit; text-decoration: none; }
.person-link:hover, .person-link:focus-visible { text-decoration: underline; }
.pager { flex-wrap: wrap; }
.pager-jump { display: inline-flex; align-items: center; gap: .35rem; margin: 0; }
.pager-jump label { font-size: .85rem; color: var(--muted); }
.pager-jump input { width: 4.5rem; }
.copy-link { display: inline-flex; align-items: center; gap: .35rem; }
.user-session { margin: .25rem 0 .5rem; font-size: .8rem; }
.dash-error-time { margin-top: .75rem; font-size: .85rem; }
.transcript-actions { flex-wrap: wrap; margin-bottom: 1rem; }

/* Touch screens: every small control is at least 44px to tap. */
@media (pointer: coarse) {
  .app-body .btn.sm, .app-body .btn.xs, .app-body .copy-id, .app-body .copy-btn, .app-body .chip,
  .app-body .pager .btn, .app-body .icon-btn, .app-body .quick-filters a, .app-body .section-jump a,
  .app-body .pick-chip button, .app-body .toast button, .pager-jump input { min-height: 44px; min-width: 44px; }
  .app-body .check input[type="checkbox"] { min-width: 22px; min-height: 22px; }
}
@media (max-width: 640px) {
  .pager { gap: .6rem; }
  .pager-jump { width: 100%; }
}
`;
