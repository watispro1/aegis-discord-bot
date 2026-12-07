/**
 * Dashboard polish script (appended to /assets/dashboard.js): the session
 * expiry warning, the offline bar, "Working…" on the button that was pressed,
 * the names of changed fields in the unsaved bar, a warning before the module
 * switch throws away unsaved edits, small toasts for Ctrl/⌘+S and Discard,
 * "Open in Discord" next to channel pickers, Esc to clear a table search,
 * recent pages in the Jump-to palette, screen-reader notes for character
 * limits, confirm messages that name the chosen action, placeholder insert
 * buttons, fields that only apply to one choice, and focus going back where
 * it was after a dialog closes. Plain ES5, data attributes only, nothing
 * inline (CSP). Every page still works without it.
 */
export const dashboardPolishScript = String.raw`
(function () {
  'use strict';
  var doc = document;
  function all(sel, root) { return Array.prototype.slice.call((root || doc).querySelectorAll(sel)); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  /* A small toast in the shared region (same look as the notice toasts). */
  var region = doc.querySelector('[data-toasts]');
  function toast(text, bad) {
    if (!region) return;
    var t = doc.createElement('div');
    t.className = 'toast' + (bad ? ' bad' : '');
    t.setAttribute('role', bad ? 'alert' : 'status');
    var p = doc.createElement('p'); p.textContent = text; t.appendChild(p);
    var x = doc.createElement('button'); x.type = 'button'; x.setAttribute('aria-label', 'Dismiss'); x.textContent = '×';
    x.addEventListener('click', function () { if (t.parentNode) t.parentNode.removeChild(t); });
    t.appendChild(x);
    region.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, bad ? 8000 : 3500);
  }

  /* One polite live region for short spoken notes (character limits). */
  var speaker = null;
  function say(text) {
    if (!speaker) {
      speaker = doc.createElement('p');
      speaker.className = 'visually-hidden';
      speaker.setAttribute('aria-live', 'polite');
      doc.body.appendChild(speaker);
    }
    speaker.textContent = '';
    setTimeout(function () { speaker.textContent = text; }, 30);
  }

  function here() { return window.location.pathname + window.location.search; }
  function loginUrl() {
    var path = here();
    return /^\/dashboard\/[^\/]/.test(path) ? '/dashboard/login?next=' + encodeURIComponent(path) : '/dashboard/login';
  }

  /* Session expiry: warn ten minutes before the login ends, and say plainly once it has. */
  var holder = doc.querySelector('[data-session-ends]');
  var sbar = doc.querySelector('[data-session-bar]');
  if (holder && sbar) {
    var ends = parseInt(holder.getAttribute('data-session-ends'), 10);
    var stext = sbar.querySelector('[data-session-text]');
    var slogin = sbar.querySelector('[data-session-login]');
    if (slogin) slogin.setAttribute('href', loginUrl());
    var checkSession = function () {
      if (!ends || !stext) return;
      var left = ends - Date.now();
      if (left > 600000) { sbar.hidden = true; return; }
      sbar.hidden = false;
      if (left > 0) {
        var mins = Math.max(1, Math.round(left / 60000));
        stext.textContent = 'Your dashboard session ends in about ' + mins + ' minute' + (mins === 1 ? '' : 's') + '. Save what you are working on, then log in again to keep going.';
        sbar.removeAttribute('data-ended');
      } else {
        stext.textContent = 'Your dashboard session has ended, so saving here will be refused. Copy anything you typed, then log in again: you will come back to this page.';
        sbar.setAttribute('data-ended', '');
      }
    };
    checkSession();
    setInterval(checkSession, 30000);
    doc.addEventListener('visibilitychange', function () { if (!doc.hidden) checkSession(); });
  }

  /* Offline: say so, and keep a form from being sent into the void. */
  var obar = doc.querySelector('[data-offline-bar]');
  function syncOnline() { if (obar) obar.hidden = navigator.onLine !== false; }
  window.addEventListener('online', function () { syncOnline(); toast('Back online. You can save again.'); });
  window.addEventListener('offline', syncOnline);
  syncOnline();
  doc.addEventListener('submit', function (e) {
    if (navigator.onLine !== false) return;
    var f = e.target;
    if (!f || f.tagName !== 'FORM' || f.getAttribute('method') === 'dialog') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    toast('You are offline, so nothing was sent. Try again when your connection is back.', true);
  }, true);

  /* Confirm text that names the chosen action: data-confirm-template with {action} from a select. */
  doc.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.getAttribute) return;
    var tpl = f.getAttribute('data-confirm-template');
    var selId = f.getAttribute('data-confirm-select');
    if (tpl && selId) {
      var sel = doc.getElementById(selId);
      var opt = sel && sel.options ? sel.options[sel.selectedIndex] : null;
      if (opt) f.setAttribute('data-confirm', tpl.replace('{action}', opt.textContent.replace(/\s*\(not available\)$/, '')));
    }
  }, true);

  /* The module switch saves only the switch: ask first when the form below has unsaved edits. */
  var ubar = doc.querySelector('[data-unsaved-bar]');
  function dirtyForm() {
    if (!ubar || ubar.hidden) return null;
    var forms = all('form[data-track-changes]');
    for (var i = 0; i < forms.length; i++) if (forms[i].__aegisDirty) return forms[i];
    return forms[0] || null;
  }
  doc.addEventListener('submit', function (e) {
    var f = e.target;
    if (!f || !f.hasAttribute || !f.hasAttribute('data-module-toggle')) return;
    var dirty = dirtyForm();
    if (f.getAttribute('data-confirmed') === 'true') {
      /* Confirmed: drop the edits first, so the browser doesn't ask a second time on the way out. */
      if (dirty) { dirty.reset(); dirty.dispatchEvent(new Event('change', { bubbles: true })); }
      return;
    }
    if (dirty) f.setAttribute('data-confirm', 'The switch saves only itself. Your unsaved changes on this page will be lost. Switch anyway?');
    else f.removeAttribute('data-confirm');
  }, true);

  /* Unsaved bar: name the fields that changed. */
  var fieldsOut = doc.querySelector('[data-unsaved-fields]');
  function fieldName(el) {
    var lab = el.id ? doc.querySelector('label[for="' + el.id + '"]') : null;
    var text = '';
    if (lab) {
      var span = lab.querySelector('span');
      text = (span && lab.className.indexOf('check') !== -1 ? (span.firstChild ? span.firstChild.textContent : span.textContent) : lab.textContent) || '';
    }
    if (!text) { var fs = el.closest ? el.closest('fieldset') : null; var lg = fs ? fs.querySelector('legend') : null; text = lg ? lg.textContent : el.name; }
    return text.replace(/\*/g, '').replace(/\(\d+ picked\)/, '').replace(/\s+/g, ' ').trim();
  }
  function fieldVal(el) { return (el.type === 'checkbox' || el.type === 'radio') ? String(el.checked) : el.value; }
  all('form[data-track-changes]').forEach(function (form) {
    var els = all('input, select, textarea', form).filter(function (el) { return el.name && el.name !== '_csrf' && el.type !== 'submit' && el.type !== 'hidden'; });
    els.forEach(function (el) { el.__aegisPolishStart = fieldVal(el); });
    var update = function () {
      var names = [];
      els.forEach(function (el) {
        if (fieldVal(el) === el.__aegisPolishStart) return;
        var n = fieldName(el);
        if (n && names.indexOf(n) === -1) names.push(n);
      });
      form.__aegisDirty = names.length > 0;
      if (!fieldsOut) return;
      fieldsOut.textContent = names.length ? ': ' + names.slice(0, 3).join(', ') + (names.length > 3 ? ' and ' + (names.length - 3) + ' more' : '') : '';
      fieldsOut.title = names.join(', ');
    };
    form.addEventListener('input', update);
    form.addEventListener('change', update);
    form.addEventListener('reset', function () { setTimeout(update, 0); });
    form.addEventListener('submit', function () { if (fieldsOut) fieldsOut.textContent = ''; });
  });
  if (ubar) {
    var discard = ubar.querySelector('[data-unsaved-reset]');
    if (discard) discard.addEventListener('click', function () { setTimeout(function () { toast('Changes discarded. The form shows what is saved.'); }, 0); });
  }

  /* Ctrl/⌘+S with nothing changed: say so instead of doing nothing. */
  doc.addEventListener('keydown', function (e) {
    if (!(e.ctrlKey || e.metaKey) || (e.key !== 's' && e.key !== 'S')) return;
    if (!doc.querySelector('form[data-track-changes]')) return;
    if (ubar && !ubar.hidden) return;
    e.preventDefault();
    toast('Nothing to save: no field has changed.');
  });

  /* "Working…" on the button that was pressed, until the next page loads. */
  doc.addEventListener('submit', function (e) {
    var f = e.target, b = e.submitter;
    if (!f || !b || f.getAttribute('method') !== 'post') return;
    setTimeout(function () {
      if (e.defaultPrevented || f.getAttribute('data-busy') !== 'true') return;
      if (b.hasAttribute('data-save-button') || b.hasAttribute('data-busy-label') || b.children.length) return;
      b.setAttribute('data-busy-label', b.textContent);
      b.textContent = 'Working…';
    }, 0);
  });
  window.addEventListener('pageshow', function () {
    all('[data-busy-label]').forEach(function (b) { b.textContent = b.getAttribute('data-busy-label'); b.removeAttribute('data-busy-label'); });
  });

  /* Channel pickers: "Open in Discord" for the channel picked. */
  var app = doc.querySelector('[data-app][data-guild]');
  var guildId = app ? app.getAttribute('data-guild') : '';
  if (/^\d{17,20}$/.test(guildId || '')) {
    all('form select').forEach(function (sel) {
      var opts = all('option', sel).filter(function (o) { return /^\d{17,20}$/.test(o.value); });
      if (!opts.length || !opts.every(function (o) { return o.textContent.charAt(0) === '#'; })) return;
      var a = doc.createElement('a');
      a.className = 'text-link channel-open';
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.textContent = 'Open in Discord';
      sel.parentNode.insertBefore(a, sel.nextSibling);
      var sync = function () {
        var v = sel.value;
        if (/^\d{17,20}$/.test(v)) { a.href = 'https://discord.com/channels/' + guildId + '/' + v; a.hidden = false; a.setAttribute('aria-label', 'Open the picked channel in Discord'); }
        else { a.removeAttribute('href'); a.hidden = true; }
      };
      sel.addEventListener('change', sync);
      sel.form.addEventListener('reset', function () { setTimeout(sync, 0); });
      sync();
    });
  }

  /* Esc in a table search clears it and shows every row again. */
  all('[data-filter-target]').forEach(function (input) {
    input.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape' || !input.value) return;
      e.stopPropagation();
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
  });

  /* Recent pages for the Jump-to palette: this server's pages, newest first, at most 6. */
  var RECENT_KEY = 'aegis.dash.recent';
  var h1 = doc.querySelector('main h1');
  var server = doc.querySelector('.side-brand-name');
  if (app && h1 && /^\/dashboard\/\d{17,20}(\/|$)/.test(window.location.pathname)) {
    var list = [];
    try { list = JSON.parse(store(RECENT_KEY) || '[]'); } catch (err) { list = []; }
    if (!Array.isArray(list)) list = [];
    var entry = { href: window.location.pathname, label: h1.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) + (server ? ' · ' + server.textContent.trim().slice(0, 60) : '') };
    list = [entry].concat(list.filter(function (x) { return x && x.href !== entry.href && typeof x.href === 'string' && /^\/dashboard\//.test(x.href); })).slice(0, 6);
    store(RECENT_KEY, JSON.stringify(list));
  }

  /* Character limits: say "20 characters left" / "over the limit" once, as it happens. */
  all('[data-count-max]').forEach(function (el) {
    var max = parseInt(el.getAttribute('data-count-max'), 10);
    if (!max) return;
    var state = '';
    el.addEventListener('input', function () {
      var n = el.value.length;
      var now = n > max ? 'over' : n >= max * 0.9 ? 'near' : '';
      if (now === state) return;
      state = now;
      if (now === 'over') say('Over the ' + max + ' character limit by ' + (n - max) + '.');
      else if (now === 'near') say((max - n) + ' characters left.');
    });
  });

  /* Placeholder buttons: insert {user} and friends at the cursor. */
  all('[data-insert-for]').forEach(function (row) {
    var target = doc.getElementById(row.getAttribute('data-insert-for'));
    if (!target) return;
    row.hidden = false;
    all('[data-insert]', row).forEach(function (b) {
      b.addEventListener('click', function () {
        var token = b.getAttribute('data-insert') || '';
        var start = typeof target.selectionStart === 'number' ? target.selectionStart : target.value.length;
        var end = typeof target.selectionEnd === 'number' ? target.selectionEnd : start;
        target.value = target.value.slice(0, start) + token + target.value.slice(end);
        target.focus();
        if (target.setSelectionRange) target.setSelectionRange(start + token.length, start + token.length);
        target.dispatchEvent(new Event('input', { bubbles: true }));
      });
    });
  });

  /* Fields that only apply to one choice: data-only-when="selectId=value". */
  all('[data-only-when]').forEach(function (el) {
    var parts = (el.getAttribute('data-only-when') || '').split('=');
    var src = doc.getElementById(parts[0]);
    if (!src || parts.length !== 2) return;
    var sync = function () {
      var on = src.value === parts[1];
      el.disabled = !on;
      el.setAttribute('aria-disabled', on ? 'false' : 'true');
    };
    src.addEventListener('change', sync);
    if (src.form) src.form.addEventListener('reset', function () { setTimeout(sync, 0); });
    sync();
  });

  /* Focus goes back to where it was when a dialog (palette, shortcuts) closes. */
  var lastOutside = null;
  doc.addEventListener('focusin', function (e) {
    if (e.target && e.target.closest && !e.target.closest('dialog')) lastOutside = e.target;
  });
  all('dialog').forEach(function (d) {
    d.addEventListener('close', function () {
      setTimeout(function () {
        var a = doc.activeElement;
        if ((!a || a === doc.body || d.contains(a)) && lastOutside && lastOutside.focus && doc.contains(lastOutside)) lastOutside.focus();
      }, 0);
    });
  });
})();
`;
