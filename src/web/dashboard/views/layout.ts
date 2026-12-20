import { layout, themePicker } from "../../layout";
import { icon } from "./icons";
import { APP_CHROME, userMenu } from "./appChrome";
import { escapeHtml as esc, type SiteConfig } from "../../pages";
import type { GuildSummary, ViewerRoleLimit } from "../botView";
import { DASHBOARD_VERSION } from "../../../version";
import { noticeFor } from "./notices";
import { isDiscordCdnUrl } from "../cdn";
import { PREMIUM_ALPHA_LABEL, isPremiumAlpha, premiumDashboardEnabled } from "../../../config/premiumAlpha";
import { PREMIUM_BADGE } from "../../../config/premium";
import { ECONOMY_BETA_LABEL } from "../../../services/economyBeta";

export interface Viewer {
  userId: string;
  username: string;
  globalName: string | null;
  csrf: string;
  /** Discord CDN avatar URL, when the user has one. */
  avatarUrl?: string | null;
  /** When this login ends if left alone (ms since epoch), for the expiry warning. */
  sessionEndsAt?: number;
}

/** A server in the switcher: one the viewer can manage and Thalor is in. */
export interface SwitcherServer {
  id: string;
  name: string;
  iconUrl?: string | null;
}

export interface GuildContext {
  guild: GuildSummary;
  viewer: Viewer;
  /** Resolves a user ID to a cached username, if the bot has seen them. */
  nameOf: (userId: string) => string | null;
  /**
   * The viewer's highest role position and the server owner, read live for
   * this request. Role pickers only offer roles below it (owner exempt).
   * Missing means unknown, which fails closed.
   */
  roleLimit?: ViewerRoleLimit;
  /** Other servers for the sidebar switcher (from the login's server list). */
  servers?: SwitcherServer[];
  /** Whether the server has Thalor Premium (for the badge). Missing means no. */
  premium?: boolean;
}

export type GuildSection =
  | "overview" | "settings"
  | "moderation" | "automod" | "cases" | "appeals" | "watchlist" | "logging"
  | "welcome" | "verification" | "panels" | "tickets" | "starboard" | "suggestions" | "giveaways" | "polls"
  | "autoresponders" | "automations" | "announce"
  | "activity" | "incident" | "trust" | "members" | "analytics" | "tools" | "modmail" | "digest" | "economy" | "premium" | "votes" | "modteam";

interface NavItem { key: GuildSection; label: string; href: string; icon: string; tag?: string }

/**
 * The sidebar (dashboard 3.0), grouped by the job people come to do: Home,
 * Moderation, Protection, Community, Messages and Server. Hrefs are relative
 * to /dashboard/:guildId. Premium is added by sidebar() only where it is
 * offered. Every page from before 3.0 is still here; only the grouping moved.
 */
