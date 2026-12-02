"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.menuIcon = exports.betaBadge = exports.BETA_THEMES = exports.THEME_OPTIONS = exports.glassIcon = exports.steelIcon = exports.systemIcon = exports.moonIcon = exports.sunIcon = exports.NAV = exports.SUPPORT_SERVER_INVITE = exports.REPO_URL = void 0;
exports.themePicker = themePicker;
exports.layout = layout;
const links_1 = require("../config/links");
/** Public source repository. */
exports.REPO_URL = "https://github.com/watispro1/aegis-discord-bot";
/** Public support server, used when SUPPORT_SERVER_URL is not set. */
exports.SUPPORT_SERVER_INVITE = "https://discord.gg/kyRXD5S89N";
/** Top navigation: four plain links. Everything else is in the footer. */
exports.NAV = [
    { label: "Features", href: "/features" },
    { label: "Commands", href: "/commands" },
    { label: "Guides", href: "/docs" },
    { label: "What's new", href: "/changelog" },
];
function esc(s) {
    return s
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");
}
/** Only allow same-site or http(s) URLs to be emitted into markup. */
function safeUrl(url) {
    const value = (url ?? "").trim();
    if (value === "" || value === "#")
        return "#";
    if (value.startsWith("/"))
        return esc(value);
    if (/^https?:\/\//i.test(value))
        return esc(value);
    return "#";
}
function activeFor(current, href) {
    if (!current)
        return null;
    if (href === "/")
        return current === "/" ? "page" : null;
    return current === href || current.startsWith(href + "/") ? "page" : null;
}
exports.sunIcon = `<svg class="icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>`;
exports.moonIcon = `<svg class="icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
exports.systemIcon = `<svg class="icon-system" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`;
exports.steelIcon = `<svg class="icon-steel" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>`;
exports.glassIcon = `<svg class="icon-glass" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="13" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2"/></svg>`;
/** Picker options: [setting, label]. "system" follows the OS light/dark preference. */
exports.THEME_OPTIONS = [
    ["system", "System"],
    ["light", "Light"],
    ["dark", "Dark"],
    ["steel", "Steel &amp; Ink"],
    ["glass", "Glass"],
];
/** Themes still in beta: the picker marks them with a small Beta badge. */
exports.BETA_THEMES = new Set(["glass"]);
/** The Beta badge shown after a theme's name (picker and account menu). */
const betaBadge = (id) => (exports.BETA_THEMES.has(id) ? ' <span class="theme-beta">Beta</span>' : "");
exports.betaBadge = betaBadge;
/**
 * Header theme picker, shared by the site and the dashboard. A native
 * <details> menu; site.js applies the choice and keeps aria-pressed in sync.
 */
function themePicker() {
    const options = exports.THEME_OPTIONS.map(([id, label]) => `<button class="theme-opt" type="button" data-set-theme="${id}" aria-pressed="false"><span class="theme-swatch" data-swatch="${id}" aria-hidden="true"></span>${label}${(0, exports.betaBadge)(id)}</button>`).join("\n          ");
    return `<details class="theme-picker">
        <summary class="icon-btn theme-toggle" aria-label="Choose theme" title="Theme">
          ${exports.sunIcon}${exports.moonIcon}${exports.systemIcon}${exports.steelIcon}${exports.glassIcon}
        </summary>
        <div class="theme-menu" role="group" aria-label="Theme">
          <p class="theme-menu-title" aria-hidden="true">Theme</p>
          ${options}
        </div>
      </details>`;
}
exports.menuIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>`;
function layout(o) {
    const origin = (0, links_1.siteBaseUrl)();
    const canonical = esc(origin ? `${origin}${o.path}` : o.path);
    const ogImage = origin && o.ogImage ? `${origin}${o.ogImage}` : o.ogImage;
    const title = esc(o.title);
    const description = esc(o.description);
    const inviteUrl = safeUrl(o.inviteUrl);
    const supportUrl = safeUrl(o.supportUrl || exports.SUPPORT_SERVER_INVITE);
    const v = o.assetVersion ? `?v=${encodeURIComponent(o.assetVersion)}` : "";
    const navItems = exports.NAV.map((l) => {
        const cur = activeFor(o.current, l.href);
        return `<li><a class="nav-link" href="${l.href}"${cur ? ` aria-current="${cur}"` : ""}>${l.label}</a></li>`;
    }).join("\n        ");
    const year = new Date().getFullYear();
    const siteNav = `<nav class="nav" aria-label="Main">
  <div class="wrap nav-inner">
    <a class="brand" href="/" aria-label="Aegis home">
      <span class="brand-mark" aria-hidden="true">A</span>
      <span>Aegis</span>
    </a>
    <ul class="nav-links" id="nav-links">
        ${navItems}
        <li class="nav-mobile-cta"><a class="btn block" href="${inviteUrl}">Add to Discord</a></li>
        <li class="nav-mobile-cta"><a class="btn ghost block" href="/dashboard">Open dashboard</a></li>
    </ul>
    <div class="nav-actions">
      ${themePicker()}
      <button class="icon-btn site-search-trigger" type="button" aria-label="Search pages and commands (Ctrl K)" aria-haspopup="dialog" aria-controls="site-search-dialog" title="Search (Ctrl K)">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <kbd>Ctrl K</kbd>
      </button>
      <a class="btn ghost sm nav-dash" href="/dashboard">Open dashboard</a>
      <a class="btn sm" href="${inviteUrl}">Add to Discord</a>
      <button class="icon-btn nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-links">
        ${exports.menuIcon}
      </button>
    </div>
  </div>
</nav>`;
    const siteFooter = `<footer class="site">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/">
          <span class="brand-mark" aria-hidden="true">A</span>
          <span>Aegis</span>
        </a>
        <p>A free Discord bot that helps you keep your server safe and friendly.</p>
        <p class="footer-meta"><a href="/changelog#v${esc(o.version)}">Version ${esc(o.version)}</a> · <a href="/changelog.xml">Get updates by RSS</a></p>
      </div>
      <div class="footer-col">
        <h2 class="footer-title">Use Aegis</h2>
        <ul>
          <li><a href="${inviteUrl}">Add to Discord</a></li>
          <li><a href="/dashboard">Open dashboard</a></li>
          <li><a href="/features">Features</a></li>
          <li><a href="/commands">Commands</a></li>
          <li><a href="/pricing">Pricing</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2 class="footer-title">Get help</h2>
        <ul>
          <li><a href="/docs">Guides</a></li>
          <li><a href="/troubleshooting">Fix a problem</a></li>
          <li><a href="/status">Is Aegis working?</a></li>
          <li><a href="${supportUrl}" rel="noopener noreferrer">Support server</a></li>
          <li><a href="${exports.REPO_URL}/issues" rel="noopener noreferrer">Report a bug</a></li>
        </ul>
      </div>
      <div class="footer-col">
        <h2 class="footer-title">About</h2>
        <ul>
          <li><a href="/changelog">What's new</a></li>
          <li><a href="/dashboard/changelog">Dashboard updates</a></li>
          <li><a href="/roadmap">What's next</a></li>
          <li><a href="/why">Why Aegis</a></li>
          <li><a href="/privacy">Privacy Policy</a></li>
          <li><a href="/terms">Terms of Service</a></li>
          <li><a href="/security">Security</a></li>
          <li><a href="/refunds">Refund Policy</a></li>
        </ul>
      </div>
    </div>
    <div class="footer-bottom">
      <div>&copy; ${year} Aegis. Not made by or connected to Discord Inc.</div>
      <nav aria-label="Footer">
        <a class="back-to-top" href="#main">Back to top ↑</a>
        <a href="${exports.REPO_URL}" rel="noopener noreferrer">Source on GitHub</a>
        <a href="/api/stats">API</a>
      </nav>
    </div>
  </div>
</footer>`;
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${title}</title>
<meta name="description" content="${description}">
${o.omitCanonical ? "" : `<link rel="canonical" href="${canonical}">`}
${o.noindex ? '<meta name="robots" content="noindex, follow">' : '<meta name="robots" content="index, follow">'}
<meta name="theme-color" content="#fbfaf8">
<meta name="color-scheme" content="light dark">

<meta property="og:type" content="website">
<meta property="og:site_name" content="Aegis">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Aegis: a moderation bot for Discord">` : ""}
<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">` : ""}

