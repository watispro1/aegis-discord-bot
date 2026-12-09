/**
 * Small page-wide helpers, a fragment of the site.js IIFE (see index.ts; uses
 * `showToast` from core.ts and `copyText` from commands.ts):
 * heading links on every section title, a floating "Back to top" button on
 * long pages, external-link marks, the "/" shortcut on every page, opening
 * folded sections for printing, and copy buttons on any command block that
 * does not have one yet. All of it is progressive: without JavaScript the
 * pages read the same, minus these extras.
 */
export const jsSiteExtras = String.raw`  /* ── Page-wide extras ─────────────────────────────────────────────── */
  /* The signed-in dashboard (body.app-body) has its own chrome; these extras are for the public pages. */
  var isAppPage = document.body.classList.contains('app-body');
  var mainEl = isAppPage ? null : document.getElementById('main');
  var reduceMotion = Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  /* Section links: every h2/h3 with an id gets a "#" link (docs and commands already render their own). */
  if (mainEl) {
    var headings = mainEl.querySelectorAll('h2[id], h3[id]');
    for (var hi = 0; hi < headings.length; hi++) {
      var h = headings[hi];
      if (h.querySelector('a') || h.classList.contains('visually-hidden')) continue;
      if (h.closest('[data-no-anchor], .status-banner, .pricing-card, .component, .uptime-card, .cref-cmd, .cref-group, .release, .dc, .acc')) continue;
      var a = document.createElement('a');
      a.className = 'h-anchor';
      a.href = '#' + h.id;
      a.setAttribute('data-auto-anchor', '');
      a.setAttribute('aria-label', 'Link to the section: ' + h.textContent.trim());
      a.textContent = '#';
      h.classList.add('has-anchor');
      h.appendChild(a);
    }
  }
  document.addEventListener('click', function (e) {
    var link = e.target.closest && e.target.closest('a[data-auto-anchor]');
    if (!link || e.ctrlKey || e.metaKey || e.shiftKey) return;
    var url = window.location.origin + window.location.pathname + window.location.search + link.getAttribute('href');
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(function () { showToast('Link to this section copied'); }, function () {});
    }
  });

  /* Copy button on any command block rendered without one. */
  var bareBlocks = isAppPage ? [] : document.querySelectorAll('main pre.block');
  for (var bi = 0; bi < bareBlocks.length; bi++) {
    var pre = bareBlocks[bi];
    if (pre.parentNode && pre.parentNode.classList && pre.parentNode.classList.contains('code-block')) continue;
    var wrapBlock = document.createElement('div');
    wrapBlock.className = 'code-block';
    pre.parentNode.insertBefore(wrapBlock, pre);
    wrapBlock.appendChild(pre);
    var copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.className = 'copy-btn code-copy';
    copyBtn.setAttribute('data-copy', pre.textContent.replace(/\s+$/, ''));
    copyBtn.setAttribute('aria-label', 'Copy this block');
    copyBtn.textContent = 'Copy';
    wrapBlock.appendChild(copyBtn);
  }

  /* External links get a small arrow and a screen-reader note, so leaving the site is never a surprise. */
  var here = window.location.hostname;
  var outLinks = isAppPage ? [] : document.querySelectorAll('main a[href^="http"], footer.site a[href^="http"], .nav-dropdown-menu a[href^="http"]');
  for (var oi = 0; oi < outLinks.length; oi++) {
    var ol = outLinks[oi];
    if (ol.hostname === here || ol.classList.contains('btn') || ol.classList.contains('copy-btn') || ol.querySelector('img, svg')) continue;
    ol.classList.add('ext-link');
    var note = document.createElement('span');
    note.className = 'visually-hidden';
    note.textContent = ' (another site)';
    ol.appendChild(note);
  }

  /* Floating "Back to top" on long pages, once you are two screens down. */
  if (mainEl) {
    var topBtn = document.createElement('button');
    topBtn.type = 'button';
    topBtn.className = 'to-top';
    topBtn.setAttribute('aria-label', 'Back to top');
    topBtn.title = 'Back to top';
    topBtn.hidden = true;
    topBtn.textContent = '↑';
    document.body.appendChild(topBtn);
    var topTick = false;
    var syncTop = function () {
      topTick = false;
      var long = document.documentElement.scrollHeight > window.innerHeight * 3;
      topBtn.hidden = !(long && window.scrollY > window.innerHeight * 2);
    };
    window.addEventListener('scroll', function () {
      if (topTick) return;
      topTick = true;
      window.requestAnimationFrame(syncTop);
    }, { passive: true });
    topBtn.addEventListener('click', function () {
      window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
      mainEl.focus({ preventScroll: true });
      if (window.location.hash && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    });
    syncTop();
  }

  /* "/" focuses this page's own search box, or opens site search where there is none. */
  document.addEventListener('keydown', function (e) {
    if (e.key !== '/' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
    if (document.getElementById('cmd-search')) return;
    var t = document.activeElement;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
    if (searchDialog && !searchDialog.hidden) return;
    e.preventDefault();
    var own = document.getElementById('cl-search') || document.getElementById('help-search') || document.getElementById('toc-filter');
    if (own && own.offsetParent !== null) {
      own.focus();
      own.select();
    } else {
      openSiteSearch();
    }
  });

  /* Printing: open every folded section first, then fold them back. */
  var printOpened = [];
  var printingNow = false;
  window.addEventListener('beforeprint', function () {
    printingNow = true;
    printOpened = Array.prototype.filter.call(document.querySelectorAll('main details:not([open])'), function (d) {
      return !d.closest('[hidden]');
    });
    printOpened.forEach(function (d) { d.open = true; });
  });
  window.addEventListener('afterprint', function () {
    printOpened.forEach(function (d) { d.open = false; });
    printOpened = [];
    /* Toggle events fire after the fact; let the FAQ's one-at-a-time rule wait until they have. */
    setTimeout(function () { printingNow = false; }, 0);
  });

`;