export const MODULE_NAV: ReadonlyArray<{ group: string; items: ReadonlyArray<NavItem> }> = [
  { group: "Home", items: [
    { key: "overview", label: "Overview", href: "", icon: "◎" },
    { key: "activity", label: "Activity", href: "/activity", icon: "⟲" },
    { key: "analytics", label: "Analytics", href: "/analytics", icon: "▥" },
  ] },
  { group: "Moderation", items: [
    { key: "cases", label: "Cases", href: "/cases", icon: "▤" },
    { key: "appeals", label: "Appeals", href: "/appeals", icon: "✉" },
    { key: "members", label: "Members", href: "/members", icon: "☻" },
    { key: "modteam", label: "Mod team", href: "/modteam", icon: "☷" },
    { key: "modmail", label: "ModMail", href: "/modmail", icon: "✆" },
    { key: "digest", label: "Staff digest", href: "/digest", icon: "☰" },
  ] },
  { group: "Protection", items: [
    { key: "automod", label: "Automod", href: "/settings/automod", icon: "⛨" },
    { key: "moderation", label: "Escalation", href: "/settings/escalation", icon: "⚖" },
    { key: "incident", label: "Incident Mode", href: "/incident", icon: "⚠" },
    { key: "trust", label: "Trust Score", href: "/trust", icon: "◈" },
    { key: "watchlist", label: "Ghost Watch", href: "/watchlist", icon: "◉" },
    { key: "verification", label: "Verification", href: "/settings/verification", icon: "✓" },
  ] },
  { group: "Community", items: [
    { key: "welcome", label: "Welcome & Goodbye", href: "/settings/welcome", icon: "☺" },
    { key: "panels", label: "Role panels", href: "/panels", icon: "▦" },
    { key: "tickets", label: "Tickets", href: "/settings/tickets", icon: "✎" },
    { key: "suggestions", label: "Suggestions", href: "/suggestions", icon: "?" },
    { key: "giveaways", label: "Giveaways", href: "/giveaways", icon: "✦" },
    { key: "polls", label: "Polls", href: "/polls", icon: "▮" },
    { key: "starboard", label: "Starboard", href: "/settings/starboard", icon: "★" },
    { key: "economy", label: "Economy", href: "/economy", icon: "¤", tag: ECONOMY_BETA_LABEL },
    { key: "votes", label: "Votes", href: "/votes", icon: "▲" },
  ] },
  { group: "Messages", items: [
    { key: "autoresponders", label: "Autoresponders", href: "/autoresponders", icon: "↩" },
    { key: "automations", label: "Scheduled messages", href: "/automations", icon: "◷" },
    { key: "announce", label: "Announcements", href: "/announce", icon: "✺" },
  ] },
  { group: "Server", items: [
    { key: "settings", label: "All settings", href: "/settings", icon: "⚙" },
    { key: "logging", label: "Logging", href: "/settings/logging", icon: "≡" },
    { key: "tools", label: "Modules & backup", href: "/tools", icon: "⇄" },
  ] },
];

/** One-line descriptions shown under each page title, keyed like the sidebar. */
export const PAGE_LEADS: Partial<Record<GuildSection, string>> = {
  moderation: "How warnings add up: automatic timeouts, kicks or bans at the counts you choose, and when warnings expire.",
  automod: "Rules that catch spam, bad words, links, invites, caps and mention floods, plus Discord's own AutoMod rules.",
  logging: "Where Thalor records moderation actions and server events. Each event type can have its own channel.",
  welcome: "Greet new members in a channel or by DM, give them a role, and say goodbye when they leave.",
  tickets: "Private support channels members open with a button. Set auto-close and where transcripts go.",
  verification: "Make new members press a button (or pass a check) before they can see the server.",
  starboard: "Repost messages that collect enough stars in a highlights channel.",
};

function initial(name: string): string {
  const ch = Array.from(name.trim())[0] ?? "?";
  return esc(ch.toUpperCase());
}

/** A server icon or avatar from Discord's CDN (the only image host the CSP allows), else the initial. */
function iconOrInitial(url: string | null | undefined, name: string, cls: string): string {
  return isDiscordCdnUrl(url)
    ? `<img class="${cls} has-img" src="${esc(url)}" alt="" width="32" height="32" loading="lazy" decoding="async" referrerpolicy="no-referrer">`
    : `<span class="${cls}" aria-hidden="true">${initial(name)}</span>`;
}

export function serverSwitcher(ctx: GuildContext, cls = "switcher", meta = ""): string {
  const g = ctx.guild;
  const others = (ctx.servers ?? []).filter(s => s.id !== g.id).slice(0, 50);
  const idBase = cls.split(" ")[0];
  return `<details class="${cls}" data-menu>
      <summary class="switcher-current" aria-label="Switch server, current: ${esc(g.name)}">
        ${iconOrInitial(g.iconUrl, g.name, "g-icon")}
        ${meta ? `<span class="g-text"><span class="g-name">${esc(g.name)}</span><span class="g-meta">${meta}</span></span>` : `<span class="g-name">${esc(g.name)}</span>`}
        <span class="caret" aria-hidden="true">▾</span>
      </summary>
      <ul class="switcher-list" data-switcher-list>
        ${others.length > 6 ? `<li class="switcher-filter" data-js-only><label class="visually-hidden" for="${idBase}-q">Find a server</label><input type="search" id="${idBase}-q" data-switcher-filter placeholder="Find a server…" autocomplete="off"></li>` : ""}
        ${others.length ? `<li class="switcher-heading" aria-hidden="true">Switch to</li>` : ""}
        ${others.map(s => `<li><a href="/dashboard/${esc(s.id)}">${iconOrInitial(s.iconUrl, s.name, "g-icon sm")}${esc(s.name)}</a></li>`).join("")}
        <li class="switcher-all"><a href="/dashboard">All servers</a></li>
      </ul>
    </details>`;
}

