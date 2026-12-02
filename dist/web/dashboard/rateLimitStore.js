"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.decide = decide;
exports.windowStartFor = windowStartFor;
exports.hashClientKey = hashClientKey;
exports.memoryRateLimitStore = memoryRateLimitStore;
exports.mongoRateLimitStore = mongoRateLimitStore;
exports.rateLimitStoreKind = rateLimitStoreKind;
exports.rateLimitStoreFromEnv = rateLimitStoreFromEnv;
/**
 * Where dashboard rate-limit counters live. The default is the in-memory
 * RateLimiter: one process, no database round trip on every dashboard
 * request. Set RATE_LIMIT_STORE=mongo when running several instances so they
 * share one count (DashboardRateLimitModel, with an in-memory fallback).
 *
 * Windows are fixed and aligned to the clock (floor(now / window)), so two
 * processes agree on which window a request belongs to without talking to
 * each other.
 */
const node_crypto_1 = require("node:crypto");
const mongo_1 = require("../../database/mongo");
const logger_1 = require("../../utils/logger");
const security_1 = require("./security");
/** Pure decision from a window's count, shared by the stores and unit-tested. */
function decide(count, limit, windowStart, windowMs, nowMs) {
    if (count <= limit)
        return { allowed: true, retryAfterSeconds: 0 };
    return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000)) };
}
function windowStartFor(nowMs, windowMs) {
    return Math.floor(nowMs / windowMs) * windowMs;
}
/** Client addresses are hashed before they reach the database. */
function hashClientKey(key) {
    return (0, node_crypto_1.createHash)("sha256").update(`aegis-dashboard-rl\n${key}`).digest("hex").slice(0, 32);
}
function memoryRateLimitStore() {
    const limiters = new Map();
    return {
        async hit(bucket, key, limit, windowMs, nowMs) {
            const id = `${bucket}:${limit}:${windowMs}`;
            let limiter = limiters.get(id);
            if (!limiter) {
                limiter = new security_1.RateLimiter(limit, windowMs);
                limiters.set(id, limiter);
            }
            return limiter.hit(key, nowMs);
        },
    };
}
/**
 * Mongo-backed counters with a TTL index. If Mongo is unreachable the request
 * is counted in memory instead, so an outage degrades to the old per-process
 * limits rather than refusing every request or dropping the limit entirely.
 */
function mongoRateLimitStore() {
    const fallback = memoryRateLimitStore();
    let lastWarn = 0;
    return {
        async hit(bucket, key, limit, windowMs, nowMs) {
            const start = windowStartFor(nowMs, windowMs);
            const _id = `${bucket}:${hashClientKey(key)}:${start}`;
            const bump = () => mongo_1.DashboardRateLimitModel.findOneAndUpdate({ _id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(start + windowMs + 60_000) } }, { upsert: true, returnDocument: "after", lean: true });
            try {
                let doc;
                try {
                    doc = await bump();
                }
                catch (err) {
                    // Two first requests in the same window can race on the upsert; the loser retries once.
                    if (err?.code !== 11000)
                        throw err;
                    doc = await bump();
                }
                return decide(Number(doc?.count ?? 1), limit, start, windowMs, nowMs);
            }
            catch (err) {
                if (nowMs - lastWarn > 60_000) {
                    lastWarn = nowMs;
                    logger_1.logger.warn(`Dashboard rate limit store unavailable, counting in memory: ${err?.message ?? err}`);
                }
                return fallback.hit(bucket, key, limit, windowMs, nowMs);
            }
        },
    };
}
/** RATE_LIMIT_STORE: "mongo" opts in to shared counters; anything else (or unset) is memory. */
function rateLimitStoreKind(env = process.env) {
    return env.RATE_LIMIT_STORE?.trim().toLowerCase() === "mongo" ? "mongo" : "memory";
}
/** The dashboard's rate-limit store for this deployment. Memory unless RATE_LIMIT_STORE=mongo. */
function rateLimitStoreFromEnv(env = process.env) {
    const kind = rateLimitStoreKind(env);
    if (kind === "mongo") {
        logger_1.logger.info("Dashboard rate limits: shared Mongo counters (RATE_LIMIT_STORE=mongo)");
        return mongoRateLimitStore();
    }
    return memoryRateLimitStore();
}
