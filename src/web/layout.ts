import { siteBaseUrl } from "../config/links";

export interface NavLink {
  label: string;
  href: string;
}

export interface LayoutOptions {
  title: string;
  description: string;
  path: string;
  body: string;
  /** Current path, used to mark the active nav item. */
  current?: string;
  inviteUrl: string;
  supportUrl: string;
  version: string;
  /** Path to the generated SVG logo, used as the social preview image. */
  ogImage?: string;
  noindex?: boolean;
  /** Drop the canonical link (used for error pages). */
  omitCanonical?: boolean;
  /** Extra tags injected before </head>. */
  headExtra?: string;
  /** Script tags injected before </body>. */
  scripts?: string;
  /** Appended to stylesheet and script URLs to bust caches on deploy. */
  assetVersion?: string;
  /**
   * App pages (the signed-in dashboard): the page brings its own header,
   * sidebar, <main> landmark and footer, so the marketing nav, the site
   * footer and the <main> wrapper are left out. The skip link and the site
   * search dialog stay.
   */
  app?: boolean;
  /** Already-escaped notice shown under the site header (the status banner). */
  banner?: string;
}

/** Public source repository (readable by anyone; proprietary licence, not open source). */
export const REPO_URL = "https://github.com/watispro1/aegis-discord-bot";

/** GitHub's editor for the guides page source: a small fix there becomes a pull request. */
export const DOCS_EDIT_URL = `${REPO_URL}/edit/main/src/web/pages/docs.ts`;

/** The open-source (MIT) plugin framework Thalor is built on. */
export const FRAMEWORK_URL = "https://github.com/watispro1/djs-plugin";

/** The framework's documentation website (GitHub Pages). */
export const FRAMEWORK_SITE_URL = "https://watispro1.github.io/djs-plugin/";

/** Public support server, used when SUPPORT_SERVER_URL is not set. */
export const SUPPORT_SERVER_INVITE = "https://discord.gg/kyRXD5S89N";

export interface NavMenuItem {
  label: string;
  href: string;
  external?: boolean;
}

export interface NavGroup {
  label: string;
  items: NavMenuItem[];
}

/** Top navigation: Features, Commands, Docs, Pricing, plus the Help and Updates menus. Legal pages live in the footer. */
export const NAV: NavLink[] = [
  { label: "Features", href: "/features" },
  { label: "Commands", href: "/commands" },
  { label: "Docs", href: "/docs" },
  { label: "Pricing", href: "/pricing" },
];

export function navGroups(supportUrl: string): NavGroup[] {
  return [
    {
      label: "Help",
      items: [
        { label: "Fix a problem", href: "/troubleshooting" },
        { label: "Status", href: "/status" },
        { label: "Vote for Thalor", href: "/vote" },
        { label: "Support server guide", href: "/support" },
        { label: "Why Thalor", href: "/why" },
        { label: "Join the support server", href: supportUrl, external: true },
      ],
    },
    {
      label: "Updates",
      items: [
        { label: "What's new", href: "/changelog" },
        { label: "Dashboard updates", href: "/dashboard/changelog" },
        { label: "Website updates", href: "/changelog/website" },
        { label: "Framework updates", href: "/changelog/framework" },
        { label: "Framework website", href: FRAMEWORK_SITE_URL, external: true },
        { label: "What's next", href: "/roadmap" },
      ],
    },
  ];
}

