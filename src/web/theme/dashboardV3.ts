/**
 * Dashboard 3.0 layer: the redesign that sits on top of the earlier dashboard
 * rules (dashboardShell, dashboardSurfaces, dashboardOverview, dashboardRevamp).
 * It owns the 3.0 sidebar (server switcher in the sidebar, six job groups, no
 * duplicate filter or footer), the overview's Quick toggles card, settings
 * sections as consistent cards with a header strip, and the phone rules:
 * nothing wider than the screen from 360px up and every control at least
 * 44px tall on touch screens and narrow windows. Light is the default; the
 * selectable themes (themes.ts, glass*.ts) come after this and still apply.
 */
export const cssDashboardV3 = String.raw`
/* Sidebar: the server switcher replaces the old server box and the top-bar switcher */
.app-body .app-side { display: flex; flex-direction: column; height: 100vh; max-height: 100vh; }
.app-body .side-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
.app-body .side-server { margin: .25rem 0 .75rem; }
.app-body .side-switcher { margin: 0; }
.app-body .side-switcher .switcher-current { min-height: 52px; background: var(--bg); }
.app-body .side-switcher .g-text { display: flex; flex-direction: column; min-width: 0; flex: 1 1 auto; line-height: 1.25; }
.app-body .side-switcher .g-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 650; }
.app-body .side-switcher .g-meta { font-size: .76rem; color: var(--muted); }
.app-body .side-switcher .caret { margin-left: auto; color: var(--faint); }
.app-body .nav-group-title { letter-spacing: .06em; }
.app-body .app[data-collapsed] .side-switcher .g-text, .app-body .app[data-collapsed] .side-switcher .caret { display: none; }

/* Account menu: keyboard shortcuts moved here from the top bar */
.user-shortcuts { display: flex; width: 100%; justify-content: flex-start; gap: .5rem; margin: .65rem 0 .35rem; }
.user-shortcuts kbd { margin-left: auto; font: 600 .72rem var(--mono); padding: 0 .35rem; border: 1px solid var(--border-strong); border-radius: 4px; }

/* Page header: breadcrumb, title, lead, actions */
.app-body .breadcrumbs { font-size: .85rem; margin-bottom: .35rem; }
.app-body .dash-head { gap: 1rem 1.5rem; margin-bottom: 1.25rem; }
.app-body .dash-head .lead { max-width: 60ch; }

/* Overview: Quick toggles */
.qt-list { list-style: none; margin: .25rem 0 0; padding: 0; }
.qt-row { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: .5rem .75rem; min-height: 52px; padding: .25rem 0; border-top: 1px solid var(--border); }
.qt-row:first-child { border-top: 0; }
.qt-name { font-weight: 600; color: var(--text); text-decoration: none; overflow-wrap: anywhere; padding: .6rem 0; }
.qt-name:hover { color: var(--accent); text-decoration: underline; }
.qt-state { font: 600 .74rem var(--mono); text-transform: uppercase; letter-spacing: .04em; color: var(--muted); }
.qt-state[data-state="on"] { color: var(--ok); }
.qt-form { margin: 0; }
.qt-switch { min-height: 44px; min-width: 56px; padding: .3rem .55rem; justify-content: center; }
.qt-manage { min-height: 44px; }
.qt-note { margin: .6rem 0 0; font-size: .8rem; }

/* Settings and module forms: one card style for every section */
.app-body .dash-form fieldset, .app-body .mod-settings > fieldset { padding: 0 1.25rem 1.25rem; overflow: hidden; }
.app-body .dash-form fieldset > legend, .app-body .mod-settings > fieldset > legend { float: left; width: calc(100% + 2.5rem); margin: 0 -1.25rem 1rem; padding: .8rem 1.25rem; font-size: 1rem; font-weight: 650; border-bottom: 1px solid var(--border); background: var(--bg-sunk); }
.app-body .dash-form fieldset > legend + *, .app-body .mod-settings > fieldset > legend + * { clear: both; }
.app-body .dash-form input[type="checkbox"], .app-body .mod-settings input[type="checkbox"] { width: 1.15rem; height: 1.15rem; accent-color: var(--accent); }
.app-body .dash-form [aria-invalid="true"], .app-body .mod-settings [aria-invalid="true"] { border-color: var(--danger); box-shadow: 0 0 0 1px var(--danger); }

/* Touch screens and narrow windows: 44px tap targets, 16px form text */
@media (max-width: 760px), (pointer: coarse) {
  .app-body .side-link, .app-body .nav-group-title, .app-body .switcher-list a, .app-body .user-panel .btn, .app-body .user-panel-links a { min-height: 44px; }
  .app-body .user-panel-links a { display: inline-flex; align-items: center; }
  .app-body .icon-btn, .app-body .drawer-close, .app-body .drawer-toggle, .app-body .palette-btn, .app-body .user-menu summary, .app-body .theme-toggle { min-height: 44px; min-width: 44px; }
  .app-body .btn.sm, .app-body .btn.xs, .app-body .tabs a, .app-body .chip, .app-body .text-link.ov-tile-link { min-height: 44px; }
  .app-body .copy-id { min-width: 44px; min-height: 44px; }
  .app-body .dash-form input[type="checkbox"], .app-body .mod-settings input[type="checkbox"] { width: 1.5rem; height: 1.5rem; }
  .app-body .app-content input, .app-body .app-content select, .app-body .app-content textarea { font-size: 16px; }
  .app-body .dash-foot a { display: inline-flex; align-items: center; min-height: 44px; }
}

/* Phones: one column, a compact top bar, nothing wider than the screen */
@media (max-width: 760px) {
  .app-body .app-top { gap: .4rem; }
  .app-body .palette-btn-text, .app-body .palette-kbd, .app-body .user-name { display: none; }
  .app-body .dash-head { flex-direction: column; align-items: stretch; }
  .app-body .dash-head-actions { display: flex; flex-wrap: wrap; gap: .5rem; }
  .app-body .dash-head-actions .btn { flex: 1 1 auto; justify-content: center; }
  .app-body .ov-columns { grid-template-columns: minmax(0, 1fr); }
  .app-body .app-content { padding-left: 1rem; padding-right: 1rem; }
  .app-body .app-content .panel-card, .app-body .dash-form fieldset { padding-left: 1rem; padding-right: 1rem; }
  .app-body .dash-form fieldset > legend, .app-body .mod-settings > fieldset > legend { width: calc(100% + 2rem); margin-left: -1rem; margin-right: -1rem; padding-left: 1rem; padding-right: 1rem; }
  .app-body .app-content pre, .app-body .app-content code { overflow-wrap: anywhere; white-space: pre-wrap; }
}
@media (max-width: 400px) {
  .app-body .ov-stats { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
  .app-body .qt-row { grid-template-columns: minmax(0, 1fr) auto; }
  .app-body .qt-state { display: none; }
}

/* Dashboard 3.2.0: Logging page bulk buttons and the "Mod log and /voice" card. */
.log-bulk { display: flex; flex-wrap: wrap; align-items: center; gap: .4rem .5rem; margin: 0 0 .75rem; }
.voice-mod-list { display: grid; gap: .6rem; margin: .75rem 0 0; }
.voice-mod-list > div { display: grid; grid-template-columns: minmax(9rem, 14rem) minmax(0, 1fr); gap: .25rem 1rem; align-items: baseline; padding: .55rem 0; border-top: 1px solid var(--border); }
.voice-mod-list dt { font-weight: 600; font-size: .9rem; }
.voice-mod-list dd { margin: 0; display: flex; flex-wrap: wrap; align-items: baseline; gap: .35rem .5rem; min-width: 0; overflow-wrap: anywhere; }
@media (max-width: 640px) {
  .voice-mod-list > div { grid-template-columns: minmax(0, 1fr); }
}
`;
