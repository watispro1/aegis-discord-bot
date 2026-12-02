"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clientIp = exports.PREMIUM_CONTENT_SECURITY_POLICY = exports.CONTENT_SECURITY_POLICY = void 0;
exports.isPremiumCheckoutPath = isPremiumCheckoutPath;
exports.isCrossOriginResource = isCrossOriginResource;
exports.securityHeaders = securityHeaders;
exports.secretMatches = secretMatches;
exports.safeLocalPath = safeLocalPath;
/**
 * Response security headers for every route on the site and dashboard.
 * Pure, so the exact values are unit-tested.
 *
 * The CSP needs no 'unsafe-inline' anywhere: every page loads its CSS and JS
 * from /assets, no element carries a style= or on*= attribute, and the only
 * inline <script> is JSON-LD (a data block browsers never execute).
 */
const node_crypto_1 = require("node:crypto");
exports.CONTENT_SECURITY_POLICY = [
    "default-src 'self'",
    "script-src 'self'",
    "style-src 'self'",
    // Discord's CDN only, for real avatars and server icons on the dashboard.
    "img-src 'self' data: https://cdn.discordapp.com",
    "font-src 'self'",
    "connect-src 'self'",
    "manifest-src 'self'",
    "media-src 'none'",
    "worker-src 'none'",
    "object-src 'none'",
    "frame-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
].join("; ");
/**
 * The dashboard's Premium page and its portal form only: the same strict
 * policy, except that forms may also be sent on to Stripe's billing portal (the
 * portal POST answers with a 303 to billing.stripe.com, for subscriptions bought
 * earlier on the website). Web checkout is off, so no Stripe.js, no Stripe
 * frames and no payment feature. Still no 'unsafe-inline' anywhere.
 */
exports.PREMIUM_CONTENT_SECURITY_POLICY = exports.CONTENT_SECURITY_POLICY.replace("form-action 'self'", "form-action 'self' https://billing.stripe.com");
/** /dashboard/<server ID>/premium, checkout, and portal. */
function isPremiumCheckoutPath(path) {
    return /^\/dashboard\/\d{17,20}\/premium(\/(checkout|portal))?\/?$/.test(path);
}
const PERMISSIONS_POLICY = "accelerometer=(), camera=(), geolocation=(), gyroscope=(), magnetometer=(), microphone=(), payment=(), usb=(), browsing-topics=()";
/** Paths other sites may legitimately embed or fetch (share images, status badges, the public JSON API). */
function isCrossOriginResource(path) {
    return path.startsWith("/api/") || path === "/api" || path.startsWith("/badge/") || /^\/assets\/(og\.(png|svg)|favicon\.svg)$/.test(path);
}
function securityHeaders(path) {
    const premium = isPremiumCheckoutPath(path);
    return {
        "Content-Security-Policy": premium ? exports.PREMIUM_CONTENT_SECURITY_POLICY : exports.CONTENT_SECURITY_POLICY,
        "Strict-Transport-Security": "max-age=63072000; includeSubDomains",
        "X-Content-Type-Options": "nosniff",
        "X-Frame-Options": "DENY",
        "Referrer-Policy": "strict-origin-when-cross-origin",
        "Permissions-Policy": PERMISSIONS_POLICY,
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Resource-Policy": isCrossOriginResource(path) ? "cross-origin" : "same-origin",
        "X-Permitted-Cross-Domain-Policies": "none",
        "Origin-Agent-Cluster": "?1",
        "X-DNS-Prefetch-Control": "off",
    };
}
/** Constant-time comparison for shared secrets such as the Top.gg webhook Authorization header. */
function secretMatches(received, expected) {
    if (typeof received !== "string" || !expected)
        return false;
    const a = Buffer.from(received, "utf8");
    const b = Buffer.from(expected, "utf8");
    if (a.length !== b.length) {
        (0, node_crypto_1.timingSafeEqual)(b, b);
        return false;
    }
    return (0, node_crypto_1.timingSafeEqual)(a, b);
}
/** The client address for rate limiting; see clientIp.ts for which headers are trusted. */
var clientIp_1 = require("./clientIp");
Object.defineProperty(exports, "clientIp", { enumerable: true, get: function () { return clientIp_1.clientIp; } });
/** A same-site path for a redirect built from user input: anything that could leave the site falls back. */
function safeLocalPath(candidate, fallback = "/") {
    if (typeof candidate !== "string" || !candidate.startsWith("/") || candidate.startsWith("//") || candidate.startsWith("/\\"))
        return fallback;
    if (/[\r\n\t\0]/.test(candidate))
        return fallback;
    return candidate;
}
