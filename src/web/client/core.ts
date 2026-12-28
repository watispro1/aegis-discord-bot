import { DOC_GROUPS } from "../pages/docsData";
import { getChangelog, plainText } from "../changelog";

/** Guide sections for the site search, built from the docs table of contents. */
export function docsSearchIndex(): { name: string; detail: string; href: string }[] {
  const out: { name: string; detail: string; href: string }[] = [];
  for (const group of DOC_GROUPS) {
    for (const sec of group.sections) {
      out.push({ name: sec.label, detail: `Guide · ${group.title}`, href: `/docs#${sec.id}` });
      for (const child of sec.children ?? []) {
        out.push({ name: child.label, detail: `Guide · ${sec.label}`, href: `/docs#${child.id}` });
      }
    }
  }
  return out;
}

/** Released bot versions for the site search, so "when did X ship" finds the release. */
export function releasesSearchIndex(): {
  name: string;
  detail: string;
  href: string;
  keywords: string;
}[] {
  return getChangelog()
    .releases.filter((r) => r.date)
    .map((r) => {
      const summary = r.summary.map(plainText);
      const lead = summary[0] ?? "";
      return {
        name: `Thalor ${r.version}`,
        detail: `Released ${r.date ?? ""}${lead ? ` · ${lead.length > 90 ? `${lead.slice(0, 89)}…` : lead}` : ""}`,
        href: `/changelog#${r.id}`,
        keywords: summary.join(" ").toLowerCase().slice(0, 400),
      };
    });
}

