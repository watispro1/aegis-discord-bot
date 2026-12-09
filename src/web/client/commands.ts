/** Copy buttons and the command reference (search, category and access filters, keyboard, deep links). */
export const jsCommands = String.raw`  /* ── Copy buttons ([data-copy] text, [data-copy-link] page links) ─── */
  function copyText(btn, text, label) {
    var hasChildren = btn.children && btn.children.length > 0;
    var original = hasChildren ? '' : btn.textContent;
    var originalAria = btn.getAttribute('aria-label');

    var done = function () {
      if (!hasChildren) btn.textContent = 'Copied';
      btn.setAttribute('aria-label', 'Copied');
      btn.classList.add('copied');
      showToast(label || ('Copied ' + text));
      setTimeout(function () {
        if (!hasChildren) btn.textContent = original;
        if (originalAria !== null) btn.setAttribute('aria-label', originalAria);
        else btn.removeAttribute('aria-label');
        btn.classList.remove('copied');
      }, 1400);
    };

    var fallback = function () {
      var ta = null;
      try {
        ta = document.createElement('textarea');
        ta.value = text;
        ta.setAttribute('readonly', '');
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        var ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok === false) throw new Error('copy refused');
        done();
      } catch (err) {
        if (ta && ta.parentNode) ta.parentNode.removeChild(ta);
        showToast('Could not copy. Select the text and press Ctrl+C (⌘C on a Mac).');
      }
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else {
      fallback();
    }
  }

  document.addEventListener('click', function (e) {
    var btn = e.target.closest && e.target.closest('[data-copy], [data-copy-link]');
    if (!btn) return;
    e.preventDefault();
    var hash = btn.getAttribute('data-copy-link');
    if (hash !== null) {
      var url = window.location.origin + window.location.pathname + hash;
      copyText(btn, url, 'Link copied');
      return;
    }
    copyText(btn, btn.getAttribute('data-copy') || '', btn.getAttribute('data-copy-label') || undefined);
  });

  function debounce(fn, ms) {
    var t;
    return function () {
      clearTimeout(t);
      t = setTimeout(fn, ms);
    };
  }

  /* Command reference: instant search and filters, deep links, keyboard */
  var search = document.getElementById('cmd-search');
  var entries = Array.prototype.slice.call(document.querySelectorAll('.cref-cmd'));
  var sections = Array.prototype.slice.call(document.querySelectorAll('.cref-group'));
  var countEl = document.getElementById('cmd-count');

  if (search && entries.length) {
    var catSel = document.getElementById('cmdf-cat');
    var accessSel = document.getElementById('cmdf-access');
    var form = document.getElementById('cmd-form');
    var emptyEl = document.getElementById('cmd-empty');
    var suggestEl = document.getElementById('cmd-didyoumean');
    var suggestDefault = suggestEl ? suggestEl.textContent : '';
    var expandBtn = document.getElementById('cmd-expand');
    /* ?subs=1 and ?auto=1 only arrive from a shared link; the form keeps them as hidden inputs. */
    var flagOn = function (name) { var el = form && form.querySelector('input[type="hidden"][name="' + name + '"]'); return !!el; };
    var premiumBox = document.getElementById('cmdf-premium');
    var flags = { subs: flagOn('subs'), auto: flagOn('auto'), premium: false };
    /* The searchable text is the entry itself: name, description, subcommands, options, choices and permissions. */
    var texts = entries.map(function (el) { return (el.textContent || '').replace(/\s+/g, ' ').toLowerCase(); });
    var names = entries.map(function (el) { return el.getAttribute('data-name') || ''; });

    var matches = function (i, q, cat, access) {
      var el = entries[i];
      if (cat !== 'all' && el.getAttribute('data-cat') !== cat) return false;
      if (access !== 'all' && el.getAttribute('data-access') !== access) return false;
      if (flags.subs && !el.hasAttribute('data-subs')) return false;
      if (flags.auto && !el.hasAttribute('data-auto')) return false;
      if (premiumBox && premiumBox.checked && !el.hasAttribute('data-premium')) return false;
      return !q || texts[i].indexOf(q) !== -1;
    };

    var syncUrl = function (q, cat, access) {
      if (!window.history || !window.history.replaceState) return;
      var url = new URL(window.location.href);
      var set = function (k, v, off) { if (v && v !== off) url.searchParams.set(k, v); else url.searchParams.delete(k); };
      set('q', q, '');
      set('cat', cat, 'all');
      set('access', access, 'all');
      set('premium', premiumBox && premiumBox.checked ? '1' : '', '');
      window.history.replaceState(null, '', url.pathname + url.search + url.hash);
    };

    var apply = function (fromUser) {
      var raw = search.value.trim();
      var q = raw.toLowerCase().replace(/^\//, '');
      var cat = catSel ? catSel.value : 'all';
      var access = accessSel ? accessSel.value : 'all';
      var shown = 0;
      entries.forEach(function (el, i) {
        var on = matches(i, q, cat, access);
        el.hidden = !on;
        if (on) shown++;
      });
      sections.forEach(function (sec) {
        sec.hidden = !sec.querySelector('.cref-cmd:not([hidden])');
      });
      if (countEl) countEl.textContent = shown === 1 ? '1 command' : shown + ' commands';
      if (emptyEl) emptyEl.hidden = shown !== 0;
      if (suggestEl) {
        var hint = suggestDefault;
        if (!shown && q && q.indexOf(' ') === -1 && typeof editDistance === 'function') {
          var best = null;
          names.forEach(function (n) { var d = editDistance(q, n); if (d <= 2 && (!best || d < best.d)) best = { n: n, d: d }; });
          if (best) hint = 'Did you mean /' + best.n + '?';
        }
        suggestEl.textContent = hint;
      }
      if (fromUser) syncUrl(raw, cat, access);
    };

    search.addEventListener('input', debounce(function () { apply(true); }, 60));
    if (catSel) catSel.addEventListener('change', function () { apply(true); });
    if (accessSel) accessSel.addEventListener('change', function () { apply(true); });
    if (premiumBox) premiumBox.addEventListener('change', function () { apply(true); });
    if (form) form.addEventListener('submit', function (e) {
      e.preventDefault();
      apply(true);
      var first = entries.filter(function (el) { return !el.hidden; })[0];
      if (first) { first.open = true; first.querySelector('summary').focus(); }
    });
    var visibleSummaries = function () {
      return entries.filter(function (el) { return !el.hidden; }).map(function (el) { return el.querySelector('summary'); });
    };
    search.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && search.value) { e.preventDefault(); search.value = ''; apply(true); }
      if (e.key === 'ArrowDown') { var s = visibleSummaries()[0]; if (s) { e.preventDefault(); s.focus(); } }
    });
    /* Up and down arrows move between the commands that are showing; up from the first returns to the search box. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      var t = document.activeElement;
      if (!t || t.tagName !== 'SUMMARY' || !t.parentNode.classList.contains('cref-cmd')) return;
      var list = visibleSummaries();
      var i = list.indexOf(t);
      e.preventDefault();
      if (e.key === 'ArrowDown' && list[i + 1]) list[i + 1].focus();
      if (e.key === 'ArrowUp') { if (i > 0) list[i - 1].focus(); else search.focus(); }
    });
    var clear = document.querySelector('[data-cmd-clear]');
    if (clear) clear.addEventListener('click', function (e) {
      e.preventDefault();
      search.value = '';
      if (catSel) catSel.value = 'all';
      if (accessSel) accessSel.value = 'all';
      flags.subs = flags.auto = false;
      if (premiumBox) premiumBox.checked = false;
      apply(true);
      search.focus();
    });

    if (expandBtn) expandBtn.addEventListener('click', function () {
      var open = expandBtn.getAttribute('aria-pressed') !== 'true';
      entries.forEach(function (el) { if (!el.hidden) el.open = open; });
      expandBtn.setAttribute('aria-pressed', open ? 'true' : 'false');
      expandBtn.textContent = open ? 'Collapse all' : 'Expand all';
    });

    /* #cmd-ban or #cmd-automod-words-add opens the entry, clears a filter hiding it, and scrolls to it. */
    var openHash = function () {
      var id = decodeURIComponent((window.location.hash || '').slice(1));
      if (id.indexOf('cmd-') !== 0) return;
      var target = document.getElementById(id);
      if (!target) return;
      var entry = target.closest ? target.closest('.cref-cmd') : null;
      if (!entry) return;
      if (entry.hidden) {
        search.value = '';
        if (catSel) catSel.value = 'all';
        if (accessSel) accessSel.value = 'all';
        flags.subs = flags.auto = false;
        if (premiumBox) premiumBox.checked = false;
        apply(false);
      }
      entry.open = true;
      target.classList.add('flash');
      setTimeout(function () { target.classList.remove('flash'); }, 1600);
      target.scrollIntoView({ block: 'start' });
    };
    apply(false);
    openHash();
    window.addEventListener('hashchange', openHash);

    /* "/" jumps to the search box unless you are already typing. */
    document.addEventListener('keydown', function (e) {
      if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey) return;
      var t = document.activeElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      e.preventDefault();
      search.focus();
      search.select();
    });
  }

`;
