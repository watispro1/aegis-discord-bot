"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXPECTED_DISCORD_CODES = void 0;
exports.describeError = describeError;
exports.softFail = softFail;
/**
 * Rejection handler for Discord writes whose failure should not stop the
 * caller (a DM, a welcome post, a relay). It logs what failed and why, then
 * resolves to null, so `.catch(softFail("..."))` replaces a bare
 * `.catch(() => null)` without changing control flow.
 */
const logger_1 = require("./logger");
/** Discord error codes that are routine and only logged at debug level. */
exports.EXPECTED_DISCORD_CODES = new Set([
    10003, // Unknown Channel
    10007, // Unknown Member
    10008, // Unknown Message
    10013, // Unknown User
    50007, // Cannot send messages to this user (DMs closed)
]);
function describeError(err) {
    if (err && typeof err === "object") {
        const code = "code" in err && typeof err.code === "number" ? err.code : null;
        const message = "message" in err ? String(err.message) : String(err);
        return { code, text: code === null ? message : `${message} (code ${code})` };
    }
    return { code: null, text: String(err) };
}
function softFail(context, level = "warn") {
    return (err) => {
        const { code, text } = describeError(err);
        const routine = level === "debug" || (code !== null && exports.EXPECTED_DISCORD_CODES.has(code));
        (routine ? logger_1.logger.debug : logger_1.logger.warn)(`${context} failed: ${text}`);
        return null;
    };
}