/** "1,284 members" for the sidebar and overview header. */
export function memberLabel(n: number): string {
  const v = Number.isFinite(n) && n > 0 ? Math.round(n) : 0;
  return `${v.toLocaleString("en-US")} member${v === 1 ? "" : "s"}`;
}

/** The Premium group's one page, shown while Premium is in Alpha, or when it is sold in Discord or on the website (Stripe configured). */
export const PREMIUM_NAV_ITEM: NavItem = { key: "premium", label: "Premium", href: "/premium", icon: "✦" };

function sidebar(ctx: GuildContext, active: GuildSection): string {
  const g = ctx.guild;
  const base = `/dashboard/${esc(g.id)}`;
  const alpha = isPremiumAlpha();
  // Premium gets its own group, before Settings, only where it is offered.
  const nav = premiumDashboardEnabled()
    ? [...MODULE_NAV.slice(0, -1), { group: "Premium", items: [PREMIUM_NAV_ITEM] }, ...MODULE_NAV.slice(-1)]
    : MODULE_NAV;
  const groups = nav.map(grp => {
    const hasActive = grp.items.some(i => i.key === active);
    const tag = grp.group === "Premium" && alpha ? ` <span class="theme-beta" data-premium-alpha>${PREMIUM_ALPHA_LABEL}</span>` : "";
    return `<li class="nav-group"><details class="nav-group-details" open data-nav-group="${esc(grp.group)}"${hasActive ? ' data-active-group=""' : ""}>
      <summary class="nav-group-title"><span>${esc(grp.group)}${tag}</span><span class="nav-caret" aria-hidden="true">▾</span></summary>
      <ul class="nav-group-items">
        ${grp.items.map(i => `<li data-nav-item><a class="side-link" data-nav-key="${esc(i.key)}" title="${esc(i.label)}" href="${base}${i.href}"${i.key === active ? ' aria-current="page"' : ""}><span class="side-icon" aria-hidden="true">${icon(i.key)}</span>${esc(i.label)}${i.tag ? ` <span class="theme-beta" data-nav-tag>${esc(i.tag)}</span>` : ""}</a></li>`).join("")}
      </ul>
    </details></li>`;
  }).join("");
  const meta = `${esc(memberLabel(g.memberCount))}${ctx.premium ? ` · <span class="premium-badge">${esc(PREMIUM_BADGE)}</span>` : ""}`;

  return `<aside class="app-side" id="dash-sidebar" data-drawer aria-label="Server menu">
    <div class="side-head">
      <a class="side-logo" href="/dashboard" title="All servers"><span class="brand-mark" aria-hidden="true">A</span><span class="side-logo-text">Thalor<span class="side-logo-tag">Dashboard</span></span></a>
      <button class="drawer-close" type="button" data-drawer-close aria-label="Close menu">${icon("close")}</button>
    </div>
    <div class="side-server">${serverSwitcher(ctx, "switcher side-switcher", meta)}</div>
    <nav class="side-scroll" aria-label="Server pages"><ul class="side-nav" id="dash-side-nav">${groups}</ul></nav>
  </aside>
  <div class="drawer-backdrop" data-drawer-close aria-hidden="true"></div>`;
}

/** Pages the phone bottom bar links to (3.1), relative to /dashboard/:guildId. */
export const BOTTOM_NAV: ReadonlyArray<{ key: GuildSection; label: string; href: string; icon: string; also?: readonly GuildSection[] }> = [
  { key: "overview", label: "Home", href: "", icon: "overview" },
  { key: "cases", label: "Cases", href: "/cases", icon: "cases", also: ["appeals"] },
  { key: "members", label: "Members", href: "/members", icon: "members", also: ["modteam"] },
  { key: "settings", label: "Settings", href: "/settings/search", icon: "settings" },
];

