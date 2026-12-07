/**
 * Dashboard revamp: the overview's health tiles, the tighter stat strip, case
 * tables that stack on phones, tidier ticket rows, the Premium nav group,
 * the loading skeleton shown while the next page loads, and focus rings that
 * stay visible on every theme. Tokens only, scoped to .app-body; Glass picks
 * the surfaces up from its own rules.
 */
import { cssDashboardPolish } from "./dashboardPolish";

const revampCss = String.raw`/* Dashboard revamp */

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
`;
// The 4.2 polish rides at the end of this sheet, so theme/index.ts needs no new entry.
export const cssDashboardRevamp = revampCss + cssDashboardPolish;