/* JSON for a <script>-free file, with "<" escaped so it can never close a tag. */
const DOCS_INDEX_JSON = JSON.stringify(docsSearchIndex()).replace(/</g, "\\u003c");
/* "${" in a release note would read as a template literal in site.js; "{" is escaped as \u007b. */
const RELEASES_INDEX_JSON = JSON.stringify(releasesSearchIndex())
  .replace(/</g, "\\u003c")
  .replace(/\$\{/g, "$\\u007b");

/** Opens the IIFE (theme picker is in ./theme): site search (Ctrl/Cmd+K), mobile nav and toasts. */
export const jsCore = String.raw`
(function () {
  'use strict';

  var root = document.documentElement;

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /* Site search (Ctrl/Cmd+K) */
  var searchDialog = document.getElementById('site-search-dialog');
  var searchInput = document.getElementById('site-search-input');
  var searchResults = document.getElementById('site-search-results');
  var searchTrigger = document.querySelector('.site-search-trigger');
  var searchStatus = document.getElementById('site-search-status');
  var lastSearchFocus = null;
  var commandIndex = null;
  var commandsFailed = false;
  var resultItems = [];
  var activeResult = -1;
  var RECENT_KEY = 'aegis-search-recent';

  /* keywords: other words people type for the same page ("uptime" finds Status). */
  var pagesIndex = [
    { name: 'Home', detail: 'Thalor home page', href: '/', keywords: 'start invite add bot' },
    { name: 'Features', detail: 'What each part of the bot does', href: '/features', keywords: 'automod tickets modmail verification economy' },
    { name: 'Why Thalor', detail: 'Reversible actions, explainable scores, no Administrator', href: '/why' },
    { name: 'Commands', detail: 'Every slash command with its options', href: '/commands' },
    { name: 'Pricing', detail: 'Free core features and Thalor Premium details', href: '/pricing', keywords: 'price cost free plan limits billing' },
    { name: 'Premium', detail: 'What Thalor Premium adds, and how to subscribe', href: '/premium', keywords: 'subscribe subscription upgrade limits badge' },
    { name: 'Docs', detail: 'Setup, configuration and permissions', href: '/docs', keywords: 'guide guides setup help how' },
    { name: 'Dashboard', detail: 'Log in with Discord to manage cases and settings', href: '/dashboard' },
    { name: 'Troubleshooting', detail: 'Missing permissions, missing commands and other fixes', href: '/troubleshooting', keywords: 'fix problem error broken not working' },
    { name: 'Changelog', detail: 'Release history', href: '/changelog', keywords: 'updates whats new release notes version' },
    { name: 'Changelog archive', detail: 'Every release in one list, with a full-text search', href: '/changelog/archive', keywords: 'history old releases versions search' },
    { name: 'Command changelog', detail: 'Every added, changed or fixed slash command across releases', href: '/changelog/commands', keywords: 'history commands releases updates diff' },
    { name: 'Support server guide', detail: 'Joining, rules and getting help in the support server', href: '/support', keywords: 'discord community help bug report rules verify' },
    { name: 'Dashboard updates', detail: 'What changed in the web dashboard', href: '/dashboard/changelog' },
    { name: 'Framework updates', detail: 'djs-plugin release history', href: '/changelog/framework' },
    { name: 'What\'s next', detail: 'Roadmap: planned work, not promises', href: '/roadmap' },
    { name: 'Status', detail: 'Gateway latency and uptime', href: '/status', keywords: 'uptime down outage online ping incident' },
    { name: 'Privacy', detail: 'What is stored and for how long', href: '/privacy', keywords: 'data gdpr delete retention' },
    { name: 'Terms', detail: 'Terms of service', href: '/terms', keywords: 'tos rules legal' },
    { name: 'Refunds', detail: 'Refund policy for Premium subscriptions', href: '/refunds', keywords: 'money back cancel' },
    { name: 'Security', detail: 'Report a vulnerability', href: '/security', keywords: 'bug bounty disclosure' }
  ];
  var docsIndex = ${DOCS_INDEX_JSON};
  var releasesIndex = ${RELEASES_INDEX_JSON};

  /*
   * Fuzzy match, highest score wins. Prefix matches beat substring matches,
   * which beat in-order letter matches, so typing "bna" still finds /ban
   * without pushing it above an exact prefix.
   */
  function fuzzyScore(text, query) {
    if (!query) return 0;
    var hay = String(text || '').toLowerCase();
    if (hay === query) return 1000;
    if (hay.indexOf(query) === 0) return 900 - Math.min(200, hay.length);
    var at = hay.indexOf(query);
    if (at > 0) return 700 - Math.min(200, at);
    var cursor = 0;
    var score = 0;
    for (var i = 0; i < query.length; i++) {
      var found = hay.indexOf(query.charAt(i), cursor);
      if (found === -1) return -1;
      score += 20 - Math.min(18, found - cursor);
      cursor = found + 1;
    }
    return score;
  }

  /* Safe localStorage wrappers (private browsing / disabled storage never throws). */
  function safeStorageGet(key) {
    try { return localStorage.getItem(key); } catch (e) { return null; }
  }
  function safeStorageSet(key, val) {
    try { localStorage.setItem(key, val); } catch (e) { /* storage unavailable */ }
  }
  function safeStorageRemove(key) {
    try { localStorage.removeItem(key); } catch (e) { /* storage unavailable */ }
  }

  function readRecent() {
    try {
      var raw = JSON.parse(safeStorageGet(RECENT_KEY) || '[]');
      return Array.isArray(raw) ? raw.filter(function (s) { return typeof s === 'string' && s; }).slice(0, 5) : [];
    } catch (e) { return []; }
  }

  function saveRecent(query) {
    var value = String(query || '').trim();
    if (!value) return;
    var list = readRecent().filter(function (s) { return s.toLowerCase() !== value.toLowerCase(); });
    list.unshift(value);
    safeStorageSet(RECENT_KEY, JSON.stringify(list.slice(0, 5)));
  }

  function clearRecent() {
    safeStorageRemove(RECENT_KEY);
  }

  /* "/ban" and "ban" mean the same thing to every matcher. */
  function normaliseQuery(raw) {
    return String(raw || '').trim().toLowerCase().replace(/^\/+/, '');
  }

  /* Small capped edit distance, for "did you mean" when nothing matches. */
  function editDistance(a, b) {
    if (Math.abs(a.length - b.length) > 3) return 99;
    var before = [];
    var prev = [];
    for (var j = 0; j <= b.length; j++) prev.push(j);
    for (var i = 1; i <= a.length; i++) {
      var cur = [i];
      for (var k = 1; k <= b.length; k++) {
        var d = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a.charAt(i - 1) === b.charAt(k - 1) ? 0 : 1));
        /* Two letters swapped ("bna") is one slip, not two. */
        if (i > 1 && k > 1 && a.charAt(i - 1) === b.charAt(k - 2) && a.charAt(i - 2) === b.charAt(k - 1)) d = Math.min(d, before[k - 2] + 1);
        cur.push(d);
      }
      before = prev;
      prev = cur;
    }
    return prev[b.length];
  }

  function announce(message) {
    if (searchStatus) searchStatus.textContent = message;
  }

  function closeSiteSearch() {
    if (!searchDialog || searchDialog.hidden) return;
    searchDialog.hidden = true;
    document.body.style.overflow = '';
    if (searchInput) searchInput.removeAttribute('aria-activedescendant');
    if (lastSearchFocus && lastSearchFocus.focus) lastSearchFocus.focus();
  }

  /* The matched part of a result name, wrapped in <mark> (built with text nodes, never innerHTML). */
  function markMatch(el, text, query) {
    var lower = text.toLowerCase();
    var at = query ? lower.indexOf(query) : -1;
    if (at === -1) {
      el.textContent = text;
      return;
    }
    el.appendChild(document.createTextNode(text.slice(0, at)));
    var mark = document.createElement('mark');
    mark.textContent = text.slice(at, at + query.length);
    el.appendChild(mark);
    el.appendChild(document.createTextNode(text.slice(at + query.length)));
  }

  function appendGroup(label, entries, query) {
    if (!entries.length) return;
    entries.sort(function (a, b) { return b.score - a.score; });
    var heading = document.createElement('p');
    heading.className = 'site-search-group';
    heading.textContent = label;
    searchResults.appendChild(heading);
    entries.slice(0, 6).forEach(function (entry) {
      var link = document.createElement('a');
      link.className = 'site-search-result';
      link.href = entry.href;
      link.setAttribute('role', 'option');
      link.setAttribute('aria-selected', 'false');
      var icon = document.createElement('span');
      icon.className = 'site-search-result-icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = entry.icon;
      var copy = document.createElement('span');
      copy.className = 'site-search-result-copy';
      var name = document.createElement('strong');
      markMatch(name, entry.name, query);
      var detail = document.createElement('small');
      detail.textContent = entry.detail;
      copy.appendChild(name);
      copy.appendChild(detail);
      link.appendChild(icon);
      link.appendChild(copy);
      link.setAttribute('data-search-query', searchInput.value.trim());
      link.id = 'site-search-opt-' + resultItems.length;
      searchResults.appendChild(link);
      resultItems.push(link);
    });
  }

  function setActive(index) {
    if (!resultItems.length) {
      activeResult = -1;
      return;
    }
    if (index < 0) index = resultItems.length - 1;
    if (index >= resultItems.length) index = 0;
    resultItems.forEach(function (el, i) {
      var on = i === index;
      el.classList.toggle('is-active', on);
      el.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    activeResult = index;
    if (searchInput) searchInput.setAttribute('aria-activedescendant', resultItems[index].id);
    if (resultItems[index].scrollIntoView) {
      resultItems[index].scrollIntoView({ block: 'nearest' });
    }
  }

  function appendRecent() {
    var recent = readRecent();
    var wrap = document.createElement('div');
    wrap.className = 'site-search-recent-wrap';
    if (recent.length) {
      var heading = document.createElement('p');
      heading.className = 'site-search-group site-search-group-row';
      heading.appendChild(document.createTextNode('Recent searches'));
      var clearBtn = document.createElement('button');
      clearBtn.type = 'button';
      clearBtn.className = 'site-search-clear-recent';
      clearBtn.setAttribute('data-site-search-clear-recent', '');
      clearBtn.textContent = 'Clear';
      clearBtn.setAttribute('aria-label', 'Clear recent searches');
      heading.appendChild(clearBtn);
      wrap.appendChild(heading);
      var row = document.createElement('div');
      row.className = 'site-search-recent-row';
      recent.forEach(function (value) {
        var chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'site-search-recent';
        chip.setAttribute('data-site-search-recent', value);
        chip.textContent = value;
        row.appendChild(chip);
      });
      wrap.appendChild(row);
    }
    var hint = document.createElement('p');
    hint.className = 'site-search-empty';
    hint.textContent = 'Try a page (docs), a command (/ban), or a subcommand (automod words).';
    wrap.appendChild(hint);
    searchResults.appendChild(wrap);
  }

  function renderSiteSearch() {
    if (!searchInput || !searchResults) return;
    var raw = searchInput.value.trim();
    var query = normaliseQuery(raw);
    searchResults.textContent = '';
    resultItems = [];
    activeResult = -1;
    searchInput.removeAttribute('aria-activedescendant');
    if (query.length < 2) {
      appendRecent();
      announce('');
      return;
    }

    var pages = [];
    pagesIndex.forEach(function (item) {
      var score = Math.max(
        fuzzyScore(item.name, query),
        fuzzyScore(item.detail, query) - 250,
        item.keywords && item.keywords.indexOf(query) !== -1 ? 500 : -1
      );
      if (score > 0) pages.push({ name: item.name, detail: item.detail, href: item.href, icon: '#', score: score });
    });

    var guides = [];
    docsIndex.forEach(function (item) {
      var score = fuzzyScore(item.name, query);
      if (score > 0) guides.push({ name: item.name, detail: item.detail, href: item.href, icon: '§', score: score - 50 });
    });

    /* Releases: a version number ("4.2") or a word from a release's "In short" lines. */
    var releases = [];
    releasesIndex.forEach(function (item) {
      var score = Math.max(
        item.name.toLowerCase().indexOf(query) !== -1 ? 650 : -1,
        item.keywords.indexOf(query) !== -1 ? 320 : -1
      );
      if (score > 0) releases.push({ name: item.name, detail: item.detail, href: item.href, icon: '\u21bb', score: score });
    });

    var commands = [];
    var subcommands = [];
    if (commandIndex) {
      commandIndex.forEach(function (command) {
        var score = Math.max(
          fuzzyScore(command.name, query),
          fuzzyScore(command.description, query) - 350,
          fuzzyScore(command.category, query) - 450
        );
        if (score > 0) {
          commands.push({
            name: '/' + command.name,
            detail: command.description,
            href: '/commands#cmd-' + command.name,
            icon: '/',
            score: score
          });
        }
        (command.subcommands || []).forEach(function (sub) {
          var substack = command.name + ' ' + sub.path;
          var subScore = Math.max(fuzzyScore(substack, query), fuzzyScore(sub.description, query) - 350);
          if (subScore > 0) {
            subcommands.push({
              name: '/' + substack,
              detail: sub.description,
              href: '/commands#cmd-' + substack.replace(/\s+/g, '-'),
              icon: '/',
              score: subScore
            });
          }
        });
      });
    }

    /* A one-or-two-letter typo ("bna") still finds the command. */
    if (commandIndex && !commands.length && query.indexOf(' ') === -1 && query.length >= 3) {
      commandIndex.forEach(function (command) {
        var d = editDistance(query, command.name);
        if (d > 0 && d <= (query.length <= 4 ? 1 : 2)) {
          commands.push({ name: '/' + command.name, detail: command.description, href: '/commands#cmd-' + command.name, icon: '/', score: 100 - d });
        }
      });
    }

    /* Best group first: an exact command beats a page that only mentions the word.
       Typing a leading "/" always puts commands first. */
    var slash = raw.charAt(0) === '/';
    var best = function (list) {
      return list.reduce(function (m, e) { return Math.max(m, e.score); }, -1);
    };
    var ordered = [
      { label: 'Pages', list: pages, rank: best(pages) },
      { label: 'Guides', list: guides, rank: best(guides) },
      { label: 'Releases', list: releases, rank: best(releases) - 200 },
      { label: 'Commands', list: commands, rank: best(commands) + (slash ? 2000 : 0) },
      { label: 'Subcommands', list: subcommands, rank: best(subcommands) + (slash ? 1000 : 0) }
    ];
    ordered.sort(function (a, b) { return b.rank - a.rank; });
    ordered.forEach(function (g) { appendGroup(g.label, g.list, query); });

    if (!resultItems.length) {
      appendNoResults(raw, query);
    } else {
      setActive(0);
      announce(resultItems.length === 1 ? '1 result' : resultItems.length + ' results');
    }
  }

  /* Nothing matched: a near command name, then a full-text command search and the fixes page. */
  function appendNoResults(raw, query) {
    var wrap = document.createElement('div');
    wrap.className = 'site-search-none';
    var empty = document.createElement('p');
    empty.className = 'site-search-empty';
    if (commandIndex === null) {
      empty.textContent = 'Loading commands…';
      wrap.appendChild(empty);
      searchResults.appendChild(wrap);
      return;
    }
    empty.textContent = commandsFailed
      ? 'Nothing in the pages matches that, and the command list could not be loaded.'
      : 'Nothing matches “' + raw + '”.';
    wrap.appendChild(empty);
    var near = (commandIndex || [])
      .map(function (c) { return { name: c.name, d: editDistance(query.split(' ')[0], c.name) }; })
      .filter(function (x) { return x.d <= 2; })
      .sort(function (a, b) { return a.d - b.d; })
      .slice(0, 3);
    var suggestions = near.map(function (x) {
      return { name: '/' + x.name, detail: 'Did you mean this command?', href: '/commands#cmd-' + x.name, icon: '?' , score: 1 };
    });
    suggestions.push({ name: 'Search the command reference', detail: 'Every option and description, for “' + raw + '”', href: '/commands?q=' + encodeURIComponent(raw), icon: '/', score: 0 });
    suggestions.push({ name: 'Fix a problem', detail: 'Common problems and how to fix them', href: '/troubleshooting', icon: '#', score: -1 });
    searchResults.appendChild(wrap);
    appendGroup('Try instead', suggestions, '');
    setActive(0);
    announce('No matches. ' + suggestions.length + ' suggestions.');
  }

  function openSiteSearch(prefill) {
    if (!searchDialog || !searchInput) return;
    if (!searchDialog.hidden) {
      searchInput.focus();
      searchInput.select();
      return;
    }
    closeMobileNav();
    lastSearchFocus = document.activeElement;
    searchDialog.hidden = false;
    document.body.style.overflow = 'hidden';
    searchInput.value = typeof prefill === 'string' ? prefill : '';
    renderSiteSearch();
    setTimeout(function () { searchInput.focus(); }, 0);
    if (!commandIndex) {
      fetch('/api/commands', { headers: { Accept: 'application/json' } })
        .then(function (res) { return res.ok ? res.json() : null; })
        .then(function (data) {
          commandsFailed = !(data && Array.isArray(data.commands));
          commandIndex = commandsFailed ? [] : data.commands;
          renderSiteSearch();
        })
        .catch(function () {
          /* Offline or the API is down: say so instead of "Loading" forever, and retry on the next open. */
          commandsFailed = true;
          commandIndex = [];
          renderSiteSearch();
          commandIndex = null;
        });
    }
  }

  if (searchTrigger) searchTrigger.addEventListener('click', function () { openSiteSearch(); });
  if (searchInput) {
    searchInput.addEventListener('input', renderSiteSearch);
    searchInput.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setActive(activeResult + 1);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        setActive(activeResult - 1);
      } else if (e.key === 'Home' && resultItems.length && e.ctrlKey) {
        e.preventDefault();
        setActive(0);
      } else if (e.key === 'End' && resultItems.length && e.ctrlKey) {
        e.preventDefault();
        setActive(resultItems.length - 1);
      } else if (e.key === 'PageDown' && resultItems.length) {
        e.preventDefault();
        setActive(Math.min(resultItems.length - 1, activeResult + 5));
      } else if (e.key === 'PageUp' && resultItems.length) {
        e.preventDefault();
        setActive(Math.max(0, activeResult - 5));
      } else if (e.key === 'Enter') {
        e.preventDefault();
        var chosen = resultItems[activeResult] || resultItems[0];
        var value = searchInput.value.trim();
        if (chosen) {
          saveRecent(value);
          if (e.ctrlKey || e.metaKey) window.open(chosen.href, '_blank', 'noopener');
          else window.location.href = chosen.href;
        } else if (value.length >= 2) {
          saveRecent(value);
          window.location.href = '/commands?q=' + encodeURIComponent(value);
        }
      }
    });
  }

  /* Keep Tab inside the open search dialog. */
  if (searchDialog) {
    searchDialog.addEventListener('keydown', function (e) {
      if (e.key !== 'Tab') return;
      var focusable = Array.prototype.filter.call(
        searchDialog.querySelectorAll('button, input, a[href]'),
        function (el) { return !el.disabled && el.offsetParent !== null; }
      );
      if (!focusable.length) return;
      var first = focusable[0];
      var last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    });
  }
  document.addEventListener('click', function (e) {
    if (e.target.closest && e.target.closest('[data-site-search-close]')) {
      closeSiteSearch();
      return;
    }
    if (e.target.closest && e.target.closest('[data-site-search-clear-recent]')) {
      e.preventDefault();
      clearRecent();
      renderSiteSearch();
      searchInput.focus();
      showToast('Recent searches cleared');
      return;
    }
    var recent = e.target.closest && e.target.closest('[data-site-search-recent]');
    if (recent) {
      e.preventDefault();
      searchInput.value = recent.getAttribute('data-site-search-recent') || '';
      renderSiteSearch();
      searchInput.focus();
      return;
    }
    var result = e.target.closest && e.target.closest('.site-search-result');
    if (result && result.getAttribute('data-search-query')) {
      saveRecent(result.getAttribute('data-search-query'));
    }
  });
  document.addEventListener('keydown', function (e) {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchDialog && !searchDialog.hidden && document.activeElement === searchInput && !searchInput.value) closeSiteSearch();
      else openSiteSearch();
    } else if (e.key === 'Escape') {
      closeSiteSearch();
    }
  });

  /* Mobile nav: closes on navigation, outside taps, Escape and when the window grows to desktop width; locks page scroll while open. */
  var navToggle = document.querySelector('.nav-toggle');
  var navLinks = document.getElementById('nav-links');
  function setNav(open) {
    if (!navToggle || !navLinks) return;
    var wasOpen = navLinks.classList.contains('open');
    navLinks.classList.toggle('open', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    root.classList.toggle('nav-open', open);
    if (open && !wasOpen) {
      var firstLink = navLinks.querySelector('a, summary');
      if (firstLink) setTimeout(function () { firstLink.focus(); }, 0);
    }
  }
  function closeMobileNav() {
    if (navLinks && navLinks.classList.contains('open')) setNav(false);
  }
  if (navToggle && navLinks) {
    navToggle.addEventListener('click', function () {
      setNav(!navLinks.classList.contains('open'));
    });
    navLinks.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) setNav(false);
    });
    document.addEventListener('click', function (e) {
      if (!navLinks.classList.contains('open') || !e.target.closest) return;
      if (!e.target.closest('#nav-links') && !e.target.closest('.nav-toggle')) setNav(false);
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && navLinks.classList.contains('open')) {
        setNav(false);
        navToggle.focus();
      }
    });
    if (window.matchMedia) {
      try {
        window.matchMedia('(min-width: 1041px)').addEventListener('change', function (mq) {
          if (mq.matches) closeMobileNav();
        });
      } catch (e) {}
    }
    window.addEventListener('hashchange', closeMobileNav);
  }

  /* Coming back with the Back button restores the page from cache as it was left:
     close the menu, the search and any dropdown so nothing is stuck open or scroll-locked. */
  window.addEventListener('pageshow', function (e) {
    if (!e.persisted) return;
    closeMobileNav();
    closeSiteSearch();
    document.body.style.overflow = '';
    var openMenus = document.querySelectorAll('.nav-dropdown[open], .theme-picker[open]');
    for (var i = 0; i < openMenus.length; i++) openMenus[i].removeAttribute('open');
  });

  /* Nav dropdowns: close on outside click or Escape; arrow keys move through the links */
  document.addEventListener('click', function (e) {
    var inside = e.target.closest && e.target.closest('.nav-dropdown');
    var open = document.querySelectorAll('.nav-dropdown[open]');
    for (var i = 0; i < open.length; i++) {
      if (open[i] !== inside) open[i].removeAttribute('open');
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var open = document.querySelector('.nav-dropdown[open]');
    if (open) {
      open.removeAttribute('open');
      var s = open.querySelector('summary');
      if (s) s.focus();
    }
  });
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp' && e.key !== 'Home' && e.key !== 'End') return;
    var t = document.activeElement;
    var dd = t && t.closest ? t.closest('.nav-dropdown') : null;
    if (!dd) return;
    var links = Array.prototype.slice.call(dd.querySelectorAll('.nav-dropdown-link'));
    if (!links.length) return;
    e.preventDefault();
    if (t.tagName === 'SUMMARY') {
      dd.setAttribute('open', '');
      (e.key === 'ArrowUp' || e.key === 'End' ? links[links.length - 1] : links[0]).focus();
      return;
    }
    var at = links.indexOf(t);
    var next = e.key === 'Home' ? 0 : e.key === 'End' ? links.length - 1
      : e.key === 'ArrowDown' ? (at + 1) % links.length : (at - 1 + links.length) % links.length;
    links[next].focus();
  });
  /* Leaving a dropdown with Tab closes it, so two menus are never open at once. */
  document.addEventListener('focusin', function (e) {
    var open = document.querySelectorAll('.nav-dropdown[open]');
    for (var i = 0; i < open.length; i++) {
      if (!open[i].contains(e.target)) open[i].removeAttribute('open');
    }
  });

  /* Toasts */
  function showToast(msg) {
    var container = document.getElementById('toast-container');
    if (!container) return;
    var toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.textContent = String(msg);
    container.appendChild(toast);
    setTimeout(function () {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }, 2400);
  }

`;
