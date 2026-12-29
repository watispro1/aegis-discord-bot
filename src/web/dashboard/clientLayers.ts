/** Consolidated dashboard client-script layers (merged from clientQol, clientRedesign, clientRefresh, clientRevamp, clientPolish). */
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

export const dashboardRedesignScript = String.raw`
(function () {
  'use strict';
  var doc = document;
  var root = doc.documentElement;
  if (root.classList) root.classList.add('js');
  function all(sel, ctx) { return Array.prototype.slice.call((ctx || doc).querySelectorAll(sel)); }
  function typing(t) { return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable); }
  function store(k, v) { try { if (v === undefined) return localStorage.getItem(k); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch (e) { return null; } return null; }

  /* Sidebar collapse, remembered across pages */
  var app = doc.querySelector('[data-app]');
  var collapseBtn = doc.querySelector('[data-side-collapse]');
  var COLLAPSE_KEY = 'aegis.dash.sideCollapsed';
  function setCollapsed(on, save) {
    if (!app) return;
    if (on) app.setAttribute('data-collapsed', ''); else app.removeAttribute('data-collapsed');
    if (collapseBtn) {
      collapseBtn.setAttribute('aria-pressed', on ? 'true' : 'false');
      collapseBtn.setAttribute('title', (on ? 'Expand' : 'Collapse') + ' sidebar ([)');
      var label = collapseBtn.querySelector('.visually-hidden');
      if (label) label.textContent = (on ? 'Expand' : 'Collapse') + ' sidebar';
    }
    if (save) store(COLLAPSE_KEY, on ? '1' : null);
  }
  if (app) setCollapsed(store(COLLAPSE_KEY) === '1', false);
  if (collapseBtn) collapseBtn.addEventListener('click', function () { setCollapsed(!app.hasAttribute('data-collapsed'), true); });

  /* g then key, and [ */
  var GO = { o: 'overview', s: 'settings', c: 'cases', a: 'activity', m: 'members', p: 'appeals', l: 'logging', u: 'automod', i: 'incident' };
  var pendingG = 0;
  doc.addEventListener('keydown', function (e) {
    if (typing(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
    if (doc.querySelector('dialog[open]')) return;
    var k = (e.key || '').toLowerCase();
    if (k === '[' && collapseBtn && app) { e.preventDefault(); setCollapsed(!app.hasAttribute('data-collapsed'), true); return; }
    if (pendingG && Date.now() - pendingG < 1500 && (GO[k] || k === 'h')) {
      pendingG = 0;
      var link = k === 'h' ? doc.querySelector('.side-logo, .switcher-all a') : doc.querySelector('[data-nav-key="' + GO[k] + '"]');
      if (link) { e.preventDefault(); link.click(); }
      return;
    }
    /* n / p: next or previous page of the list on this page (the pager's own links). */
    if (!(pendingG && Date.now() - pendingG < 1500) && (k === 'n' || k === 'p') && !e.shiftKey) {
      var pg = doc.querySelector('.pager a[data-pager="' + (k === 'n' ? 'next' : 'prev') + '"]');
      if (pg) { e.preventDefault(); pg.click(); return; }
    }
    pendingG = k === 'g' ? Date.now() : 0;
  });

  /* Filterable lists: <input data-list-filter="id"> over <ul id="id"> items with data-filter-text */
  function listFilter(input, list, countEl, emptyEl) {
    var run = function () {
      var q = input.value.trim().toLowerCase();
      var items = all(':scope > li', list).filter(function (li) { return li.hasAttribute('data-filter-text') || !li.className; });
      var shown = 0;
      items.forEach(function (li) {
        var text = (li.getAttribute('data-filter-text') || li.textContent).toLowerCase();
        var hit = !q || text.indexOf(q) !== -1;
        if (hit) { li.removeAttribute('hidden'); shown++; } else li.setAttribute('hidden', '');
      });
      if (countEl) countEl.textContent = q ? shown + ' of ' + items.length + ' shown' : '';
      if (emptyEl) { if (q && !shown) emptyEl.removeAttribute('hidden'); else emptyEl.setAttribute('hidden', ''); }
    };
    input.addEventListener('input', run);
    input.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && input.value) { e.stopPropagation(); input.value = ''; run(); }
      else if (e.key === 'Enter') {
        var first = list.querySelector('li:not([hidden]) a');
        if (first) { e.preventDefault(); first.click(); }
      }
    });
  }
  all('[data-list-filter]').forEach(function (input) {
    var id = input.getAttribute('data-list-filter');
    var list = doc.getElementById(id);
    if (!list) return;
    listFilter(input, list, doc.querySelector('[data-list-filter-count="' + id + '"]'), doc.querySelector('[data-list-filter-empty="' + id + '"]'));
  });
  all('[data-switcher-filter]').forEach(function (input) {
    var list = input.closest('[data-switcher-list]');
    if (list) listFilter(input, list, null, null);
  });

  /* Changed-field count in the unsaved bar */
  var countEl = doc.querySelector('[data-unsaved-count]');
  if (countEl) {
    var fieldVal = function (el) { return (el.type === 'checkbox' || el.type === 'radio') ? String(el.checked) : el.value; };
    var fields = function (form) { return all('input, select, textarea', form).filter(function (el) { return el.name && el.name !== '_csrf' && el.type !== 'submit' && el.type !== 'hidden'; }); };
    all('form[data-track-changes]').forEach(function (form) {
      fields(form).forEach(function (el) { el.__aegisStart = fieldVal(el); });
      var update = function () {
        var n = fields(form).filter(function (el) { return el.__aegisStart !== undefined && fieldVal(el) !== el.__aegisStart; }).length;
        countEl.textContent = n ? '(' + n + ' field' + (n === 1 ? '' : 's') + ')' : '';
      };
      form.addEventListener('input', update);
      form.addEventListener('change', update);
      form.addEventListener('reset', function () { setTimeout(update, 0); });
      form.addEventListener('submit', function () { countEl.textContent = ''; });
    });
  }

  /* Progress bar on navigation */
  var bar = doc.querySelector('[data-nav-progress]');
  if (bar) {
    var start = function () { bar.classList.remove('is-done'); void bar.offsetWidth; bar.classList.add('is-active'); };
    var done = function () { bar.classList.remove('is-active'); bar.classList.add('is-done'); };
    doc.addEventListener('click', function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.target || a.hasAttribute('download') || a.getAttribute('rel') === 'external') return;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#' || /^(mailto|tel|javascript):/i.test(href)) return;
      if (a.host && a.host !== location.host) return;
      if (a.pathname === location.pathname && a.search === location.search && a.hash) return;
      start();
    });
    doc.addEventListener('submit', function (e) {
      if (e.defaultPrevented) return;
      var f = e.target;
      if (f && f.target && f.target !== '_self') return;
      setTimeout(function () { if (!e.defaultPrevented) start(); }, 0);
    });
    window.addEventListener('pageshow', done);
  }
})();
`;

export const dashboardRefreshScript = String.raw`
(function () {
  'use strict';
  var doc = document;

  /* Case filters: open on wide screens and whenever a filter is on, folded on phones otherwise. */
  var narrow = window.matchMedia && window.matchMedia('(max-width: 720px)').matches;
  var panels = doc.querySelectorAll('[data-filter-panel]');
  for (var i = 0; i < panels.length; i++) {
    if (narrow && panels[i].getAttribute('data-active-count') === '0') panels[i].removeAttribute('open');
  }

  /* Unsaved changes: mirror the bar's state in the document title. */
  var bar = doc.querySelector('[data-unsaved-bar]');
  if (bar && window.MutationObserver) {
    var base = doc.title;
    var sync = function () {
      var dirty = !bar.hasAttribute('hidden');
      doc.title = dirty ? '\u2022 ' + base : base;
      if (doc.body) doc.body.setAttribute('data-unsaved', dirty ? 'true' : 'false');
    };
    new MutationObserver(sync).observe(bar, { attributes: true, attributeFilter: ['hidden'] });
    sync();
  }
})();
`;

export const dashboardRevampScript = String.raw`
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
