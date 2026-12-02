"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HtmlCache = exports.GZIP_MIN_BYTES = void 0;
exports.assetCacheControl = assetCacheControl;
exports.siteErrorHandler = siteErrorHandler;
exports.apiRateLimit = apiRateLimit;
exports.sharedApiRateLimit = sharedApiRateLimit;
exports.gzipAsync = gzipAsync;
exports.compression = compression;
exports.prepareAsset = prepareAsset;
exports.etagMatches = etagMatches;
exports.sendAsset = sendAsset;
exports.htmlCacheKey = htmlCacheKey;
const node_crypto_1 = require("node:crypto");
const node_zlib_1 = require("node:zlib");
const logger_1 = require("../utils/logger");
const securityHeaders_1 = require("./securityHeaders");
const COMPRESSIBLE = /^(text\/|application\/(json|xml|manifest\+json|atom\+xml|rss\+xml)|image\/svg)/;
/**
 * Bodies smaller than this are sent as they are: gzip's header and the CPU
 * cost outweigh the saving, and tiny bodies can even grow.
 */
exports.GZIP_MIN_BYTES = 1024;
/**
 * Cache-Control for a static asset. Pages link assets with ?v=<content hash>,
 * so a request carrying the current hash may be cached for a year as
 * immutable. Anything else (no ?v=, or a hash from an older deploy, which now
 * gets the new content) is cached briefly, so a deploy is never hidden
 * behind a year-long cache entry under the wrong key.
 */
function assetCacheControl(requestedVersion, currentVersion, maxAgeSeconds) {
    if (typeof requestedVersion === "string" && requestedVersion === currentVersion)
        return `public, max-age=${maxAgeSeconds}, immutable`;
    return `public, max-age=${Math.min(maxAgeSeconds, 3600)}`;
}
/**
 * Final Express error handler: logs the error server-side and answers with a
 * generic message (JSON under /api, plain text elsewhere). Never echoes the
 * error, its message or a stack trace.
 */
function siteErrorHandler(err, req, res, _next) {
    const status = typeof err?.status === "number" ? err.status : 500;
    const code = status >= 400 && status < 600 ? status : 500;
    if (code >= 500)
        logger_1.logger.error(`Web error on ${req.method} ${req.path}:`, err instanceof Error ? err.message : err);
    if (res.headersSent)
        return;
    res.setHeader("Cache-Control", "no-store");
    if (req.path.startsWith("/api/")) {
        res.status(code).json({ error: code === 413 ? "payload_too_large" : code === 400 ? "bad_request" : "server_error" });
        return;
    }
    res.status(code).type("text/plain").send(code === 413 ? "Request too large" : code === 400 ? "Bad request" : "Something went wrong");
}
const RATE_WINDOW_MS = 60_000;
const API_REQUESTS_PER_WINDOW = 120;
const requestCounts = new Map();
function apiRateLimit(req, res, next) {
    const now = Date.now();
    // req.ip honours `trust proxy` (TRUST_PROXY); a header is read only when TRUSTED_PROXY_HEADER names it.
    const key = (0, securityHeaders_1.clientIp)(req);
    const current = requestCounts.get(key);
    const entry = !current || now - current.windowStartedAt >= RATE_WINDOW_MS
        ? { count: 0, windowStartedAt: now }
        : current;
    entry.count++;
    requestCounts.set(key, entry);
    if (requestCounts.size > 10_000) {
        for (const [address, value] of requestCounts) {
            if (now - value.windowStartedAt >= RATE_WINDOW_MS)
                requestCounts.delete(address);
        }
        // If still over the cap after removing expired entries, evict oldest entries.
        if (requestCounts.size > 10_000) {
            const overage = requestCounts.size - 10_000;
            let dropped = 0;
            for (const address of requestCounts.keys()) {
                if (dropped >= overage)
                    break;
                requestCounts.delete(address);
                dropped++;
            }
        }
    }
    if (entry.count > API_REQUESTS_PER_WINDOW) {
        const retryAfter = Math.max(1, Math.ceil((entry.windowStartedAt + RATE_WINDOW_MS - now) / 1000));
        res.setHeader("Retry-After", String(retryAfter));
        res.status(429).json({ error: "rate_limited" });
        return;
    }
    next();
}
/**
 * The /api limit on a shared store (RATE_LIMIT_STORE=mongo), so several
 * instances enforce one count. Same limit and window as apiRateLimit.
 */
function sharedApiRateLimit(store) {
    return (req, res, next) => {
        store.hit("api", (0, securityHeaders_1.clientIp)(req), API_REQUESTS_PER_WINDOW, RATE_WINDOW_MS, Date.now()).then((r) => {
            if (r.allowed)
                return next();
            res.setHeader("Retry-After", String(r.retryAfterSeconds));
            res.status(429).json({ error: "rate_limited" });
        }, () => next());
    };
}
/** Async gzip on libuv's threadpool, so a large page never blocks the event loop. */
function gzipAsync(body) {
    return new Promise((resolve, reject) => (0, node_zlib_1.gzip)(body, { level: 6 }, (err, out) => (err ? reject(err) : resolve(out))));
}
/**
 * Gzip text responses. Fly terminates TLS and does not compress upstream.
 * Compression runs on the threadpool (zlib.gzip, never gzipSync); bodies under
 * GZIP_MIN_BYTES and responses that already carry a Content-Encoding (the
 * precompressed assets) are sent as they are.
 */