<link rel="icon" href="/assets/favicon.svg${v}" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/favicon.svg${v}">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/atom+xml" title="Aegis changelog" href="/changelog.xml">

<link rel="stylesheet" href="/assets/site.css${v}">
<script src="/assets/theme-init.js${v}"></script>
${o.headExtra || ""}
</head>
<body${o.app ? ' class="app-body"' : ""}>
<a class="skip-link" href="#main">Skip to content</a>

${o.app ? "" : siteNav}

<div class="site-search" id="site-search-dialog" role="dialog" aria-modal="true" aria-labelledby="site-search-title" hidden>
  <div class="site-search-backdrop" data-site-search-close></div>
  <section class="site-search-panel" role="document">
    <div class="site-search-head">
      <label id="site-search-title" for="site-search-input">Search Aegis</label>
      <button class="icon-btn" type="button" data-site-search-close aria-label="Close search">×</button>
    </div>
    <div class="site-search-input-wrap">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
      <input id="site-search-input" type="search" autocomplete="off" placeholder="ban, automod, tickets…" aria-describedby="site-search-help">
      <kbd>Esc</kbd>
    </div>
    <p class="site-search-help" id="site-search-help">Type two characters or more. ↑/↓ to move, Enter to open, Esc to close.</p>
    <div class="site-search-results" id="site-search-results" role="listbox" aria-live="polite"></div>
  </section>
</div>

<div id="toast-container"></div>

${o.app ? o.body : `<main id="main">\n${o.body}\n</main>`}

${o.app ? "" : siteFooter}

<script src="/assets/site.js${v}" defer></script>
${o.scripts || ""}
</body>
</html>`;
}
