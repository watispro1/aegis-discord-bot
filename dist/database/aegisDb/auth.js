"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isDevEnvironment = isDevEnvironment;
exports.constantTimeEquals = constantTimeEquals;
exports.presentedSecret = presentedSecret;
exports.isAuthorized = isAuthorized;
/**
 * Shared-secret checks for AegisDB and the backend stats endpoint.
 * One variable, AEGIS_BACKEND_SECRET, is used by the bot and this engine.
 */
const node_crypto_1 = require("node:crypto");
/** True only when BOT_ENV (else NODE_ENV) says development or test. */
function isDevEnvironment(env = process.env) {
    const mode = env.BOT_ENV || env.NODE_ENV || "";
    return mode === "development" || mode === "test";
}
/** Constant-time comparison (hashing first makes the lengths equal). */
function constantTimeEquals(provided, expected) {
    const a = (0, node_crypto_1.createHash)("sha256").update(provided, "utf8").digest();
    const b = (0, node_crypto_1.createHash)("sha256").update(expected, "utf8").digest();
    return (0, node_crypto_1.timingSafeEqual)(a, b) && provided.length === expected.length;
}
/** The secret a request presents in `x-aegis-secret` or `Authorization: Bearer`. */
function presentedSecret(headers) {
    const header = headers["x-aegis-secret"];
    if (typeof header === "string" && header)
        return header;
    const auth = headers.authorization;
    return typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : "";
}
/**
 * Whether a request carries the admin secret. With `allowWhenUnset`, an empty
 * configured secret lets everything through (development only: the server
 * refuses to start without a secret elsewhere).
 */
function isAuthorized(headers, secret, allowWhenUnset = false) {
    if (!secret)
        return allowWhenUnset;
    const provided = presentedSecret(headers);
    return provided.length > 0 && constantTimeEquals(provided, secret);
}
