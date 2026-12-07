/** Troubleshooting filter, FAQ accordion, TOC highlighting, uptime ticker and live stats; closes the IIFE. */
export const jsWidgets = String.raw`  /* ── Troubleshooting filter ──────────────────────────────────────── */
  var helpSearch = document.getElementById('help-search');
  if (helpSearch) {
    var issues = Array.prototype.slice.call(document.querySelectorAll('.issue'));
    var issueGroups = Array.prototype.slice.call(document.querySelectorAll('.issue-group'));
    var helpEmpty = document.getElementById('help-empty');
    var helpCount = document.getElementById('help-count');
    /* Filters by every word, in any order ("role automod" finds a fix that mentions both); ?q= keeps it shareable. */
    var filterHelp = function (fromUser) {
      var q = helpSearch.value.trim().toLowerCase();
      var words = q ? q.split(/\s+/) : [];
      var shown = 0;
      issues.forEach(function (issue) {
        var text = issue.textContent.toLowerCase();
        var match = words.every(function (w) { return text.indexOf(w) !== -1; });
        issue.hidden = !match;
        if (match) shown++;
      });
      issueGroups.forEach(function (group) {
        group.hidden = !group.querySelector('.issue:not([hidden])');
      });
      if (helpEmpty) helpEmpty.hidden = shown !== 0;
      if (helpCount) helpCount.textContent = q ? (shown === 1 ? '1 fix matches' : shown + ' fixes match') : issues.length + ' fixes';
      if (fromUser && window.history && window.history.replaceState) {
        try {
          var url = new URL(window.location.href);
          if (q) url.searchParams.set('q', helpSearch.value.trim()); else url.searchParams.delete('q');
          window.history.replaceState(null, '', url.pathname + url.search + url.hash);
        } catch (e) {}
      }
    };
    helpSearch.addEventListener('input', debounce(function () { filterHelp(true); }, 80));
    helpSearch.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && helpSearch.value) {
        e.preventDefault();
        helpSearch.value = '';
        filterHelp(true);
      }
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest || !e.target.closest('[data-help-clear]')) return;
      e.preventDefault();
      helpSearch.value = '';
      filterHelp(true);
      helpSearch.focus();
    });
    try {
      var helpStart = (new URLSearchParams(window.location.search).get('q') || '').slice(0, 100);
      if (helpStart) helpSearch.value = helpStart;
    } catch (e) {}
    filterHelp(false);
  }

  /* FAQ: one answer open at a time; #faq-… links open (and keep) that answer */
  var faqs = document.querySelectorAll('[data-faq] details');
  for (var f = 0; f < faqs.length; f++) {
    faqs[f].addEventListener('toggle', function (e) {
      if (!e.target.open || printingNow) return;
      for (var j = 0; j < faqs.length; j++) if (faqs[j] !== e.target) faqs[j].open = false;
    });
  }
  var openFaqFromHash = function () {
    var id = (window.location.hash || '').slice(1);
    if (id.indexOf('faq-') !== 0) return;
    var el = document.getElementById(id);
    if (el && el.tagName === 'DETAILS') el.open = true;
  };
  if (faqs.length) {
    openFaqFromHash();
    window.addEventListener('hashchange', openFaqFromHash);
  }

  /* Table of contents: mark the section in view, drive the section pager */
  var tocLinks = Array.prototype.slice.call(document.querySelectorAll('.toc a[href^="#"]'));
  var docPrev = document.querySelector('[data-doc-prev]');
  var docNext = document.querySelector('[data-doc-next]');
  if (tocLinks.length) {
    var targets = [];
    tocLinks.forEach(function (link) {
      var el = document.getElementById(link.getAttribute('href').slice(1));
      var known = targets.some(function (t) { return t.el === el; });
      if (el && !known) targets.push({ el: el, link: link });
    });

    var renderPager = function (index) {
      if (!docPrev || !docNext) return;
      var prev = targets[index - 1];
      var next = targets[index + 1];
      if (prev) {
        docPrev.hidden = false;
        docPrev.href = '#' + prev.el.id;
        docPrev.querySelector('strong').textContent = prev.link.textContent.trim();
      } else {
        docPrev.hidden = true;
      }
      if (next) {
        docNext.hidden = false;
        docNext.href = '#' + next.el.id;
        docNext.querySelector('strong').textContent = next.link.textContent.trim();
      } else {
        docNext.hidden = true;
      }
    };

    /*
     * Position-based scrollspy: the current section is the last heading whose
     * top has passed the reading line. This survives anchor jumps and restored
     * scroll positions, where an IntersectionObserver band would stay stale.
     */
    var updateSpy = function () {
      var line = (document.querySelector('.nav') || { offsetHeight: 64 }).offsetHeight + 24;
      var index = 0;
      for (var i = 0; i < targets.length; i++) {
        if (targets[i].el.getBoundingClientRect().top <= line) index = i;
        else break;
      }
      targets.forEach(function (t, i) {
        t.link.classList.toggle('active', i === index);
      });
      renderPager(index);
    };

    var spyTick = false;
    var onSpyScroll = function () {
      if (spyTick) return;
      spyTick = true;
      window.requestAnimationFrame(function () {
        spyTick = false;
        updateSpy();
      });
    };

    window.addEventListener('scroll', onSpyScroll, { passive: true });
    window.addEventListener('resize', onSpyScroll, { passive: true });
    window.addEventListener('hashchange', onSpyScroll);
    updateSpy();
  }

  /* Uptime ticker */
  var uptimeEls = document.querySelectorAll('[data-uptime-from]');
  if (uptimeEls.length) {
    var startedAt = Date.now() - (parseFloat(uptimeEls[0].getAttribute('data-uptime-from')) || 0);
    var tick = function () {
      var s = Math.floor((Date.now() - startedAt) / 1000);
      var d = Math.floor(s / 86400);
      var h = Math.floor((s % 86400) / 3600);
      var m = Math.floor((s % 3600) / 60);
      var text = d > 0 ? d + 'd ' + h + 'h' : h > 0 ? h + 'h ' + m + 'm' : m + 'm ' + (s % 60) + 's';
      uptimeEls.forEach(function (el) { el.textContent = text; });
    };
    tick();
    setInterval(tick, 1000);
  }

  /* Live numbers from /api/stats */
  var live = document.querySelectorAll('[data-live]');
  if (live.length) {
    var refresh = function () {
      fetch('/api/stats', { headers: { Accept: 'application/json' } })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (!d) return;
          live.forEach(function (el) {
            var key = el.getAttribute('data-live');
            if (d[key] === undefined || d[key] === null) return;
            el.textContent = Number(d[key]).toLocaleString() + (el.getAttribute('data-suffix') || '');
          });
          var online = Boolean(d.online);
          var ping = Number(d.ping) || 0;
          var state = !online ? 'Offline' : ping === 0 ? 'Connecting' : ping < 150 ? 'Operational' : ping < 350 ? 'Degraded' : 'Unstable';
          var healthy = state === 'Operational';
          var dots = document.querySelectorAll('[data-status-dot]');
          dots.forEach(function (dot) { dot.className = 'dot' + (healthy ? '' : ' danger'); });
          var stateEls = document.querySelectorAll('[data-status-state]');
          stateEls.forEach(function (el) { el.textContent = state; });
          var banner = document.querySelector('[data-status-banner]');
          if (banner) {
            banner.classList.toggle('bad', !healthy);
            var title = document.querySelector('[data-status-title]');
            var description = document.querySelector('[data-status-description]');
            var refreshed = document.querySelector('[data-status-refreshed]');
            if (title) title.textContent = healthy ? 'Everything is running' : state;
            if (description) description.textContent = healthy
              ? 'Connected to Discord and answering commands.'
              : 'Commands may be slow or failing. Numbers below are live.';
            if (refreshed) refreshed.textContent = 'Last checked ' + new Date().toLocaleTimeString() + '.';
          }
        })
        .catch(function () {});
    };
    refresh();
    var refreshBtn = document.querySelector('[data-status-refresh-btn]');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', function () {
        refresh();
        showToast('Checked just now');
      });
    }
    /* Only while the tab is visible; a tab coming back to the front catches up at once. */
    var lastLive = Date.now();
    setInterval(function () {
      if (document.hidden) return;
      lastLive = Date.now();
      refresh();
    }, 30000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden && Date.now() - lastLive > 30000) {
        lastLive = Date.now();
        refresh();
      }
    });
  }
})();
`;
