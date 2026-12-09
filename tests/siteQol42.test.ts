/**
 * Public-site QoL pass for 4.2: site search, page-wide extras (section links,
 * Back to top, external-link marks, print), the Premium filter on /commands,
 * changelog type and version pickers, pricing tables read from PREMIUM_LIMITS,
 * status page touches, FAQ deep links, 404 guesses and per-page meta.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { loadCommands } from "../src/commands/loader";
import { buildCatalog, clearCatalogCache } from "../src/web/catalog";
import {
  renderChangelog,
  renderCommands,
  renderDocs,
  renderFeatures,
  renderHome,
  renderNotFound,
  renderPremium,
  renderPricing,
  renderPrivacy,
  renderRefunds,
  renderSecurity,
  renderTerms,
  renderTroubleshooting,
  renderWhy,
  renderStatus,
  type SiteConfig,
} from "../src/web/pages";
import { hasPremiumLimit, matchesFilter, parseCommandFilter, premiumNotes, filterHref } from "../src/web/pages/commandFilter";
import { limitGain, limitRowsHtml, limitText } from "../src/web/pages/pricing";
import { kindOptions } from "../src/web/pages/changelog";
import { faqBlock, faqId } from "../src/web/pages/shared";
import { docsSearchIndex } from "../src/web/client/core";
import { DOC_GROUPS, docAnchors } from "../src/web/pages/docsData";
import { editDistance, extraSuggestions, searchWordFromPath } from "../src/web/notFound";
import { getChangelog } from "../src/web/changelog";
import { clientScript } from "../src/web/client";
import { statusScript } from "../src/web/client/status";
import { styles } from "../src/web/theme";
import { PREMIUM_LIMITS, num } from "../src/config/premium";
import { buildStatusPayload } from "../src/web/statusData";
import { VERSION } from "../src/version";

const cfg: SiteConfig = { inviteUrl: "/invite", supportUrl: "https://discord.gg/x", version: VERSION, contactEmail: "a@b.c", assetVersion: "t" };

before(async () => {
  await loadCommands();
  clearCatalogCache();
});

test("client script still parses as one ES5-style IIFE", () => {
  assert.doesNotThrow(() => new Function(clientScript));
  assert.doesNotThrow(() => new Function(statusScript));
});

test("search: guides index comes from the docs table of contents", () => {
  const index = docsSearchIndex();
  const anchors = docAnchors();
  assert.equal(index.length, anchors.length, "one entry per docs anchor");
  for (const entry of index) assert.ok(anchors.includes(entry.href.replace("/docs#", "")), entry.href);
  assert.ok(index.some(e => e.name === DOC_GROUPS[0].sections[0].label));
  assert.ok(clientScript.includes("var docsIndex = [{"), "index inlined into site.js");
  assert.doesNotMatch(clientScript.slice(clientScript.indexOf("var docsIndex"), clientScript.indexOf("var docsIndex") + 6000), /<\/script/i);
});

test("search: leading slash, typos, ranking, empty state and keyboard", () => {
  for (const needle of [
    "normaliseQuery", // "/ban" finds /ban
    "editDistance(query, command.name)", // "bna" still finds /ban
    "ordered.sort", // best group first
    "'Try instead'", // no results suggestions
    "'/commands?q=' + encodeURIComponent",
    "data-site-search-clear-recent",
    "aria-activedescendant",
    "'PageDown'",
    "window.open(chosen.href, '_blank', 'noopener')",
    "e.key !== 'Tab'", // focus trap
    "commandsFailed", // API failure no longer stuck on "Searching…"
    "keywords: 'uptime",
    "href: '/premium'",
  ]) {
    assert.ok(clientScript.includes(needle), needle);
  }
  assert.ok(!clientScript.includes("'Searching…'"), "old stuck loading text is gone");
  const html = renderHome(cfg, { guilds: 1, users: 1, commands: 1, ping: 40, uptime: 1000 }, true);
  assert.match(html, /id="site-search-status" role="status" aria-live="polite"/);
  assert.match(html, /role="combobox"[^>]*aria-controls="site-search-results"/);
  assert.match(html, /aria-keyshortcuts="Control\+K Meta\+K"/);
  assert.ok(styles.includes(".site-search-result-copy mark"), "match highlight style");
});

test("mobile nav and menus: scroll lock, outside tap, desktop resize, Back button, arrow keys", () => {
  for (const needle of [
    "root.classList.toggle('nav-open', open)",
    "(min-width: 1041px)",
    "addEventListener('pageshow'",
    "!e.target.closest('#nav-links')",
    "dd.querySelectorAll('.nav-dropdown-link')",
    "picker.querySelectorAll('[data-set-theme]')",
    "addEventListener('storage'",
  ]) {
    assert.ok(clientScript.includes(needle), needle);
  }
  assert.match(styles, /html\.nav-open, html\.nav-open body \{ overflow: hidden; \}/);
});

test("page-wide extras: section links, back to top, external links, '/' shortcut, print", () => {
  for (const needle of ["data-auto-anchor", "'to-top'", "'ext-link'", "(another site)", "beforeprint", "afterprint", "getElementById('cl-search') || document.getElementById('help-search')", "app-body"]) {
    assert.ok(clientScript.includes(needle), needle);
  }
  assert.ok(styles.includes(".to-top {"));
  assert.ok(styles.includes(".ext-link::after"));
  assert.match(styles, /:where\(main h2\[id\], main h3\[id\], main section\[id\]\)/, "zero-specificity scroll margin keeps sticky-toolbar offsets");
  const glassTop = styles.indexOf('[data-theme="glass"] .to-top { -webkit-backdrop-filter: blur');
  const supports = styles.lastIndexOf("@supports ((backdrop-filter", glassTop);
  assert.ok(glassTop > 0 && supports > 0 && !styles.slice(supports, glassTop).includes("\n}\n"), "glass blur sits inside @supports");
  const html = renderPrivacy(cfg);
  assert.match(html, /<main id="main" tabindex="-1">/, "skip link target takes focus");
});

test("commands: Premium filter, counts on every chip, Premium note on the card", () => {
  const all = buildCatalog();
  const premium = all.filter(hasPremiumLimit).map(c => c.name);
  assert.ok(premium.includes("autoresponder") && premium.includes("automod") && premium.includes("leaderboard"), premium.join(","));
  assert.deepEqual(premiumNotes("autoresponder"), [`${PREMIUM_LIMITS.autoresponders.label}: ${num(PREMIUM_LIMITS.autoresponders.premium)} instead of ${num(PREMIUM_LIMITS.autoresponders.free)}`]);
  assert.deepEqual(premiumNotes("ban"), []);
  const cats = [...new Set(all.map(c => c.category))];
  const f = parseCommandFilter({ premium: "1" }, cats);
  assert.equal(f.premium, true);
  assert.equal(all.filter(c => matchesFilter(c, f)).length, premium.length);
  assert.equal(filterHref(f), "/commands?premium=1");

  const html = renderCommands(cfg);
  assert.match(html, new RegExp(`data-flag="premium"[^>]*>✦ Premium limits<span class="n">${premium.length}</span>`));
  assert.match(html, /data-flag="subs"[^>]*>Has subcommands<span class="n">\d+<\/span>/);
  assert.match(html, /data-flag="autocomplete"[^>]*>Autocomplete<span class="n">\d+<\/span>/);
  assert.match(html, /data-flag="pinned"[^>]*>★ Pinned<span class="n" data-pin-count>0<\/span>/);
  assert.match(html, /id="cmd-autoresponder"[^>]*data-premium="1"/);
  assert.match(html, /id="cmd-ban"[^>]*data-premium="0"/);
  assert.ok(html.includes('class="cmd-premium-note"'));
  assert.ok(clientScript.includes("url.searchParams.set('premium', '1')"));
  assert.ok(clientScript.includes("catCounts[cat]"), "category chips count matches for the current search");
  assert.ok(clientScript.includes("You have not pinned any commands yet"));

  const filtered = renderCommands(cfg, { premium: "1" });
  assert.match(filtered, /<input type="hidden" name="premium" value="1">/, "no-JS form keeps the filter");
  assert.match(filtered, /<meta name="robots" content="noindex, follow">/);
});

test("pricing and Premium: every number comes from PREMIUM_LIMITS", () => {
  const rows = limitRowsHtml();
  for (const [key, l] of Object.entries(PREMIUM_LIMITS)) {
    assert.ok(rows.includes(l.label), l.label);
    assert.ok(rows.includes(limitText(key, l.premium)), `${key} premium value`);
  }
  assert.equal(limitText("dailyBonusPercent", 0), "None");
  assert.equal(limitText("dailyBonusPercent", 25), "+25%");
  assert.equal(limitGain({ free: 50, premium: 100, label: "x" } as never), "2×");
  assert.equal(limitGain({ free: 100, premium: 250, label: "x" } as never), "2.5×");
  assert.equal(limitGain({ free: 3, premium: 5, label: "x" } as never), "+2");
  assert.ok(rows.includes("/leaderboard"), "leaderboard perk listed");
  const pricing = renderPricing(cfg, null);
  const premium = renderPremium(cfg, null);
  for (const html of [pricing, premium]) {
    assert.ok(html.includes('class="limits-table"'));
    assert.ok(html.includes(rows), "same rows on both pages");
  }
  assert.ok(pricing.includes(`Up to <strong>${num(PREMIUM_LIMITS.autoresponders.free)} autoresponders</strong>`));
  assert.ok(pricing.includes(`${num(PREMIUM_LIMITS.caseHistory.premium)} cases per member`));
  assert.doesNotMatch(pricing, /Longer case history/, "vague copy replaced by the number");
});

test("changelog: type filter and version jump, URL-synced; copy link per release", () => {
  const log = getChangelog();
  const kinds = kindOptions(log);
  assert.ok(kinds.length > 1);
  assert.ok(kinds.every(k => k.count > 0));
  const html = renderChangelog(cfg);
  assert.match(html, /<select class="cl-select" id="cl-type"/);
  assert.match(html, /<option value="fixed">Fixed \(\d[\d,]*\)<\/option>/);
  assert.match(html, /<select class="cl-select" id="cl-jump">/);
  for (const r of log.releases.slice(0, 3)) {
    assert.ok(html.includes(`<option value="${r.id}">`), r.id);
    assert.ok(html.includes(`data-copy-link="#${r.id}"`), `copy link ${r.id}`);
  }
  assert.ok(clientScript.includes("url.searchParams.set('type', clKind)"));
  assert.ok(clientScript.includes("clJump.addEventListener('change'"));
});

test("status: tab title shows trouble, offline is told apart, endpoint URLs copy, badges lazy-load", () => {
  const now = Date.now();
  const s = buildStatusPayload({
    nowMs: now, online: true, ping: 40, guilds: 1, shards: 1, memoryRss: 100 * 1048576, version: "t", startedAt: now - 60_000, commands: 10,
    dbConnected: true, dbLatency: 5, registration: { ok: true, count: 10, at: now }, samples: [], notices: [],
  });
  const html = renderStatus(cfg, s);
  assert.match(html, new RegExp(`data-status-page data-status="${s.status}"`));
  assert.match(html, /class="copy-btn endpoint-copy"[^>]*data-copy="[^"]*\/health"/);
  assert.match(html, /<img src="[^"]+" alt="[^"]*" height="20" loading="lazy" decoding="async">/);
  for (const needle of ["syncTitle(s.status)", "navigator.onLine === false", "addEventListener('online'"]) {
    assert.ok(statusScript.includes(needle), needle);
  }
  assert.ok(clientScript.includes("if (document.hidden) return;"), "home live numbers pause in background tabs");
});

test("FAQ answers have stable, unique ids for deep links", () => {
  assert.equal(faqId("Is Thalor really free?"), "faq-is-thalor-really-free");
  assert.equal(faqId("What's new & next?"), "faq-what-s-new-next");
  const html = faqBlock([{ q: "Same?", a: "a" }, { q: "Same?", a: "b" }]);
  assert.ok(html.includes('id="faq-same"') && html.includes('id="faq-same-2"'));
  assert.match(renderPricing(cfg, null), /<details class="acc" id="faq-is-thalor-really-free">/);
  assert.ok(clientScript.includes("openFaqFromHash"));
});

test("troubleshooting filter: every word, count, Escape, shareable ?q=", () => {
  const html = renderTroubleshooting(cfg);
  assert.match(html, /id="help-count" role="status"/);
  assert.ok(html.includes("data-help-clear"));
  for (const needle of ["words.every", "url.searchParams.set('q', helpSearch.value.trim())", "filterHelp(false)"]) {
    assert.ok(clientScript.includes(needle), needle);
  }
});

test("404: docs section and near-command guesses, search box pre-filled, no private-repo link", () => {
  assert.equal(editDistance("bna", "ban"), 1, "a swap is one edit");
  assert.equal(editDistance("tikcet", "ticket"), 1);
  const anchors = docAnchors();
  const names = buildCatalog().map(c => c.name);
  assert.deepEqual(extraSuggestions("/docs/tickets", anchors, names)[0], { href: "/docs#tickets", label: "The tickets guide" });
  assert.ok(extraSuggestions("/automod-guide", anchors, names).some(s => s.href === "/docs#automod"));
  assert.ok(extraSuggestions("/commands/bna", anchors, names).some(s => s.href === "/commands#cmd-ban"));
  assert.deepEqual(extraSuggestions("/x".repeat(200), anchors, names), []);
  assert.equal(searchWordFromPath("/docs/auto-mod"), "auto mod");
  assert.equal(searchWordFromPath("/%3Cscript%3E"), "");
  const html = renderNotFound(cfg, [], "/docs/tickets");
  assert.match(html, /id="notfound-q" name="q" type="search" value="tickets"/);
  assert.ok(html.includes('href="/docs#tickets"'));
  assert.doesNotMatch(html, /issue on GitHub/, "the repository is private");
});

test("meta: one description per page, at most 160 characters; og:locale and image alt", () => {
  const pages = [
    renderHome(cfg, { guilds: 1, users: 1, commands: 1, ping: 40, uptime: 1000 }, true),
    renderFeatures(cfg), renderCommands(cfg), renderDocs(cfg), renderTroubleshooting(cfg), renderChangelog(cfg),
    renderTerms(cfg), renderPrivacy(cfg), renderSecurity(cfg), renderWhy(cfg), renderPricing(cfg, null), renderPremium(cfg, null), renderRefunds(cfg),
  ];
  const seen = new Set<string>();
  for (const html of pages) {
    const d = /<meta name="description" content="([^"]*)">/.exec(html)?.[1] ?? "";
    const plain = d.replace(/&#39;/g, "'").replace(/&amp;/g, "&");
    assert.ok(plain.length >= 50 && plain.length <= 160, `${plain.length}: ${plain}`);
    assert.ok(!seen.has(d), `duplicate description: ${d}`);
    seen.add(d);
    assert.ok(html.includes('<meta property="og:locale" content="en_US">'));
    assert.ok(html.includes('<meta name="twitter:image:alt"'));
  }
});

test("footer: marks the current page and drops the duplicate support link", () => {
  const html = renderPricing(cfg, null);
  const footer = html.slice(html.indexOf('<footer class="site">'));
  assert.ok(footer.includes('<a href="/pricing" aria-current="page">Pricing</a>'));
  assert.ok(footer.includes('<a href="/premium">Thalor Premium</a>'));
  assert.ok(!footer.includes("Report a bug"), "one support-server link, not two");
  assert.ok(footer.includes('<a href="/security">Report a security issue</a>'));
});
