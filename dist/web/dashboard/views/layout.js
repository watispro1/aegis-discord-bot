"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PREMIUM_NAV_ITEM = exports.PAGE_LEADS = exports.MODULE_NAV = void 0;
exports.serverSwitcher = serverSwitcher;
exports.memberLabel = memberLabel;
exports.shell = shell;
exports.csrfField = csrfField;
exports.head = head;
exports.guildNav = guildNav;
exports.moduleStatus = moduleStatus;
exports.notice = notice;
exports.fmtDate = fmtDate;
exports.relTime = relTime;
exports.copyId = copyId;
exports.relTimeOr = relTimeOr;
exports.personId = personId;
exports.idCode = idCode;
exports.person = person;
exports.emptyState = emptyState;
const layout_1 = require("../../layout");
const icons_1 = require("./icons");
const appChrome_1 = require("./appChrome");
const pages_1 = require("../../pages");
const version_1 = require("../../../version");
const notices_1 = require("./notices");
const cdn_1 = require("../cdn");
const premiumAlpha_1 = require("../../../config/premiumAlpha");
const premium_1 = require("../../../config/premium");
const economyBeta_1 = require("../../../services/economyBeta");
/**
 * The sidebar, grouped by the job people come to do: Overview, Moderation,
 * Automation, Community, Premium and Settings. Hrefs are relative to
 * /dashboard/:guildId. Premium is added by sidebar() only where it is offered.
 */
