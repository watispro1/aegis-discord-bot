"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_LEGACY_HOSTS = exports.FLY_LEGACY_HOST = void 0;
exports.legacyHosts = legacyHosts;
exports.legacyHostRedirect = legacyHostRedirect;
const links_1 = require("../config/links");
/** The Fly.io address the site used before it moved to FadeHost. */
exports.FLY_LEGACY_HOST = "aegisdeno.fly.dev";
/**
 * Off by default. Set LEGACY_HOSTS=aegisdeno.fly.dev on any app that still
 * answers on the old Fly address to send those visitors to SITE_URL.
 */
exports.DEFAULT_LEGACY_HOSTS = [];
/** Hostnames from LEGACY_HOSTS (comma separated), lower-cased, without ports. Unset or empty turns the redirect off. */
function legacyHosts(raw = process.env.LEGACY_HOSTS) {
    if (raw === undefined)
        return [...exports.DEFAULT_LEGACY_HOSTS];
    return raw
        .split(",")
        .map(h => h.trim().toLowerCase().replace(/:\d+$/, ""))
        .filter(h => /^[a-z0-9.-]+$/.test(h));
}
/**
 * Sends requests that arrive on an old hostname to the same path on SITE_URL
 * with a 301. Requests already on the current host pass straight through, so
 * this is a no-op unless the old domain is still pointed at this app.
 */
function legacyHostRedirect(hosts = legacyHosts(), base = links_1.siteBaseUrl) {
    const set = new Set(hosts);
    return (req, res, next) => {
        // Health checks answer on any host so the platform never sees a redirect as a failure.
        if (set.size === 0 || req.path === "/health" || req.path === "/healthz")
            return next();
        const host = String(req.headers.host ?? "").toLowerCase().replace(/:\d+$/, "");
        if (!set.has(host))
            return next();
        const target = base();
        // Never bounce a request back to the host it came from, and never redirect to a target we cannot parse.
        let targetHost;
        try {
            targetHost = new URL(target).hostname.toLowerCase();
        }
        catch {
            return next();
        }
        if (targetHost === host)
            return next();
        // originalUrl is path + query; force a single leading slash so "//evil.example" cannot become a protocol-relative redirect.
        const pathAndQuery = "/" + req.originalUrl.replace(/^\/+/, "");
        res.redirect(301, target + pathAndQuery);
    };
}
