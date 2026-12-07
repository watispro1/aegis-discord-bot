/**
 * Dashboard QoL script (appended to /assets/dashboard.js): copy-ID buttons,
 * relative times kept current (<time data-rel>, rendered by views/layout relTime), the "?" shortcuts dialog, "/" to focus a table filter, and Ctrl/⌘+S to save
 * the changed form. Plain ES5, data attributes only, nothing inline (CSP).
 */
export const dashboardQolScript = String.raw`
(function () {
  'use strict';
  var doc = document;
  function typing(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }

  /* Screen readers hear "Copied" (or the failure) from one polite live region. */
  var said = null;
  function say(text) {
    if (!said) {
      said = doc.createElement('p');
      said.className = 'visually-hidden';
      said.setAttribute('aria-live', 'polite');
      said.setAttribute('data-copy-status', '');
      doc.body.appendChild(said);
    }
    said.textContent = '';
    setTimeout(function () { said.textContent = text; }, 30);
  }

  doc.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('button[data-copy], button[data-copy-href]') : null;
    if (!btn) return;
    /* data-copy-href copies this site's full address for a path (a link to share with other staff). */
    var href = btn.getAttribute('data-copy-href');
    var text = href !== null ? window.location.origin + href : (btn.getAttribute('data-copy') || '');
    var label = btn.querySelector('span');
    var show = function (mark, aria, ms) {
      /* Swap the button's content for the mark and put the same nodes back after,
         so an icon-only button keeps its icon (setting textContent used to drop it). */
      var target = label || btn;
      if (target.__aegisCopyKids) return;
      var kids = Array.prototype.slice.call(target.childNodes);
      target.__aegisCopyKids = kids;
      var oldAria = btn.getAttribute('aria-label');
      kids.forEach(function (k) { target.removeChild(k); });
      target.appendChild(doc.createTextNode(mark));
      btn.setAttribute('aria-label', aria);
      setTimeout(function () {
        while (target.firstChild) target.removeChild(target.firstChild);
        kids.forEach(function (k) { target.appendChild(k); });
        target.__aegisCopyKids = null;
        if (oldAria !== null) btn.setAttribute('aria-label', oldAria);
        else btn.removeAttribute('aria-label');
      }, ms);
    };
    var done = function () {
      show(label ? 'Copied' : '✓', 'Copied', 1200);
      say(href !== null ? 'Link copied.' : 'Copied ' + text + '.');
    };
    var failed = function () {
      show(label ? 'Copy failed' : '!', 'Copy failed', 2500);
      btn.setAttribute('title', 'Copying was blocked by the browser. Select the text and copy it with Ctrl+C.');
      say('Copying failed. Select the text and copy it with Control C.');
    };
    var fallback = function () {
      try {
        var ta = doc.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        doc.body.appendChild(ta);
        ta.select();
        var ok = doc.execCommand('copy');
        doc.body.removeChild(ta);
        if (ok) done(); else failed();
      } catch (err) { failed(); }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  });

  /* Field validation shown as you leave each field (blur / focusout) */
  function validateField(field) {
    if (!field || !field.willValidate || typeof field.checkValidity !== 'function') return;
    var form = field.form;
    if (!form || form.getAttribute('method') !== 'post') return;
    var wrap = field.closest ? (field.closest('.field') || field.parentNode) : field.parentNode;
    if (!wrap) return;
    var errEl = wrap.querySelector('[data-live-error="' + (field.name || field.id || 'field') + '"]');
    if (field.checkValidity()) {
      field.removeAttribute('aria-invalid');
      if (errEl && errEl.parentNode) errEl.parentNode.removeChild(errEl);
      return;
    }
    field.setAttribute('aria-invalid', 'true');
    if (!errEl) {
      errEl = doc.createElement('p');
      errEl.className = 'field-error';
      errEl.setAttribute('role', 'alert');
      errEl.setAttribute('data-live-error', field.name || field.id || 'field');
      wrap.appendChild(errEl);
    }
    errEl.textContent = field.validationMessage || 'Please check this field.';
  }
  doc.addEventListener('focusout', function (e) { validateField(e.target); });
  doc.addEventListener('input', function (e) {
    if (e.target && e.target.getAttribute && e.target.getAttribute('aria-invalid') === 'true') {
      validateField(e.target);
    }
  });

  /* Relative times: same wording as relTime() on the server, refreshed each minute. */
  var REL_UNITS = [[31536000000, 'year'], [2592000000, 'month'], [604800000, 'week'], [86400000, 'day'], [3600000, 'hour'], [60000, 'minute']];
  function relText(ms, now) {
    var diff = now - ms, abs = Math.abs(diff);
    for (var i = 0; i < REL_UNITS.length; i++) {
      if (abs >= REL_UNITS[i][0]) {
        var n = Math.floor(abs / REL_UNITS[i][0]), unit = REL_UNITS[i][1] + (n === 1 ? '' : 's');
        return diff >= 0 ? n + ' ' + unit + ' ago' : 'in ' + n + ' ' + unit;
      }
    }
    return 'just now';
  }
  function refreshRel() {
    var now = Date.now(), els = doc.querySelectorAll('time[data-rel][datetime]');
    for (var i = 0; i < els.length; i++) {
      var ms = Date.parse(els[i].getAttribute('datetime') || '');
      if (!isNaN(ms)) els[i].textContent = relText(ms, now);
    }
  }
  refreshRel();
  setInterval(refreshRel, 60000);

  var dlg = doc.querySelector('[data-shortcuts]');
  function openShortcuts() { if (dlg && dlg.showModal && !dlg.open) dlg.showModal(); }
  var opener = doc.querySelector('[data-shortcuts-open]');
  if (opener) opener.addEventListener('click', openShortcuts);

  doc.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && (e.key === 's' || e.key === 'S')) {
      var bar = doc.querySelector('[data-unsaved-bar]:not([hidden]) [data-unsaved-save]');
      if (bar) { e.preventDefault(); bar.click(); }
      return;
    }
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === '?') { e.preventDefault(); openShortcuts(); }
    else if (e.key === '/') {
      /* The page's table filter first; else the top search box (or the page's own search form). */
      var f = doc.querySelector('.table-search:not([hidden])') || doc.querySelector('#dash-q, #top-q');
      if (f) { e.preventDefault(); f.focus(); if (f.select) f.select(); }
    }
  });
})();
`;