function esc(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Only allow same-site or http(s) URLs to be emitted into markup. */
function safeUrl(url: string): string {
  const value = (url ?? "").trim();
  if (value === "" || value === "#") return "#";
  if (value.startsWith("/")) return esc(value);
  if (/^https?:\/\//i.test(value)) return esc(value);
  return "#";
}

function activeFor(current: string | undefined, href: string): string | null {
  if (!current) return null;
  if (href === "/") return current === "/" ? "page" : null;
  return current === href || current.startsWith(href + "/") ? "page" : null;
}

export const sunIcon = `<svg class="icon-sun" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M6.3 17.7l-1.4 1.4M19.1 4.9l-1.4 1.4"/></svg>`;
export const moonIcon = `<svg class="icon-moon" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`;
export const systemIcon = `<svg class="icon-system" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>`;
export const steelIcon = `<svg class="icon-steel" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 0 0 18z" fill="currentColor"/></svg>`;
export const glassIcon = `<svg class="icon-glass" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="13" height="13" rx="2"/><rect x="8" y="8" width="13" height="13" rx="2"/></svg>`;

/** Picker options: [setting, label]. "system" follows the OS light/dark preference. */
export const THEME_OPTIONS: ReadonlyArray<readonly [string, string]> = [
  ["system", "System"],
  ["light", "Light"],
  ["dark", "Dark"],
  ["steel", "Steel &amp; Ink"],
  ["glass", "Glass"],
];

/** Themes still in beta: the picker marks them with a small Beta badge. */
export const BETA_THEMES: ReadonlySet<string> = new Set(["glass"]);

/** The Beta badge shown after a theme's name (picker and account menu). */
export const betaBadge = (id: string): string => (BETA_THEMES.has(id) ? ' <span class="theme-beta">Beta</span>' : "");

/**
 * Header theme picker, shared by the site and the dashboard. A native
 * <details> menu; site.js applies the choice and keeps aria-pressed in sync.
 */
export function themePicker(): string {
  const modeIds = new Set(["system", "light", "dark"]);
  const renderOpt = ([id, label]: readonly [string, string]) =>
    `<button class="theme-opt" type="button" data-set-theme="${id}" aria-pressed="false"><span class="theme-swatch" data-swatch="${id}" aria-hidden="true"></span>${label}${betaBadge(id)}</button>`;
  const modeOptions = THEME_OPTIONS.filter(([id]) => modeIds.has(id)).map(renderOpt).join("\n          ");
  const styleOptions = THEME_OPTIONS.filter(([id]) => !modeIds.has(id)).map(renderOpt).join("\n          ");
  return `<details class="theme-picker">
        <summary class="icon-btn theme-toggle" aria-label="Choose theme" title="Theme">
          ${sunIcon}${moonIcon}${systemIcon}${steelIcon}${glassIcon}
        </summary>
        <div class="theme-menu" role="group" aria-label="Theme">
          <p class="theme-menu-title" aria-hidden="true">Mode</p>
          ${modeOptions}
          <p class="theme-menu-title" aria-hidden="true">Style</p>
          ${styleOptions}
        </div>
      </details>`;
}
export const menuIcon = `<svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M3 6h18M3 12h18M3 18h18"/></svg>`;

export function layout(o: LayoutOptions): string {
  const origin = siteBaseUrl();
  const canonical = esc(origin ? `${origin}${o.path}` : o.path);
  const ogImage = origin && o.ogImage ? `${origin}${o.ogImage}` : o.ogImage;
  const title = esc(o.title);
  const description = esc(o.description);
  const inviteUrl = safeUrl(o.inviteUrl);
  const supportUrl = safeUrl(o.supportUrl || SUPPORT_SERVER_INVITE);
  const v = o.assetVersion ? `?v=${encodeURIComponent(o.assetVersion)}` : "";

  const navItems = NAV.map((l) => {
    const cur = activeFor(o.current, l.href);
    return `<li><a class="nav-link" href="${l.href}"${cur ? ` aria-current="${cur}"` : ""}>${l.label}</a></li>`;
  }).join("\n        ");

  const menuItems = navGroups(supportUrl).map((g) => {
    const hasCurrent = g.items.some((it) => !it.external && activeFor(o.current, it.href) === "page");
    const links = g.items.map((it) => {
      const cur = !it.external ? activeFor(o.current, it.href) : null;
      const href = it.external ? safeUrl(it.href) : it.href;
      const rel = it.external ? ' rel="noopener noreferrer"' : "";
      return `<a class="nav-dropdown-link" href="${href}"${rel}${cur ? ` aria-current="${cur}"` : ""}>${it.label}</a>`;
    }).join("\n            ");
    return `<li class="nav-group-item">
          <details class="nav-dropdown"${hasCurrent ? ' data-has-current="true"' : ""}>
            <summary class="nav-link nav-dropdown-toggle">${g.label}<svg class="nav-caret" width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5l3 3 3-3"/></svg></summary>
            <div class="nav-dropdown-menu">
              ${links}
            </div>
          </details>
        </li>`;
  }).join("\n        ");

  const year = new Date().getFullYear();
  /* Footer link that says which page you are on (exact match only, so "/dashboard" is not current on its changelog). */
  const flink = (href: string, label: string) =>
    `<li><a href="${href}"${o.current === href ? ' aria-current="page"' : ""}>${label}</a></li>`;
  const brand = `<span class="brand-mark" aria-hidden="true">T</span><span>Thalor</span>`;

  const siteNav = `<header class="site-header">
<nav class="nav" aria-label="Main">
  <div class="wrap nav-inner">
    <a class="brand" href="/" aria-label="Thalor home">${brand}</a>
    <ul class="nav-links" id="nav-links">
        ${navItems}
        ${menuItems}
        <li class="nav-mobile-cta"><a class="btn block" href="${inviteUrl}">Add to Discord</a></li>
        <li class="nav-mobile-cta"><a class="btn ghost block" href="/dashboard">Open dashboard</a></li>
        <li class="nav-mobile-cta"><a class="btn ghost block" href="${supportUrl}" rel="noopener noreferrer">Join the support server</a></li>
    </ul>
    <div class="nav-actions">
      <button class="icon-btn site-search-trigger" type="button" aria-label="Search pages and commands (Ctrl K)" aria-haspopup="dialog" aria-controls="site-search-dialog" aria-keyshortcuts="Control+K Meta+K" title="Search (Ctrl K)">
        <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
        <kbd>Ctrl K</kbd>
      </button>
      ${themePicker()}
      <a class="btn ghost sm nav-dash" href="/dashboard">Dashboard</a>
      <a class="btn sm" href="${inviteUrl}">Add to Discord</a>
      <button class="icon-btn nav-toggle" type="button" aria-label="Open menu" aria-expanded="false" aria-controls="nav-links">
        ${menuIcon}
      </button>
    </div>
  </div>
</nav>
</header>`;

  const siteFooter = `<footer class="site">
  <div class="wrap">
    <div class="footer-grid">
      <div class="footer-brand">
        <a class="brand" href="/" aria-label="Thalor home">${brand}</a>
        <p>A free Discord moderation bot that keeps your server safe and friendly, and shows its work.</p>
        <div class="btn-row footer-cta">
          <a class="btn sm" href="${inviteUrl}">Add to Discord</a>
          <a class="btn ghost sm" href="${supportUrl}" rel="noopener noreferrer">Support server</a>
        </div>
        <p class="footer-meta"><a href="/changelog#v${esc(o.version)}">Version ${esc(o.version)}</a> · <a href="/changelog.xml">RSS feed</a> · <a href="/status">Status</a></p>
      </div>
      <nav class="footer-col" aria-labelledby="footer-product">
        <h2 class="footer-title" id="footer-product">Product</h2>
        <ul>
          ${flink("/features", "Features")}
          ${flink("/commands", "Commands")}
          ${flink("/pricing", "Pricing")}
          ${flink("/premium", "Thalor Premium")}
          ${flink("/dashboard", "Dashboard")}
          ${flink("/why", "Why Thalor")}
        </ul>
      </nav>
      <nav class="footer-col" aria-labelledby="footer-help">
        <h2 class="footer-title" id="footer-help">Help</h2>
        <ul>
          ${flink("/docs", "Guides")}
          ${flink("/troubleshooting", "Fix a problem")}
          ${flink("/status", "Is Thalor working?")}
          ${flink("/support", "Support server guide")}
          ${flink("/security", "Report a security issue")}
        </ul>
      </nav>
      <nav class="footer-col" aria-labelledby="footer-updates">
        <h2 class="footer-title" id="footer-updates">Updates</h2>
        <ul>
          ${flink("/changelog", "What's new")}
          ${flink("/changelog/archive", "Release archive")}
          ${flink("/dashboard/changelog", "Dashboard updates")}
          ${flink("/changelog/website", "Website updates")}
          ${flink("/changelog/framework", "Framework updates")}
          ${flink("/roadmap", "What's next")}
        </ul>
      </nav>
      <nav class="footer-col" aria-labelledby="footer-legal">
        <h2 class="footer-title" id="footer-legal">Legal</h2>
        <ul>
          ${flink("/terms", "Terms of Service")}
          ${flink("/privacy", "Privacy Policy")}
          ${flink("/refunds", "Refund Policy")}
        </ul>
      </nav>
    </div>
    <div class="footer-bottom">
      <p>&copy; ${year} Thalor. Not made by or connected to Discord Inc.</p>
      <nav aria-label="Source and framework">
        <a href="${REPO_URL}" rel="noopener noreferrer">Thalor source on GitHub</a>
        <a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a>
        <a href="${FRAMEWORK_URL}" rel="noopener noreferrer">Framework on GitHub</a>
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
<meta property="og:site_name" content="Thalor">
<meta property="og:locale" content="en_US">
<meta property="og:title" content="${title}">
<meta property="og:description" content="${description}">
<meta property="og:url" content="${canonical}">
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">
${/\.png(?:$|\?)/.test(ogImage) ? '<meta property="og:image:type" content="image/png">\n' : ""}<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="Thalor: a moderation bot for Discord">` : ""}
<meta name="twitter:card" content="${ogImage ? "summary_large_image" : "summary"}">
<meta name="twitter:title" content="${title}">
<meta name="twitter:description" content="${description}">
${ogImage ? `<meta name="twitter:image" content="${esc(ogImage)}">
<meta name="twitter:image:alt" content="Thalor: a moderation bot for Discord">` : ""}

<link rel="icon" href="/assets/favicon.svg${v}" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/favicon.svg${v}">
<link rel="manifest" href="/manifest.webmanifest">
<link rel="alternate" type="application/atom+xml" title="Thalor changelog" href="/changelog.xml">

<link rel="stylesheet" href="/assets/site.css${v}">
${o.app ? "" : `<link rel="stylesheet" href="/assets/site-v2.css${v}">`}
<script src="/assets/theme-init.js${v}"></script>
${o.headExtra || ""}
</head>
<body class="${o.app ? "app-body" : "site-body"}">
<a class="skip-link" href="#main">Skip to content</a>

${o.app ? "" : siteNav}
${o.app ? "" : (o.banner ?? "")}

<div class="site-search" id="site-search-dialog" role="dialog" aria-modal="true" aria-labelledby="site-search-title" hidden>
  <div class="site-search-backdrop" data-site-search-close></div>
  <section class="site-search-panel" role="document">
    <div class="site-search-head">
      <label id="site-search-title" for="site-search-input">Search Thalor</label>
      <button class="icon-btn" type="button" data-site-search-close aria-label="Close search">×</button>
    </div>
    <div class="site-search-input-wrap">
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-4-4"/></svg>
      <input id="site-search-input" type="search" autocomplete="off" spellcheck="false" placeholder="ban, automod, tickets…" aria-describedby="site-search-help" role="combobox" aria-expanded="true" aria-controls="site-search-results" aria-autocomplete="list">
      <kbd>Esc</kbd>
    </div>
    <p class="site-search-help" id="site-search-help">Type two characters or more. ↑/↓ to move, Enter to open (Ctrl+Enter in a new tab), Esc to close.</p>
    <div class="site-search-results" id="site-search-results" role="listbox" aria-label="Search results"></div>
    <p class="visually-hidden" id="site-search-status" role="status" aria-live="polite"></p>
  </section>
</div>

<div id="toast-container"></div>

${o.app ? o.body : `<main id="main" tabindex="-1">\n${o.body}\n</main>`}

${o.app ? "" : siteFooter}

<script src="/assets/site.js${v}" defer></script>
${o.scripts || ""}
</body>
</html>`;
}