/**
 * The phone bottom bar (shown under 760px by dashboard-plus.css): the four
 * places people go most, plus Menu, which opens the sidebar drawer
 * (dashboard-plus.js). Without JavaScript Menu jumps to the sidebar instead.
 */
export function bottomNav(ctx: GuildContext, active: GuildSection): string {
  const base = `/dashboard/${esc(ctx.guild.id)}`;
  const links = BOTTOM_NAV.map(i => {
    const on = i.key === active || (i.also ?? []).includes(active);
    return `<a href="${base}${i.href}"${on ? ' aria-current="page"' : ""}>${icon(i.icon)}<span>${esc(i.label)}</span></a>`;
  }).join("");
  return `<nav class="bottom-nav" aria-label="Quick navigation">${links}<a href="#dash-sidebar" role="button" aria-controls="dash-sidebar" data-bottom-menu>${icon("menu")}<span>Menu</span></a></nav>`;
}

/* Shell */

/** Placeholder shapes dashboard.js reveals while the next page loads; hidden otherwise. */
const PAGE_SKELETON = `<div class="page-skeleton" data-page-skeleton hidden aria-hidden="true"><span class="skeleton sk-title"></span><span class="skeleton sk-line"></span><span class="skeleton sk-block"></span></div>`;

export function shell(cfg: SiteConfig, o: { title: string; path: string; body: string; viewer?: Viewer; scripts?: boolean; guild?: GuildContext; active?: GuildSection; extraScripts?: string }): string {
  const v = cfg.assetVersion ? `?v=${encodeURIComponent(cfg.assetVersion)}` : "";
  const support = cfg.supportUrl && /^https:\/\//.test(cfg.supportUrl) ? ` · <a href="${esc(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : "";
  const footer = `<p class="muted dash-foot"><span class="dash-foot-v">Dashboard v${esc(DASHBOARD_VERSION)}</span>. <a href="/dashboard/changelog">Dashboard changelog</a>: what changed in the dashboard. <span class="dash-foot-links"><a href="/docs">Docs</a> · <a href="/status">Status</a>${support}</span></p>`;
  let body: string;
  if (o.guild && o.viewer) {
    body = `<div class="app" data-app data-guild="${esc(o.guild.guild.id)}"${sessionAttr(o.viewer)}>
    ${sidebar(o.guild, o.active ?? "overview")}
    <div class="app-main">
      <header class="app-top">
        <button class="btn ghost sm drawer-toggle" type="button" aria-controls="dash-sidebar" aria-expanded="false" data-drawer-toggle>${icon("menu")}<span>Menu</span></button>
        <button class="icon-btn side-collapse" type="button" data-side-collapse aria-controls="dash-sidebar" aria-pressed="false" aria-keyshortcuts="BracketLeft" title="Collapse sidebar ([)">${icon("collapse")}<span class="visually-hidden">Collapse sidebar</span></button>
        <form class="top-search" method="get" action="/dashboard/${esc(o.guild.guild.id)}/search" role="search">
          <label class="visually-hidden" for="top-q">Search cases and members</label>
          <span class="top-search-icon" aria-hidden="true">${icon("search")}</span>
          <input type="search" id="top-q" name="q" maxlength="64" placeholder="Search cases, members…" autocomplete="off">
        </form>
        <div class="app-top-actions">
          <button class="btn ghost sm palette-btn" type="button" data-palette-open aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K" title="Jump to (Ctrl+K)">${icon("command")}<span class="palette-btn-text">Jump to</span><kbd class="palette-kbd">Ctrl K</kbd></button>
          ${themePicker()}
          ${userMenu(o.viewer)}
        </div>
      </header>
      <main class="app-content" id="main" tabindex="-1">${PAGE_SKELETON}${o.body}</main>
      <footer class="dash-foot-wrap">${footer}</footer>
    </div>
    ${bottomNav(o.guild, o.active ?? "overview")}
  </div>${APP_CHROME}`;
  } else {
    const ends = o.viewer ? sessionAttr(o.viewer) : "";
    const bar = o.viewer
      ? `<div class="dash-bar">
    <span>Signed in as <strong>${esc(o.viewer.globalName || o.viewer.username)}</strong> <span class="faint">(${esc(o.viewer.username)})</span></span>
    <form method="post" action="/dashboard/logout">
      ${csrfField(o.viewer)}
      <button class="btn ghost sm" type="submit">Log out</button>
    </form>
  </div>`
      : "";
    body = `<div class="wrap"${ends}>${bar}${o.body}
  ${footer}</div>${o.viewer ? APP_CHROME : ""}`;
  }
  // Every server page's tab names the server, so several open tabs can be told apart.
  const serverName = o.guild?.guild.name;
  const title = serverName && !o.title.includes(serverName) ? `${o.title}, ${serverName}` : o.title;
  return layout({
    title: `${title} | Thalor dashboard`,
    description: "Manage Thalor for your Discord server: moderation cases and settings.",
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
    headExtra: `<link rel="stylesheet" href="/assets/dashboard-plus.css${v}">`,
    scripts: o.scripts === false ? "" : `<script src="/assets/dashboard.js${v}" defer></script><script src="/assets/dashboard-plus.js${v}" defer></script>${o.extraScripts ?? ""}`,
  });
}

