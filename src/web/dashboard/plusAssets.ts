/**
 * Dashboard 3.1 assets, served as /assets/dashboard-plus.css and
 * /assets/dashboard-plus.js (linked from views/layout.ts). Kept apart from
 * the main bundle so the 3.1 pages (Votes, Mod team, Settings search, the
 * overview Shortcuts and the phone bottom bar) add one small file each.
 *
 * The script is plain ES5 and progressive: every page works without it. It
 * only adds live settings-search results (from the authed .json route) and
 * the bottom bar's Menu button. No inline scripts or styles; colours come
 * from the theme's CSS variables, so every theme applies.
 */

export const dashboardPlusCss = `
/* Summary strip hints: the 3.0 stat style (.app-body .stat dd) outranked them, so they showed as big as the figure. */
.app-body .module-stats .stat-hint { margin: .1rem 0 0; font: 400 .76rem/1.35 var(--sans); letter-spacing: 0; color: var(--muted); }
.app-body .case-table .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* Overview: Shortcuts */
.app-body .ov-shortcuts-list { list-style: none; margin: 0; padding: 0; display: grid; grid-template-columns: repeat(auto-fill, minmax(9.5rem, 1fr)); gap: .5rem; }
.app-body .ov-shortcut { display: flex; align-items: center; gap: .55rem; min-height: 44px; padding: .55rem .7rem; border: 1px solid var(--border); border-radius: var(--d-r, 8px); color: var(--text); text-decoration: none; background: var(--surface); }
.app-body .ov-shortcut:hover, .app-body .ov-shortcut:focus-visible { border-color: var(--accent); background: var(--hover, var(--surface)); }
.app-body .ov-shortcut .ico { flex: none; color: var(--muted); }

/* Settings search */
.app-body .settings-search { margin-bottom: 1rem; }
.app-body .settings-hits { list-style: none; margin: .5rem 0 0; padding: 0; }
.app-body .settings-hits li { padding: .5rem 0; border-bottom: 1px solid var(--border); }
.app-body .settings-hits li:last-child { border-bottom: 0; }
.app-body .settings-hits a { font-weight: 600; }

/* Phone bottom bar */
.app-body .bottom-nav { display: none; }
@media (max-width: 760px) {
  .app-body .bottom-nav { display: flex; position: fixed; left: 0; right: 0; bottom: 0; z-index: 40; justify-content: space-around; align-items: stretch;
    padding: .25rem .25rem calc(.25rem + env(safe-area-inset-bottom, 0px)); background: var(--surface); border-top: 1px solid var(--border); }
  .app-body .bottom-nav a, .app-body .bottom-nav button { flex: 1 1 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .15rem; min-height: 48px; min-width: 44px;
    padding: .2rem; border: 0; background: none; color: var(--muted); font: inherit; font-size: .72rem; text-decoration: none; cursor: pointer; border-radius: var(--d-r, 8px); }
  .app-body .bottom-nav [aria-current="page"] { color: var(--text); font-weight: 600; }
  .app-body .bottom-nav [aria-current="page"] .ico { color: var(--accent); }
  .app-body .bottom-nav a:focus-visible, .app-body .bottom-nav button:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; }
  .app-body .app-main { padding-bottom: calc(4.25rem + env(safe-area-inset-bottom, 0px)); }
  .app-body .case-table .num { text-align: left; }
}
@media print { .app-body .bottom-nav { display: none !important; } }
`;

export const dashboardPlusScript = String.raw`
(function () {
  'use strict';
  var doc = document;

  /* Bottom bar: Menu opens the same drawer as the top bar's Menu button. */
  var menu = doc.querySelector('[data-bottom-menu]');
  if (menu) menu.addEventListener('click', function (e) {
    var t = doc.querySelector('[data-drawer-toggle]');
    if (t) { e.preventDefault(); e.stopPropagation(); t.click(); }
  });

  /* Settings search: live results as you type, from the authed .json route. */
  var form = doc.querySelector('[data-settings-search]');
  if (!form || !window.fetch) return;
  var input = form.querySelector('[data-settings-search-input]');
  var out = doc.querySelector('[data-settings-search-results]');
  var url = form.getAttribute('data-settings-search-url');
  if (!input || !out || !url) return;
  var timer = 0, seq = 0;
  function esc(s) { return String(s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function render(data) {
    var hits = (data && data.hits) || [];
    if (!data.q) { out.innerHTML = '<p class="faint">Type to search every setting.</p>'; return; }
    if (!hits.length) { out.innerHTML = '<p class="faint">No setting matches \u201c' + esc(data.q) + '\u201d. Try a shorter word.</p>'; return; }
    out.innerHTML = '<p class="faint">' + (hits.length === 1 ? '1 setting matches' : hits.length + ' settings match') + ' \u201c' + esc(data.q) + '\u201d.</p><ul class="search-hits settings-hits">' +
      hits.map(function (h) { return /^\/dashboard\//.test(h.href) ? '<li><a href="' + esc(h.href) + '">' + esc(h.title) + '</a> <span class="faint">' + esc(h.detail) + '</span></li>' : ''; }).join('') + '</ul>';
  }
  function run() {
    var q = input.value.replace(/\s+/g, ' ').trim().slice(0, 64), mine = ++seq;
    fetch(url + '?q=' + encodeURIComponent(q), { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) { if (data && mine === seq) render(data); })
      .catch(function () {});
  }
  input.addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(run, 150); });
})();
`;