function compression(req, res, next) {
    const accepted = String(req.headers["accept-encoding"] ?? "");
    res.setHeader("Vary", "Accept-Encoding");
    if (!accepted.includes("gzip")) {
        next();
        return;
    }
    const original = res.send.bind(res);
    res.send = function send(body) {
        if (this.headersSent || typeof body !== "string" || this.getHeader("Content-Encoding")) {
            return original(body);
        }
        if (!COMPRESSIBLE.test(String(this.getHeader("Content-Type") ?? ""))) {
            return original(body);
        }
        if (Buffer.byteLength(body, "utf8") < exports.GZIP_MIN_BYTES) {
            return original(body);
        }
        gzipAsync(Buffer.from(body, "utf8")).then((packed) => {
            if (this.headersSent)
                return;
            this.setHeader("Content-Encoding", "gzip");
            this.setHeader("Content-Length", String(packed.byteLength));
            original(packed);
        }, (err) => {
            logger_1.logger.warn(`gzip failed for ${req.path}, sending uncompressed: ${err?.message ?? err}`);
            if (!this.headersSent)
                original(body);
        });
        return this;
    };
    next();
}
/**
 * Build a StaticAsset. Gzip runs here, once per process (synchronously, at
 * startup, before the server listens), never per request.
 */
function prepareAsset(type, body) {
    const raw = typeof body === "string" ? Buffer.from(body, "utf8") : body;
    const etag = `"${(0, node_crypto_1.createHash)("sha256").update(raw).digest("base64url").slice(0, 22)}"`;
    let gz = null;
    if (COMPRESSIBLE.test(type) && raw.byteLength >= exports.GZIP_MIN_BYTES) {
        const packed = (0, node_zlib_1.gzipSync)(raw, { level: 9 });
        if (packed.byteLength < raw.byteLength)
            gz = packed;
    }
    return { type, raw, gz, etag };
}
/** Whether an If-None-Match header matches this ETag (strong or weak form, lists, or *). */
function etagMatches(ifNoneMatch, etag) {
    if (!ifNoneMatch)
        return false;
    if (ifNoneMatch.trim() === "*")
        return true;
    return ifNoneMatch.split(",").some(t => t.trim().replace(/^W\//, "") === etag);
}
/**
 * Serve a prepared asset: 304 on a matching ETag, the gzipped bytes when the
 * client accepts gzip, otherwise the raw bytes. Writes the bytes itself, so the
 * runtime compression() never touches them.
 */
function sendAsset(req, res, asset, cacheControl) {
    res.setHeader("Cache-Control", cacheControl);
    res.setHeader("ETag", asset.etag);
    res.setHeader("Content-Type", /^(text\/|application\/(javascript|json|manifest\+json)|image\/svg)/.test(asset.type) ? `${asset.type}; charset=utf-8` : asset.type);
    if (asset.gz)
        res.setHeader("Vary", "Accept-Encoding");
    if (etagMatches(typeof req.headers["if-none-match"] === "string" ? req.headers["if-none-match"] : undefined, asset.etag)) {
        res.status(304).end();
        return;
    }
    const useGz = asset.gz !== null && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? ""));
    const body = useGz ? asset.gz : asset.raw;
    if (useGz)
        res.setHeader("Content-Encoding", "gzip");
    res.setHeader("Content-Length", String(body.byteLength));
    res.status(200);
    if (req.method === "HEAD")
        res.end();
    else
        res.end(body);
}
/**
 * Short-lived cache of rendered public HTML. Keys must include every input
 * that changes the markup (path, query, flags). Size-bounded so random query
 * strings cannot grow it without limit. Never used for /dashboard or any
 * response that reads a cookie.
 */
class HtmlCache {
    ttlMs;
    maxEntries;
    now;
    entries = new Map();
    constructor(ttlMs, maxEntries = 200, now = Date.now) {
        this.ttlMs = ttlMs;
        this.maxEntries = maxEntries;
        this.now = now;
    }
    live(key) {
        const hit = this.entries.get(key);
        if (!hit)
            return undefined;
        if (this.now() >= hit.expiresAt) {
            this.entries.delete(key);
            return undefined;
        }
        return hit;
    }
    get(key) {
        return this.live(key)?.html;
    }
    /** The entry's gzipped bytes, once a gzip-accepting request has produced them. */
    getGzip(key) {
        return this.live(key)?.gz;
    }
    /** Attach gzipped bytes to a live entry (ignored if it expired or was replaced meanwhile). */
    setGzip(key, html, gz) {
        const hit = this.live(key);
        if (hit && hit.html === html)
            hit.gz = gz;
    }
    set(key, html) {
        this.entries.delete(key);
        this.entries.set(key, { html, expiresAt: this.now() + this.ttlMs });
        while (this.entries.size > this.maxEntries) {
            const oldest = this.entries.keys().next().value;
            if (oldest === undefined)
                break;
            this.entries.delete(oldest);
        }
    }
    get size() {
        return this.entries.size;
    }
}
exports.HtmlCache = HtmlCache;
/** Stable cache key for a public page: path plus the sorted query string plus any extra varying inputs. */
function htmlCacheKey(path, query, extra = []) {
    const q = Object.keys(query).sort().map(k => {
        const v = query[k];
        return `${encodeURIComponent(k)}=${(Array.isArray(v) ? v : [v]).map(x => encodeURIComponent(String(x))).join(",")}`;
    }).join("&");
    return `${path}?${q}#${extra.join("|")}`;
}