/** data-session-ends for the expiry warning in dashboard.js, when the session's end is known. */
function sessionAttr(viewer: Viewer): string {
  const at = viewer.sessionEndsAt;
  return typeof at === "number" && Number.isFinite(at) && at > 0 ? ` data-session-ends="${Math.floor(at)}"` : "";
}

export function csrfField(viewer: Viewer): string {
  return `<input type="hidden" name="_csrf" value="${esc(viewer.csrf)}">`;
}

export interface HeadOptions {
  /** Small mono line above the title (the server name on module pages). */
  eyebrow?: string;
  /** Already-escaped HTML shown at the right of the header (buttons, pills). */
  actions?: string;
}

export function head(title: string, lead: string, crumbs: Array<[string, string | null]> = [], o: HeadOptions = {}): string {
  const trail = crumbs.length
    ? `<nav class="breadcrumbs" aria-label="Breadcrumb">${crumbs
        .map(([label, href]) => (href ? `<a href="${esc(href)}">${esc(label)}</a>` : `<span aria-current="page">${esc(label)}</span>`))
        .join(`<span class="sep" aria-hidden="true">/</span>`)}</nav>`
    : "";
  // 3.0: the breadcrumb already names the server, so the eyebrow is opt-in.
  const eyebrow = o.eyebrow ?? "";
  return `${trail}<header class="page-head dash-head"><div class="dash-head-text">${eyebrow ? `<span class="eyebrow dash-eyebrow">${esc(eyebrow)}</span>` : ""}<h1>${esc(title)}</h1>${lead ? `<p class="lead">${lead}</p>` : ""}</div>${o.actions ? `<div class="dash-head-actions">${o.actions}</div>` : ""}</header>`;
}

/** Module on/off switch shown at the top of a module page. */
export function moduleStatus(on: boolean, label = on ? "Enabled" : "Disabled"): string {
  return `<span class="status-pill ${on ? "on" : "off"}">${esc(label)}</span>`;
}

export function notice(code: string | null | undefined): string {
  const n = noticeFor(code);
  if (!n) return "";
  return `<div class="notice${n.bad ? " bad" : ""}" role="status" data-toast-source${n.bad ? ' data-toast-bad' : ""}><p>${esc(n.text)}</p></div>`;
}

export function fmtDate(d: Date): string {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "unknown";
  return d.toISOString().replace("T", " ").slice(0, 16) + " UTC";
}

/**
 * "3 days ago" with the exact UTC time as a tooltip, in a <time> element.
 * `data-rel` lets dashboard.js keep the wording current on a page left open.
 */