exports.MODULE_NAV = [
    { group: "Overview", items: [
            { key: "overview", label: "Overview", href: "", icon: "◎" },
            { key: "activity", label: "Activity", href: "/activity", icon: "⟲" },
            { key: "analytics", label: "Analytics", href: "/analytics", icon: "▥" },
        ] },
    { group: "Moderation", items: [
            { key: "cases", label: "Cases", href: "/cases", icon: "▤" },
            { key: "appeals", label: "Appeals", href: "/appeals", icon: "✉" },
            { key: "members", label: "Members", href: "/members", icon: "☻" },
            { key: "moderation", label: "Escalation", href: "/settings/escalation", icon: "⚖" },
            { key: "incident", label: "Incident Mode", href: "/incident", icon: "⚠" },
            { key: "trust", label: "Trust Score", href: "/trust", icon: "◈" },
            { key: "modmail", label: "ModMail", href: "/modmail", icon: "✆" },
            { key: "watchlist", label: "Ghost Watch", href: "/watchlist", icon: "◉" },
            { key: "digest", label: "Staff digest", href: "/digest", icon: "☰" },
        ] },
    { group: "Automation", items: [
            { key: "automod", label: "Automod", href: "/settings/automod", icon: "⛨" },
            { key: "autoresponders", label: "Autoresponders", href: "/autoresponders", icon: "↩" },
            { key: "automations", label: "Scheduled messages", href: "/automations", icon: "◷" },
            { key: "announce", label: "Announcements", href: "/announce", icon: "✺" },
        ] },
    { group: "Community", items: [
            { key: "welcome", label: "Welcome & Goodbye", href: "/settings/welcome", icon: "☺" },
            { key: "verification", label: "Verification", href: "/settings/verification", icon: "✓" },
            { key: "panels", label: "Role panels", href: "/panels", icon: "▦" },
            { key: "tickets", label: "Tickets", href: "/settings/tickets", icon: "✎" },
            { key: "suggestions", label: "Suggestions", href: "/suggestions", icon: "?" },
            { key: "giveaways", label: "Giveaways", href: "/giveaways", icon: "✦" },
            { key: "polls", label: "Polls", href: "/polls", icon: "▮" },
            { key: "starboard", label: "Starboard", href: "/settings/starboard", icon: "★" },
            { key: "economy", label: "Economy", href: "/economy", icon: "¤", tag: economyBeta_1.ECONOMY_BETA_LABEL },
        ] },
    { group: "Settings", items: [
            { key: "settings", label: "All settings", href: "/settings", icon: "⚙" },
            { key: "logging", label: "Logging", href: "/settings/logging", icon: "≡" },
            { key: "tools", label: "Modules & backup", href: "/tools", icon: "⇄" },
        ] },
];
/** One-line descriptions shown under each page title, keyed like the sidebar. */
exports.PAGE_LEADS = {
    moderation: "How warnings add up: automatic timeouts, kicks or bans at the counts you choose, and when warnings expire.",
    automod: "Rules that catch spam, bad words, links, invites, caps and mention floods, plus Discord's own AutoMod rules.",
    logging: "Where Aegis records moderation actions and server events. Each event type can have its own channel.",
    welcome: "Greet new members in a channel or by DM, give them a role, and say goodbye when they leave.",
    tickets: "Private support channels members open with a button. Set auto-close and where transcripts go.",
    verification: "Make new members press a button (or pass a check) before they can see the server.",
    starboard: "Repost messages that collect enough stars in a highlights channel.",
};
function initial(name) {
    const ch = Array.from(name.trim())[0] ?? "?";
    return (0, pages_1.escapeHtml)(ch.toUpperCase());
}
/** A server icon or avatar from Discord's CDN (the only image host the CSP allows), else the initial. */
function iconOrInitial(url, name, cls) {
    return (0, cdn_1.isDiscordCdnUrl)(url)
        ? `<img class="${cls} has-img" src="${(0, pages_1.escapeHtml)(url)}" alt="" width="32" height="32" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
        : `<span class="${cls}" aria-hidden="true">${initial(name)}</span>`;
}
function serverSwitcher(ctx, cls = "switcher", meta = "") {
    const g = ctx.guild;
    const others = (ctx.servers ?? []).filter(s => s.id !== g.id).slice(0, 50);
    const idBase = cls.split(" ")[0];
    return `<details class="${cls}" data-menu>
      <summary class="switcher-current" aria-label="Switch server, current: ${(0, pages_1.escapeHtml)(g.name)}">
        ${iconOrInitial(g.iconUrl, g.name, "g-icon")}
        ${meta ? `<span class="g-text"><span class="g-name">${(0, pages_1.escapeHtml)(g.name)}</span><span class="g-meta">${meta}</span></span>` : `<span class="g-name">${(0, pages_1.escapeHtml)(g.name)}</span>`}
        <span class="caret" aria-hidden="true">▾</span>
      </summary>
      <ul class="switcher-list" data-switcher-list>
        ${others.length > 6 ? `<li class="switcher-filter" data-js-only><label class="visually-hidden" for="${idBase}-q">Find a server</label><input type="search" id="${idBase}-q" data-switcher-filter placeholder="Find a server…" autocomplete="off"></li>` : ""}
        ${others.length ? `<li class="switcher-heading" aria-hidden="true">Switch to</li>` : ""}
        ${others.map(s => `<li><a href="/dashboard/${(0, pages_1.escapeHtml)(s.id)}">${iconOrInitial(s.iconUrl, s.name, "g-icon sm")}${(0, pages_1.escapeHtml)(s.name)}</a></li>`).join("")}
        <li class="switcher-all"><a href="/dashboard">All servers</a></li>
      </ul>
    </details>`;
}
/** "1,284 members" for the sidebar and overview header. */
function memberLabel(n) {
    const v = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
    return `${v.toLocaleString("en-US")} member${v === 1 ? "" : "s"}`;
}
/** The Premium group's one page, shown while Premium is in Alpha, when it is sold on Discord, or when Stripe is configured for earlier website subscribers. */
exports.PREMIUM_NAV_ITEM = { key: "premium", label: "Premium", href: "/premium", icon: "✦" };
function sidebar(ctx, active) {
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}`;
    const alpha = (0, premiumAlpha_1.isPremiumAlpha)();
    // Premium gets its own group, before Settings, only where it is offered.
    const nav = (0, premiumAlpha_1.premiumDashboardEnabled)()
        ? [...exports.MODULE_NAV.slice(0, -1), { group: "Premium", items: [exports.PREMIUM_NAV_ITEM] }, ...exports.MODULE_NAV.slice(-1)]
        : exports.MODULE_NAV;
    const groups = nav.map(grp => {
        const hasActive = grp.items.some(i => i.key === active);
        const tag = grp.group === "Premium" && alpha ? ` <span class="theme-beta" data-premium-alpha>${premiumAlpha_1.PREMIUM_ALPHA_LABEL}</span>` : "";
        return `<li class="nav-group"><details class="nav-group-details" open data-nav-group="${(0, pages_1.escapeHtml)(grp.group)}"${hasActive ? ' data-active-group=""' : ""}>
      <summary class="nav-group-title"><span>${(0, pages_1.escapeHtml)(grp.group)}${tag}</span><span class="nav-caret" aria-hidden="true">▾</span></summary>
      <ul class="nav-group-items">
        ${grp.items.map(i => `<li data-nav-item><a class="side-link" data-nav-key="${(0, pages_1.escapeHtml)(i.key)}" title="${(0, pages_1.escapeHtml)(i.label)}" href="${base}${i.href}"${i.key === active ? ' aria-current="page"' : ""}><span class="side-icon" aria-hidden="true">${(0, icons_1.icon)(i.key)}</span>${(0, pages_1.escapeHtml)(i.label)}${i.tag ? ` <span class="theme-beta" data-nav-tag>${(0, pages_1.escapeHtml)(i.tag)}</span>` : ""}</a></li>`).join("")}
      </ul>
    </details></li>`;
    }).join("");
    const meta = `${(0, pages_1.escapeHtml)(memberLabel(g.memberCount))}${ctx.premium ? ` · <span class="premium-badge">${(0, pages_1.escapeHtml)(premium_1.PREMIUM_BADGE)}</span>` : ""}`;
    return `<aside class="app-side" id="dash-sidebar" data-drawer aria-label="Server menu">
    <div class="side-head">
      <a class="side-logo" href="/dashboard" title="All servers"><span class="brand-mark" aria-hidden="true">A</span><span class="side-logo-text">Aegis<span class="side-logo-tag">Dashboard</span></span></a>
      <button class="drawer-close" type="button" data-drawer-close aria-label="Close menu">${(0, icons_1.icon)("close")}</button>
    </div>
    <div class="side-server">
      <a class="side-brand" href="${base}" title="${(0, pages_1.escapeHtml)(g.name)} overview">${iconOrInitial(g.iconUrl, g.name, "g-icon")}<span class="side-brand-text"><span class="side-brand-name">${(0, pages_1.escapeHtml)(g.name)}</span><span class="side-brand-meta">${meta}</span></span></a>
    </div>
    <div class="side-filter" data-js-only>
      <label class="visually-hidden" for="side-filter-q">Filter the menu</label>
      <input type="search" id="side-filter-q" class="side-filter-input" data-nav-filter placeholder="Filter menu…" autocomplete="off" aria-controls="dash-side-nav">
      <p class="side-filter-empty faint" data-nav-filter-empty hidden>No page matches.</p>
    </div>
    <nav class="side-scroll" aria-label="Modules"><ul class="side-nav" id="dash-side-nav">${groups}</ul></nav>
    <div class="side-foot">
      <a class="side-foot-link" href="/docs">Docs</a>
      <a class="side-foot-link" href="/status">Status</a>
      <a class="side-foot-link" href="/dashboard/changelog">v${(0, pages_1.escapeHtml)(version_1.DASHBOARD_VERSION)}</a>
    </div>
  </aside>
  <div class="drawer-backdrop" data-drawer-close aria-hidden="true"></div>`;
}
/* Shell */
/** Placeholder shapes dashboard.js reveals while the next page loads; hidden otherwise. */
const PAGE_SKELETON = `<div class="page-skeleton" data-page-skeleton hidden aria-hidden="true"><span class="skeleton sk-title"></span><span class="skeleton sk-line"></span><span class="skeleton sk-block"></span></div>`;
function shell(cfg, o) {
    const v = cfg.assetVersion ? `?v=${encodeURIComponent(cfg.assetVersion)}` : "";
    const support = cfg.supportUrl && /^https:\/\//.test(cfg.supportUrl) ? ` · <a href="${(0, pages_1.escapeHtml)(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : "";
    const footer = `<p class="muted dash-foot"><span class="dash-foot-v">Dashboard v${(0, pages_1.escapeHtml)(version_1.DASHBOARD_VERSION)}</span>. <a href="/dashboard/changelog">Dashboard changelog</a>: what changed in the dashboard. <span class="dash-foot-links"><a href="/docs">Docs</a> · <a href="/status">Status</a>${support}</span></p>`;
    let body;
    if (o.guild && o.viewer) {
        body = `<div class="app" data-app data-guild="${(0, pages_1.escapeHtml)(o.guild.guild.id)}">
    ${sidebar(o.guild, o.active ?? "overview")}
    <div class="app-main">
      <header class="app-top">
        <button class="btn ghost sm drawer-toggle" type="button" aria-controls="dash-sidebar" aria-expanded="false" data-drawer-toggle>${(0, icons_1.icon)("menu")}<span>Menu</span></button>
        <button class="icon-btn side-collapse" type="button" data-side-collapse aria-controls="dash-sidebar" aria-pressed="false" aria-keyshortcuts="BracketLeft" title="Collapse sidebar ([)">${(0, icons_1.icon)("collapse")}<span class="visually-hidden">Collapse sidebar</span></button>
        <div class="app-top-switcher">${serverSwitcher(o.guild, "top-switcher")}</div>
        <form class="top-search" method="get" action="/dashboard/${(0, pages_1.escapeHtml)(o.guild.guild.id)}/search" role="search">
          <label class="visually-hidden" for="top-q">Search cases and members</label>
          <span class="top-search-icon" aria-hidden="true">${(0, icons_1.icon)("search")}</span>
          <input type="search" id="top-q" name="q" maxlength="64" placeholder="Search cases, members…" autocomplete="off">
        </form>
        <div class="app-top-actions">
          <button class="btn ghost sm palette-btn" type="button" data-palette-open aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="Jump to (Ctrl+K)">${(0, icons_1.icon)("command")}<span class="palette-btn-text">Jump to</span><kbd class="palette-kbd">Ctrl K</kbd></button>
          <button class="icon-btn shortcuts-btn" type="button" data-shortcuts-open aria-haspopup="dialog" aria-keyshortcuts="Shift+Slash" title="Keyboard shortcuts (?)">${(0, icons_1.icon)("keyboard")}<span class="visually-hidden">Keyboard shortcuts</span></button>
          ${(0, layout_1.themePicker)()}
          ${(0, appChrome_1.userMenu)(o.viewer)}
        </div>
      </header>
      <main class="app-content" id="main" tabindex="-1">${PAGE_SKELETON}${o.body}</main>
      <footer class="dash-foot-wrap">${footer}</footer>
    </div>
  </div>${appChrome_1.APP_CHROME}`;
    }
    else {
        const bar = o.viewer
            ? `<div class="dash-bar">
    <span>Signed in as <strong>${(0, pages_1.escapeHtml)(o.viewer.globalName || o.viewer.username)}</strong> <span class="faint">(${(0, pages_1.escapeHtml)(o.viewer.username)})</span></span>
    <form method="post" action="/dashboard/logout">
      ${csrfField(o.viewer)}
      <button class="btn ghost sm" type="submit">Log out</button>
    </form>
  </div>`
            : "";
        body = `<div class="wrap">${bar}${o.body}
  ${footer}</div>${o.viewer ? appChrome_1.APP_CHROME : ""}`;
    }
    return (0, layout_1.layout)({
        title: `${o.title} | Aegis dashboard`,
        description: "Manage Aegis for your Discord server: moderation cases and settings.",
        path: o.path,
        current: "/dashboard",
        body,
        inviteUrl: cfg.inviteUrl,
        supportUrl: cfg.supportUrl,
        version: cfg.version,
        ogImage: "/assets/og.png",
        noindex: true,
        omitCanonical: true,
        assetVersion: cfg.assetVersion,
        app: Boolean(o.guild && o.viewer),
        scripts: o.scripts === false ? "" : `<script src="/assets/dashboard.js${v}" defer></script>${o.extraScripts ?? ""}`,
    });
}
function csrfField(viewer) {
    return `<input type="hidden" name="_csrf" value="${(0, pages_1.escapeHtml)(viewer.csrf)}">`;
}
function head(title, lead, crumbs = [], o = {}) {
    const trail = crumbs.length
        ? `<nav class="breadcrumbs" aria-label="Breadcrumb">${crumbs
            .map(([label, href]) => (href ? `<a href="${(0, pages_1.escapeHtml)(href)}">${(0, pages_1.escapeHtml)(label)}</a>` : `<span aria-current="page">${(0, pages_1.escapeHtml)(label)}</span>`))
            .join(`<span class="sep" aria-hidden="true">/</span>`)}</nav>`
        : "";
    // Module pages name their server above the title, like the public pages' eyebrow.
    const eyebrow = o.eyebrow ?? (crumbs.length >= 3 ? crumbs[1][0] : "");
    return `${trail}<header class="page-head dash-head"><div class="dash-head-text">${eyebrow ? `<span class="eyebrow dash-eyebrow">${(0, pages_1.escapeHtml)(eyebrow)}</span>` : ""}<h1>${(0, pages_1.escapeHtml)(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</div>${o.actions ? `<div class="dash-head-actions">${o.actions}</div>` : ""}</header>`;
}
/**
 * Kept for callers from before the sidebar: the sidebar now carries the
 * server's navigation, so this renders nothing.
 */
