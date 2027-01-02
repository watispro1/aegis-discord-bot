/**
 * Logging page helpers (dashboard 3.2.0), part of /assets/dashboard.js.
 * Plain ES5 and progressive: the buttons are data-js-only, and the form saves
 * the same way without them. "Tick all", "Untick all" and "Defaults" set the
 * event-type checkboxes (Defaults: everything except voice activity, which is
 * opt-in) and fire `change`, so unsaved-changes tracking sees the edit; a
 * live line says how many event types are on.
 */
export const dashboardLoggingScript = String.raw`
(function () {
  'use strict';
  var doc = document;
  var grid = doc.querySelector('[data-log-grid]');
  if (!grid) return;
  var boxes = Array.prototype.slice.call(grid.querySelectorAll('input[type="checkbox"][name^="cat_"]'));
  var out = doc.querySelector('[data-log-count]');
  function count() {
    if (!out) return;
    var on = boxes.filter(function (b) { return b.checked; }).length;
    out.textContent = on + ' of ' + boxes.length + ' event types on';
  }
  boxes.forEach(function (b) { b.addEventListener('change', count); });
  Array.prototype.slice.call(doc.querySelectorAll('[data-log-bulk]')).forEach(function (btn) {
    btn.addEventListener('click', function () {
      var mode = btn.getAttribute('data-log-bulk');
      boxes.forEach(function (b) {
        var want = mode === 'all' ? true : mode === 'none' ? false : b.name !== 'cat_voiceEvents';
        if (b.checked !== want) {
          b.checked = want;
          b.dispatchEvent(new Event('change', { bubbles: true }));
        }
      });
      count();
    });
  });
  count();
})();
`;
