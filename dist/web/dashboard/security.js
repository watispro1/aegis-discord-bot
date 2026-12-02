"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RateLimiter = exports.STATE_TTL_MS = exports.SESSION_TOUCH_MS = exports.SESSION_IDLE_MS = exports.SESSION_TTL_MS = exports.HOST_STATE_COOKIE = exports.HOST_SESSION_COOKIE = exports.STATE_COOKIE = exports.SESSION_COOKIE = void 0;
exports.cookieNames = cookieNames;
exports.safeEqual = safeEqual;
exports.randomToken = randomToken;
exports.hashSessionId = hashSessionId;
exports.signSessionId = signSessionId;
exports.verifySessionCookie = verifySessionCookie;
exports.csrfToken = csrfToken;
exports.verifyCsrf = verifyCsrf;
exports.originAllowed = originAllowed;
exports.fetchSiteAllowed = fetchSiteAllowed;
exports.createOAuthState = createOAuthState;
exports.verifyOAuthState = verifyOAuthState;
exports.parseCookies = parseCookies;
exports.serializeCookie = serializeCookie;
/**
 * Pure security helpers for the web dashboard: signed cookies, CSRF tokens,
 * OAuth state and a small fixed-window rate limiter. No Express, no Mongo, so
 * everything here is unit-tested directly.
 */
const node_crypto_1 = require("node:crypto");
/** Cookie names on plain-http (local) dashboards, and the legacy https name migrated on first visit. */
exports.SESSION_COOKIE = "aegis_dash";
exports.STATE_COOKIE = "aegis_oauth";
/**
 * Cookie names over https. The __Host- prefix makes the browser refuse the
 * cookie unless it is Secure, has Path=/ and no Domain, so a sibling subdomain
 * or a plain-http response can never set or shadow it.
 */
exports.HOST_SESSION_COOKIE = "__Host-aegis_dash";
exports.HOST_STATE_COOKIE = "__Host-aegis_oauth";
/** Which cookie names and path the dashboard uses: __Host- names on https, plain names under /dashboard on http. */
function cookieNames(secure) {
    return secure
        ? { session: exports.HOST_SESSION_COOKIE, state: exports.HOST_STATE_COOKIE, path: "/" }
        : { session: exports.SESSION_COOKIE, state: exports.STATE_COOKIE, path: "/dashboard" };
}
/** Absolute session lifetime. The Mongo TTL index uses the same value. */
exports.SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** A session unused for this long is signed out, even before SESSION_TTL_MS. */
exports.SESSION_IDLE_MS = 48 * 60 * 60 * 1000;
/** Activity is written to the session store at most this often. */
exports.SESSION_TOUCH_MS = 5 * 60 * 1000;
/** How long a login attempt may take between /login and /callback. */
exports.STATE_TTL_MS = 10 * 60 * 1000;
function b64url(buf) {
    return buf.toString("base64url");
}
function hmac(secret, purpose, value) {
    return b64url((0, node_crypto_1.createHmac)("sha256", secret).update(`${purpose}\n${value}`).digest());
}
/** Constant-time string comparison that tolerates different lengths. */
function safeEqual(a, b) {
    const left = Buffer.from(String(a), "utf8");
    const right = Buffer.from(String(b), "utf8");
    if (left.length !== right.length) {
        // Still spend the comparison so length is the only thing that leaks.
        (0, node_crypto_1.timingSafeEqual)(left, left);
        return false;
    }
    return (0, node_crypto_1.timingSafeEqual)(left, right);
}
/** 32 random bytes, base64url. Used for session IDs and OAuth state. */
function randomToken(bytes = 32) {
    return b64url((0, node_crypto_1.randomBytes)(bytes));
}
/** Session IDs are stored hashed so a database read alone cannot replay a cookie. */
function hashSessionId(sessionId) {
    return (0, node_crypto_1.createHash)("sha256").update(sessionId).digest("hex");
}
/* Signed session cookie */
function signSessionId(secret, sessionId) {
    return `${sessionId}.${hmac(secret, "session", sessionId)}`;
}
/** Returns the session ID when the signature matches, otherwise null. */
function verifySessionCookie(secret, value) {
    if (!value || typeof value !== "string" || value.length > 200)
        return null;
    const dot = value.lastIndexOf(".");
    if (dot <= 0)
        return null;
    const sessionId = value.slice(0, dot);
    const signature = value.slice(dot + 1);
    if (!/^[A-Za-z0-9_-]{20,100}$/.test(sessionId))
        return null;
    return safeEqual(signature, hmac(secret, "session", sessionId)) ? sessionId : null;
}
/* Csrf */
/**
 * The CSRF token is an HMAC of the session ID, so it is stable for a session,
 * needs no storage, and is useless for any other session.
 */
