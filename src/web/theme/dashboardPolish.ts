/**
 * Dashboard polish (4.2 QoL): the session and offline bars, the changed-field
 * names in the unsaved bar, required marks, placeholder insert buttons, the
 * pager's "Go to page", "Open in Discord" links, error-page extras and 44px
 * tap targets on touch screens. Appended to cssDashboardRevamp, so it sits
 * after the older dashboard sheets. Glass gets nothing new: these surfaces
 * use the shared tokens, and the bars are solid on purpose (no blur).
 */
export const cssDashboardPolish = String.raw`/* ── Dashboard polish ─────────────────────────────────────────────── */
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
