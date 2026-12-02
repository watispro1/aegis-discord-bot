"use strict";
/**
 * Public URLs the bot links to from embeds and buttons.
 *
 * The website, support server and invite are deployment settings, not code.
 * Every link is built here so moving to a new domain, or pointing at a staging
 * site, is an environment change instead of a find-and-replace across commands.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.DOC_ANCHORS = void 0;
exports.siteBaseUrl = siteBaseUrl;
exports.supportServerUrl = supportServerUrl;
exports.siteUrl = siteUrl;
exports.docsUrl = docsUrl;
exports.commandUrl = commandUrl;
exports.dashboardUrl = dashboardUrl;
exports.memberPageUrl = memberPageUrl;
exports.caseListUrl = caseListUrl;
exports.caseUrl = caseUrl;
exports.inviteUrl = inviteUrl;
exports.guildInviteLink = guildInviteLink;
const invite_1 = require("../web/invite");
const DEFAULT_SITE_URL = "https://aegis-d7af.fadehost.app";
const DEFAULT_SUPPORT_URL = "https://discord.gg/kyRXD5S89N";
/** Accept only http(s) URLs; anything malformed falls back instead of shipping a broken button. */
function normalizeHttpUrl(value, fallback) {
    const raw = (value ?? "").trim();
    if (!raw)
        return fallback;
    try {
        const url = new URL(raw);
        if (url.protocol !== "https:" && url.protocol !== "http:")
            return fallback;
        return url.toString().replace(/\/+$/, "");
    }
    catch {
        return fallback;
    }
}
/** Origin the public site is served from. `SITE_URL`, or the production default. */
function siteBaseUrl() {
    return normalizeHttpUrl(process.env.SITE_URL, DEFAULT_SITE_URL);
}
/** Support server invite. `SUPPORT_SERVER_URL`, or the production default. */
function supportServerUrl() {
    return normalizeHttpUrl(process.env.SUPPORT_SERVER_URL, DEFAULT_SUPPORT_URL);
}
/** Absolute link to a path on the public site. */
function siteUrl(pathname = "/") {
    const path = pathname.startsWith("/") ? pathname : `/${pathname}`;
    return `${siteBaseUrl()}${path}`;
}
/** Docs page, optionally deep-linked to a section anchor (e.g. "permissions"). */
function docsUrl(anchor) {
    return siteUrl(`/docs${anchor ? `#${anchor}` : ""}`);
}
/** Command reference entry. `subpath` mirrors the command's subcommand path. */
function commandUrl(name, subpath = "") {
    const parts = [name, ...subpath.split(/\s+/).filter(Boolean)];
    return siteUrl(`/commands#cmd-${parts.join("-")}`);
}
/** Dashboard overview: the guild picker, or one server's overview page. */
function dashboardUrl(guildId) {
    if (!guildId)
        return siteUrl("/dashboard");
    return siteUrl(`/dashboard/${encodeURIComponent(guildId)}`);
}
/** One member's page on the dashboard (cases, warnings, notes, quick actions). */
function memberPageUrl(guildId, userId) {
    return siteUrl(`/dashboard/${encodeURIComponent(guildId)}/members/${encodeURIComponent(userId)}`);
}
/** Case list for a guild, optionally filtered to one member. */
function caseListUrl(guildId, userId) {
    const base = siteUrl(`/dashboard/${encodeURIComponent(guildId)}/cases`);
    return userId ? `${base}?user=${encodeURIComponent(userId)}` : base;
}
/** A single case or warning. */
function caseUrl(guildId, caseId) {
    return siteUrl(`/dashboard/${encodeURIComponent(guildId)}/cases/${encodeURIComponent(caseId)}`);
}
/**
 * Bot invite. `BOT_INVITE_URL` when it is a usable https link, otherwise the
 * site's `/invite` route, which redirects to Discord's authorize page.
 */
function inviteUrl() {
    const configured = (process.env.BOT_INVITE_URL ?? "").trim();
    if (configured) {
        try {
            const url = new URL(configured);
            if (url.protocol === "https:")
                return url.toString();
        }
        catch {
            // Fall through to the site redirect.
        }
    }
    return siteUrl("/invite");
}
/**
 * The invite with one server preselected, for "approve the missing
 * permissions" links. Re-approving an invite for a server Aegis is already in
 * only updates its role's permissions.
 */
function guildInviteLink(guildId) {
    const base = inviteUrl();
    if (!/^\d{17,20}$/.test(guildId))
        return base;
    // A Discord authorize link (BOT_INVITE_URL) keeps its %20-encoded scope and
    // is preselected the same way as the site's /invite route does it.
    const direct = (0, invite_1.guildInviteUrl)(base, guildId);
    if (direct)
        return direct;
    try {
        const url = new URL(base);
        if (url.protocol !== "https:" && url.protocol !== "http:")
            return base;
        url.searchParams.set("guild_id", guildId);
        return url.toString();
    }
    catch {
        return base;
    }
}
/** Docs anchors used by /help and permission errors. */
exports.DOC_ANCHORS = {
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
};