function guildNav(_guildId, _active) {
    return "";
}
/** Module on/off switch shown at the top of a module page. */
function moduleStatus(on, label = on ? "Enabled" : "Disabled") {
    return `<span class="status-pill ${on ? "on" : "off"}">${(0, pages_1.escapeHtml)(label)}</span>`;
}
function notice(code) {
    const n = code ? notices_1.NOTICES[code] : undefined;
    if (!n)
        return "";
    return `<div class="notice${n.bad ? " bad" : ""}" role="status" data-toast-source${n.bad ? ' data-toast-bad' : ""}><p>${(0, pages_1.escapeHtml)(n.text)}</p></div>`;
}
function fmtDate(d) {
    if (!(d instanceof Date) || Number.isNaN(d.getTime()))
        return "unknown";
    return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}
/**
 * "3 days ago" with the exact UTC time as a tooltip, in a <time> element.
 * `data-rel` lets dashboard.js keep the wording current on a page left open.
 */
function relTime(d, now = Date.now()) {
    if (!(d instanceof Date) || Number.isNaN(d.getTime()))
        return "unknown";
    const diff = now - d.getTime();
    const abs = Math.abs(diff);
    const units = [[31_536_000_000, "year"], [2_592_000_000, "month"], [604_800_000, "week"], [86_400_000, "day"], [3_600_000, "hour"], [60_000, "minute"]];
    let text = "just now";
    for (const [ms, name] of units) {
        if (abs >= ms) {
            const n = Math.floor(abs / ms);
            text = diff >= 0 ? `${n} ${name}${n === 1 ? "" : "s"} ago` : `in ${n} ${name}${n === 1 ? "" : "s"}`;
            break;
        }
    }
    return `<time datetime="${d.toISOString()}" title="${fmtDate(d)}" data-rel>${text}</time>`;
}
/** A small button that copies an ID (dashboard.js); the ID stays selectable without JavaScript. */
function copyId(id, label = "Copy ID") {
    return `<button class="btn sm ghost copy-id" type="button" data-copy="${(0, pages_1.escapeHtml)(id)}" aria-label="${(0, pages_1.escapeHtml)(label)} ${(0, pages_1.escapeHtml)(id)}">${(0, icons_1.icon)("copy")}</button>`;
}
/** relTime for an optional date, with a dash when there is none. */
function relTimeOr(d, fallback = "—") {
    return d instanceof Date && !Number.isNaN(d.getTime()) ? relTime(d) : fallback;
}
/** person() followed by a copy button for the user ID. */
function personId(ctx, id) {
    return `${person(ctx, id)} ${copyId(id, "Copy user ID")}`;
}
/** An ID as inline code with a copy button. */
function idCode(id, label = "Copy ID") {
    return `<code class="inline">${(0, pages_1.escapeHtml)(id)}</code> ${copyId(id, label)}`;
}
function person(ctx, id) {
    const name = ctx.nameOf(id);
    return name ? `${(0, pages_1.escapeHtml)(name)} <span class="faint">${(0, pages_1.escapeHtml)(id)}</span>` : `<code class="inline">${(0, pages_1.escapeHtml)(id)}</code>`;
}
/**
 * A friendly empty state block: icon, a bold title, an explanation (already
 * escaped HTML) and up to two next steps. Every dashboard "nothing here yet"
 * goes through this so they look and read the same.
 */
function emptyState(title, text, action, o = {}) {
    const link = (a, ghost) => `<a class="btn ${ghost ? "ghost " : ""}sm empty-action" href="${(0, pages_1.escapeHtml)(a.href)}">${(0, pages_1.escapeHtml)(a.label)}</a>`;
    const actions = action || o.secondary
        ? `<span class="empty-actions">${action ? link(action, Boolean(o.secondary) === false) : ""}${o.secondary ? link(o.secondary, true) : ""}</span>`
        : "";
    return `<div class="empty-state"><span class="empty-icon" aria-hidden="true">${(0, pages_1.escapeHtml)(o.icon ?? "∅")}</span><div class="empty-body"><strong>${(0, pages_1.escapeHtml)(title)}</strong> ${text}${actions}</div></div>`;
}
