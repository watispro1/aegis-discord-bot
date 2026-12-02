"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MIN_SESSION_SECRET_LENGTH = exports.DEFAULT_REDIRECT_URI = void 0;
exports.readDashboardConfig = readDashboardConfig;
exports.missingDashboardSettings = missingDashboardSettings;
/**
 * Dashboard configuration from the environment. When any required value is
 * missing the dashboard is off: its routes show a "not configured" page and
 * nothing else on the site changes.
 */
exports.DEFAULT_REDIRECT_URI = "https://aegis-d7af.fadehost.app/dashboard/callback";
/** `${SITE_URL}/dashboard/callback` when SITE_URL is a valid http(s) origin, so moving domains only needs SITE_URL. */
function redirectFromSiteUrl(siteUrl) {
    const raw = siteUrl?.trim();
    if (!raw)
        return null;
    try {
        const u = new URL(raw);
        if (u.protocol !== "https:" && u.protocol !== "http:")
            return null;
        return `${u.origin}/dashboard/callback`;
    }
    catch {
        return null;
    }
}
/** Shortest session secret accepted; `openssl rand -hex 32` gives 64 characters. */
exports.MIN_SESSION_SECRET_LENGTH = 32;
function readDashboardConfig(env = process.env) {
    const clientId = env.DISCORD_APPLICATION_ID?.trim() ?? "";
    const clientSecret = env.DISCORD_CLIENT_SECRET?.trim() ?? "";
    const sessionSecret = env.DASHBOARD_SESSION_SECRET?.trim() ?? "";
    const redirectUri = env.DASHBOARD_REDIRECT_URI?.trim() || redirectFromSiteUrl(env.SITE_URL) || exports.DEFAULT_REDIRECT_URI;
    if (!clientId || !clientSecret || sessionSecret.length < exports.MIN_SESSION_SECRET_LENGTH)
        return null;
    let url;
    try {
        url = new URL(redirectUri);
    }
    catch {
        return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:")
        return null;
    return {
        clientId,
        clientSecret,
        sessionSecret,
        redirectUri: url.toString(),
        origin: url.origin,
        secureCookies: url.protocol === "https:",
    };
}
/** Why the dashboard is off, in words an operator can act on. Never includes values. */
function missingDashboardSettings(env = process.env) {
    const missing = [];
    if (!env.DISCORD_APPLICATION_ID?.trim())
        missing.push("DISCORD_APPLICATION_ID");
    if (!env.DISCORD_CLIENT_SECRET?.trim())
        missing.push("DISCORD_CLIENT_SECRET");
    const secret = env.DASHBOARD_SESSION_SECRET?.trim() ?? "";
    if (secret.length < exports.MIN_SESSION_SECRET_LENGTH)
        missing.push("DASHBOARD_SESSION_SECRET (at least 32 characters)");
    const redirect = env.DASHBOARD_REDIRECT_URI?.trim();
    if (redirect) {
        try {
            const u = new URL(redirect);
            if (u.protocol !== "https:" && u.protocol !== "http:")
                missing.push("DASHBOARD_REDIRECT_URI (must be http or https)");
        }
        catch {
            missing.push("DASHBOARD_REDIRECT_URI (not a valid URL)");
        }
    }
    return missing;
}
