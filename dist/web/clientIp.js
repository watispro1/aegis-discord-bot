"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DEFAULT_TRUST_PROXY = void 0;
exports.parseTrustProxy = parseTrustProxy;
exports.trustProxyProblem = trustProxyProblem;
exports.trustedProxyHeaderProblem = trustedProxyHeaderProblem;
exports.trustProxySetting = trustProxySetting;
exports.trustedProxyHeader = trustedProxyHeader;
exports.clientIp = clientIp;
/**
 * Which address a request comes from, for rate limiting.
 *
 * No client-supplied header is trusted by default. Express works out `req.ip`
 * from the `trust proxy` setting (TRUST_PROXY, default 1 hop: the address the
 * nearest proxy put last in X-Forwarded-For). A single header such as
 * Cloudflare's `CF-Connecting-IP` is read only when TRUSTED_PROXY_HEADER names
 * it, because anyone who can reach the app without going through that proxy
 * can send the header with any value.
 */
const node_net_1 = require("node:net");
/** Express's `trust proxy` value when TRUST_PROXY is unset: trust exactly one proxy hop. */
exports.DEFAULT_TRUST_PROXY = 1;
const HEADER_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** A comma-separated list of IPs, CIDR ranges, or Express's names (loopback, linklocal, uniquelocal). */
const PROXY_LIST_ITEM = /^(loopback|linklocal|uniquelocal|[0-9a-f:.]+(\/\d{1,3})?)$/i;
/** Parse TRUST_PROXY into Express's `trust proxy` value, or null when it is malformed. */
function parseTrustProxy(raw) {
    const value = (raw ?? "").trim().toLowerCase();
    if (!value)
        return exports.DEFAULT_TRUST_PROXY;
    if (value === "false" || value === "off")
        return false;
    if (value === "true")
        return true;
    if (/^\d+$/.test(value))
        return Number(value);
    const items = value.split(",").map(s => s.trim()).filter(Boolean);
    if (items.length > 0 && items.every(item => PROXY_LIST_ITEM.test(item)))
        return items.join(",");
    return null;
}
/** Problem with TRUST_PROXY for the startup check, or null when it is valid. */
function trustProxyProblem(raw) {
    return parseTrustProxy(raw) === null
        ? "must be a hop count, true, false, or a comma-separated list of proxy IPs/CIDR ranges"
        : null;
}
/** Problem with TRUSTED_PROXY_HEADER for the startup check, or null when it is valid. */
function trustedProxyHeaderProblem(raw) {
    return HEADER_NAME.test(raw.trim().toLowerCase()) ? null : "must be a single HTTP header name, e.g. cf-connecting-ip";
}
/** The `trust proxy` setting the web server uses (malformed values fall back to the default; the startup check reports them). */
function trustProxySetting(env = process.env) {
    return parseTrustProxy(env.TRUST_PROXY) ?? exports.DEFAULT_TRUST_PROXY;
}
/** The lower-case header named by TRUSTED_PROXY_HEADER, or "" when none is trusted. */
function trustedProxyHeader(env = process.env) {
    const name = (env.TRUSTED_PROXY_HEADER ?? "").trim().toLowerCase();
    return HEADER_NAME.test(name) ? name : "";
}
/**
 * The client address for rate limiting: the trusted header when one is
 * configured and holds a valid IP, else Express's `req.ip`, else the socket.
 */
function clientIp(req, header = trustedProxyHeader()) {
    if (header) {
        const raw = req.headers[header];
        // A header can arrive as a list; take the first value, the one the proxy set.
        const first = (Array.isArray(raw) ? raw[0] : raw)?.split(",")[0]?.trim();
        if (first && first.length <= 64 && (0, node_net_1.isIP)(first))
            return first;
    }
    return req.ip || req.socket?.remoteAddress || "unknown";
}