export function relTime(d: Date | null | undefined, now = Date.now()): string {
  if (!(d instanceof Date) || Number.isNaN(d.getTime())) return "unknown";
  const diff = now - d.getTime();
  const abs = Math.abs(diff);
  const units: Array<[number, string]> = [[31_536_000_000, "year"], [2_592_000_000, "month"], [604_800_000, "week"], [86_400_000, "day"], [3_600_000, "hour"], [60_000, "minute"]];
  let text = "just now";
  for (const [ms, name] of units) {
    if (abs >= ms) { const n = Math.floor(abs / ms); text = diff >= 0 ? `${n} ${name}${n === 1 ? "" : "s"} ago` : `in ${n} ${name}${n === 1 ? "" : "s"}`; break; }
  }
  return `<time datetime="${d.toISOString()}" title="${fmtDate(d)}" data-rel>${text}</time>`;
}

/** A small button that copies an ID (dashboard.js); the ID stays selectable without JavaScript. */
export function copyId(id: string, label = "Copy ID"): string {
  return `<button class="btn sm ghost copy-id" type="button" data-copy="${esc(id)}" aria-label="${esc(label)} ${esc(id)}">${icon("copy")}</button>`;
}

/** relTime for an optional date, with a dash when there is none. */
export function relTimeOr(d: Date | null | undefined, fallback = "—"): string {
  return d instanceof Date && !Number.isNaN(d.getTime()) ? relTime(d) : fallback;
}

/** person() followed by a copy button for the user ID. */
export function personId(ctx: GuildContext, id: string): string {
  return `${person(ctx, id)} ${copyId(id, "Copy user ID")}`;
}

/** An ID as inline code with a copy button. */
export function idCode(id: string, label = "Copy ID"): string {
  return `<code class="inline">${esc(id)}</code> ${copyId(id, label)}`;
}

export function person(ctx: GuildContext, id: string): string {
  const name = ctx.nameOf(id);
  return name ? `${esc(name)} <span class="faint">${esc(id)}</span>` : `<code class="inline">${esc(id)}</code>`;
}

export interface EmptyAction { label: string; href: string }

/**
 * A friendly empty state block: icon, a bold title, an explanation (already
 * escaped HTML) and up to two next steps. Every dashboard "nothing here yet"
 * goes through this so they look and read the same.
 */
export function emptyState(title: string, text: string, action?: EmptyAction, o: { icon?: string; secondary?: EmptyAction } = {}): string {
  const link = (a: EmptyAction, ghost: boolean) => `<a class="btn ${ghost ? "ghost " : ""}sm empty-action" href="${esc(a.href)}">${esc(a.label)}</a>`;
  const actions = action || o.secondary
    ? `<span class="empty-actions">${action ? link(action, Boolean(o.secondary) === false) : ""}${o.secondary ? link(o.secondary, true) : ""}</span>`
    : "";
  return `<div class="empty-state"><span class="empty-icon" aria-hidden="true">${esc(o.icon ?? "∅")}</span><div class="empty-body"><strong>${esc(title)}</strong> ${text}${actions}</div></div>`;
}

/** A link that opens a user's profile in Discord (app or web). Snowflakes only; anything else renders nothing. */
export function discordUserLink(id: string, label = "Discord profile"): string {
  return /^\d{17,20}$/.test(id)
    ? `<a class="text-link discord-link" href="https://discord.com/users/${id}" rel="noopener noreferrer" target="_blank">${esc(label)}<span class="visually-hidden"> (opens Discord)</span></a>`
    : "";
}

/** A link to a channel (or a message in it) in Discord. Snowflakes only. */
export function discordChannelHref(guildId: string, channelId: string, messageId?: string | null): string | null {
  const ok = (x: string) => /^\d{17,20}$/.test(x);
  if (!ok(guildId) || !ok(channelId)) return null;
  return `https://discord.com/channels/${guildId}/${channelId}${messageId && ok(messageId) ? `/${messageId}` : ""}`;
}

/** A button that copies this page's full address (dashboard.js turns the path into an absolute URL). */
export function copyLink(path: string, label = "Copy link"): string {
  return `<button class="btn sm ghost copy-link" type="button" data-copy-href="${esc(path)}">${icon("copy")}<span>${esc(label)}</span></button>`;
}