function csrfToken(secret, sessionId) {
    return hmac(secret, "csrf", sessionId);
}
function verifyCsrf(secret, sessionId, submitted) {
    if (typeof submitted !== "string" || submitted.length === 0 || submitted.length > 100)
        return false;
    return safeEqual(submitted, csrfToken(secret, sessionId));
}
/**
 * Browsers send Origin on every cross-site POST. When it is present it must be
 * our own origin; when it is absent we rely on the CSRF token alone.
 */
function originAllowed(originHeader, allowedOrigin) {
    if (!originHeader)
        return true;
    return originHeader === allowedOrigin;
}
/**
 * Fetch Metadata check for state-changing requests. Browsers that send
 * Sec-Fetch-Site always mark a request from another site as "cross-site"
 * (even when a privacy setting strips Origin), so that value is refused.
 * Missing (older browsers, scripts) falls back to Origin and the CSRF token.
 */
function fetchSiteAllowed(secFetchSite) {
    if (!secFetchSite)
        return true;
    return secFetchSite !== "cross-site";
}
/* OAuth state */
/**
 * The state value goes to Discord in the authorize URL; a signed copy with an
 * expiry is kept in a short-lived cookie and compared on the callback.
 */
function createOAuthState(secret, nowMs = Date.now()) {
    const state = randomToken(24);
    const expires = String(nowMs + exports.STATE_TTL_MS);
    const payload = `${state}.${expires}`;
    return { state, cookie: `${payload}.${hmac(secret, "state", payload)}` };
}
function verifyOAuthState(secret, cookieValue, returnedState, nowMs = Date.now()) {
    if (!cookieValue || typeof returnedState !== "string" || returnedState.length === 0)
        return false;
    const parts = cookieValue.split(".");
    if (parts.length !== 3)
        return false;
    const [state, expires, signature] = parts;
    if (!safeEqual(signature, hmac(secret, "state", `${state}.${expires}`)))
        return false;
    const expiresAt = Number(expires);
    if (!Number.isFinite(expiresAt) || nowMs > expiresAt)
        return false;
    return safeEqual(returnedState, state);
}
/* Cookies */
function parseCookies(header) {
    const out = {};
    if (!header)
        return out;
    for (const part of header.split(";")) {
        const eq = part.indexOf("=");
        if (eq <= 0)
            continue;
        const name = part.slice(0, eq).trim();
        const raw = part.slice(eq + 1).trim();
        if (!name || name in out)
            continue;
        try {
            out[name] = decodeURIComponent(raw);
        }
        catch {
            out[name] = raw;
        }
    }
    return out;
}
function serializeCookie(name, value, opts) {
    const parts = [
        `${name}=${encodeURIComponent(value)}`,
        `Path=${opts.path ?? "/dashboard"}`,
        `Max-Age=${Math.max(0, Math.floor(opts.maxAgeSeconds))}`,
        "HttpOnly",
        "SameSite=Lax",
    ];
    if (opts.secure)
        parts.push("Secure");
    return parts.join("; ");
}
/* Rate limiting */
class RateLimiter {
    limit;
    windowMs;
    maxKeys;
    hits = new Map();
    constructor(limit, windowMs, maxKeys = 10_000) {
        this.limit = limit;
        this.windowMs = windowMs;
        this.maxKeys = maxKeys;
    }
    /** Count one request for `key`. Returns whether it is allowed and, if not, seconds to wait. */
    hit(key, nowMs = Date.now()) {
        const current = this.hits.get(key);
        const entry = !current || nowMs - current.start >= this.windowMs ? { count: 0, start: nowMs } : current;
        entry.count++;
        this.hits.set(key, entry);
        if (this.hits.size > this.maxKeys)
            this.prune(nowMs);
        if (entry.count > this.limit) {
            return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((entry.start + this.windowMs - nowMs) / 1000)) };
        }
        return { allowed: true, retryAfterSeconds: 0 };
    }
    prune(nowMs) {
        for (const [key, value] of this.hits) {
            if (nowMs - value.start >= this.windowMs)
                this.hits.delete(key);
        }
        if (this.hits.size > this.maxKeys) {
            const overage = this.hits.size - this.maxKeys;
            let dropped = 0;
            for (const key of this.hits.keys()) {
                if (dropped >= overage)
                    break;
                this.hits.delete(key);
                dropped++;
            }
        }
    }
}
exports.RateLimiter = RateLimiter;
