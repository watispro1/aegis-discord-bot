"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dashboardRevampScript = void 0;
/**
 * Dashboard script (appended to /assets/dashboard.js): when a link to
 * another dashboard page takes more than a moment, the current page dims and
 * the skeleton at the top of <main> shows, so a slow server read looks like
 * loading rather than a dead click. Skipped while a form has unsaved changes
 * (the browser asks before leaving, and the page may stay). Coming back with
 * Back restores the page. Plain ES5, data attributes only, nothing inline.
 */
exports.dashboardRevampScript = String.raw `
(function () {
  'use strict';
  var doc = document;
  var main = doc.querySelector('main.app-content');
  var skeleton = doc.querySelector('[data-page-skeleton]');
  if (!main || !skeleton) return;
  var timer = null;

  var show = function () {
    var unsaved = doc.querySelector('[data-unsaved-bar]');
    if (unsaved && !unsaved.hidden) return;
    main.setAttribute('data-loading', '');
    main.setAttribute('aria-busy', 'true');
    skeleton.hidden = false;
  };
  var reset = function () {
    if (timer) { clearTimeout(timer); timer = null; }
    main.removeAttribute('data-loading');
    main.removeAttribute('aria-busy');
    skeleton.hidden = true;
  };

  doc.addEventListener('click', function (e) {
    if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    var a = e.target.closest ? e.target.closest('a[href]') : null;
    if (!a || a.target || a.hasAttribute('download')) return;
    var href = a.getAttribute('href');
    if (!href || href.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(href)) return;
    if (a.host && a.host !== location.host) return;
    if (a.pathname.indexOf('/dashboard') !== 0) return;
    if (a.pathname === location.pathname && a.search === location.search) return;
    if (timer) clearTimeout(timer);
    timer = setTimeout(show, 350);
  });
  window.addEventListener('pageshow', reset);
  doc.addEventListener('keydown', function (e) { if (e.key === 'Escape') reset(); });
})();
`;
