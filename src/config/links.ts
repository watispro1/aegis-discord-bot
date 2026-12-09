/**
 * Public URLs the bot links to from embeds and buttons.
 *
 * The website, support server and invite are deployment settings, not code.
 * Every link is built here so moving to a new domain, or pointing at a staging
 * site, is an environment change instead of a find-and-replace across commands.
 */

import { guildInviteUrl } from "../web/invite";

const DEFAULT_SITE_URL = "https://aegis-d7af.fadehost.app";
const DEFAULT_SUPPORT_URL = "https://discord.gg/kyRXD5S89N";

/** Accept only http(s) URLs; anything malformed falls back instead of shipping a broken button. */
function normalizeHttpUrl(value: string | undefined, fallback: string): string {
  const raw = (value ?? "").trim();
  if (!raw) return fallback;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:" && url.protocol !== "http:") return fallback;
    return url.toString().replace(/\/+$/, "");
  } catch {
    return fallback;
  }
}

/**
 * Hosts the site no longer answers on. A SITE_URL left pointing at one would
 * send every embed, button and Terms/Privacy link to a dead address, so it is
 * ignored in favour of the default. (The old Fly app was shut down after the
 * move to FadeHost; see docs/DOMAIN_MOVE.md.)
 */
export const DEAD_SITE_HOSTS: readonly string[] = ["aegisdeno.fly.dev"];

/** Origin the public site is served from. `SITE_URL`, or the production default. */
export function siteBaseUrl(): string {
  const url = normalizeHttpUrl(process.env.SITE_URL, DEFAULT_SITE_URL);
  try {
    if (DEAD_SITE_HOSTS.includes(new URL(url).hostname.toLowerCase())) return DEFAULT_SITE_URL;
  } catch {
    return DEFAULT_SITE_URL;
  }
  return url;
}

/** Support server invite. `SUPPORT_SERVER_URL`, or the production default. */
export function supportServerUrl(): string {
  return normalizeHttpUrl(process.env.SUPPORT_SERVER_URL, DEFAULT_SUPPORT_URL);
}

/** Absolute link to a path on the public site. */
export function siteUrl(pathname = "/"): string {
  const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
  return `${siteBaseUrl()}${path}`;
}

/** Terms of Service, optionally at a section (e.g. "premium", "source"). */
export function termsUrl(anchor?: string): string {
  return siteUrl(`/terms${anchor ? `#${anchor}` : ""}`);
}

/** Privacy Policy, optionally at a section (e.g. "retention", "deletion"). */
export function privacyUrl(anchor?: string): string {
  return siteUrl(`/privacy${anchor ? `#${anchor}` : ""}`);
}

/** Docs page, optionally deep-linked to a section anchor (e.g. "permissions"). */
export function docsUrl(anchor?: string): string {
  return siteUrl(`/docs${anchor ? `#${anchor}` : ""}`);
}

/** Command reference entry. `subpath` mirrors the command's subcommand path. */
export function commandUrl(name: string, subpath = ""): string {
  const parts = [name, ...subpath.split(/\s+/).filter(Boolean)];
  return siteUrl(`/commands#cmd-${parts.join("-")}`);
}

/** Dashboard overview: the guild picker, or one server's overview page. */
export function dashboardUrl(guildId?: string): string {
  if (!guildId) return siteUrl("/dashboard");
  return siteUrl(`/dashboard/${encodeURIComponent(guildId)}`);
}

/** One member's page on the dashboard (cases, warnings, notes, quick actions). */
export function memberPageUrl(guildId: string, userId: string): string {
  return siteUrl(`/dashboard/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`);
}

/** Case list for a guild, optionally filtered to one member. */
export function caseListUrl(guildId: string, userId?: string): string {
  const base = siteUrl(`/dashboard/${encodeURIComponent(guildId)}/cases`);
  return userId ? `${base}?user=${encodeURIComponent(userId)}` : base;
}

/** A single case or warning. */
export function caseUrl(guildId: string, caseId: string): string {
  return siteUrl(`/dashboard/${encodeURIComponent(guildId)}/cases/${encodeURIComponent(caseId)}`);
}

/**
 * Bot invite. `BOT_INVITE_URL` when it is a usable https link, otherwise the
 * site's `/invite` route, which redirects to Discord's authorize page.
 */
export function inviteUrl(): string {
  const configured = (process.env.BOT_INVITE_URL ?? "").trim();
  if (configured) {
    try {
      const url = new URL(configured);
      if (url.protocol === "https:") return url.toString();
    } catch {
      // Fall through to the site redirect.
    }
  }
  return siteUrl("/invite");
}

/**
 * The invite with one server preselected, for "approve the missing
 * permissions" links. Re-approving an invite for a server Thalor is already in
 * only updates its role's permissions.
 */
export function guildInviteLink(guildId: string): string {
  const base = inviteUrl();
  if (!/^\d{17,20}$/.test(guildId)) return base;
  // A Discord authorize link (BOT_INVITE_URL) keeps its %20-encoded scope and
  // is preselected the same way as the site's /invite route does it.
  const direct = guildInviteUrl(base, guildId);
  if (direct) return direct;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:" && url.protocol !== "http:") return base;
    url.searchParams.set("guild_id", guildId);
    return url.toString();
  } catch {
    return base;
  }
}

/** Docs anchors used by /help and permission errors. */
export const DOC_ANCHORS = {
  quickstart: "quickstart",
  permissions: "permissions",
  moderation: "moderation",
  cases: "cases",
  escalation: "escalation",
  channelTools: "channel-tools",
  automod: "automod",
  trustscore: "trustscore",
  trust: "trustscore",
  modmail: "modmail",
  digest: "digest",
  appeal: "appeal",
  watchlist: "watchlist",
  modreport: "modreport",
  logging: "logging",
  tickets: "tickets",
  verification: "verification",
  community: "community",
  welcome: "welcome",
  rolePanels: "role-panels",
  economy: "economy",
  autoresponder: "autoresponder",
  automation: "automation",
  starboard: "starboard",
  pollsGiveaways: "polls-giveaways",
  suggestions: "suggestions",
  configuration: "configuration",
  selfHosting: "self-hosting",
  troubleshooting: "troubleshooting",
} as const;
