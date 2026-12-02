"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SOFTBAN_BANNED_DURING_CONFIRM = exports.SOFTBAN_BAN_UNKNOWN = exports.SOFTBAN_DEFAULT_DAYS = exports.SOFTBAN_MAX_DAYS = exports.SOFTBAN_MIN_DAYS = void 0;
exports.softbanDeleteSeconds = softbanDeleteSeconds;
exports.lookupBanStatus = lookupBanStatus;
exports.softbanBlock = softbanBlock;
exports.softbanRecheckBlock = softbanRecheckBlock;
exports.softbanBanReason = softbanBanReason;
exports.softbanUnbanReason = softbanUnbanReason;
/** Pure rules for /softban: message-deletion window, who can be softbanned, and the audit reasons. */
const safeText_1 = require("../../../utils/safeText");
const timedActions_1 = require("../../../services/timedActions");
exports.SOFTBAN_MIN_DAYS = 1;
exports.SOFTBAN_MAX_DAYS = 7;
exports.SOFTBAN_DEFAULT_DAYS = 1;
/** Seconds of messages to delete for `delete_messages` (1 to 7 days, default 1). */
function softbanDeleteSeconds(days) {
    const d = days === null || !Number.isInteger(days) ? exports.SOFTBAN_DEFAULT_DAYS : Math.min(exports.SOFTBAN_MAX_DAYS, Math.max(exports.SOFTBAN_MIN_DAYS, days));
    return d * 86_400;
}
/**
 * Looks up whether the user is banned. Only Discord's Unknown Ban error means
 * "not banned"; any other failure (rate limit, outage, missing access) is
 * "unknown", so a real ban is never mistaken for none.
 */
async function lookupBanStatus(fetchBan) {
    try {
        const ban = await fetchBan();
        return ban ? "banned" : "unknown";
    }
    catch (err) {
        return (0, timedActions_1.isUnknownBanError)(err) ? "not_banned" : "unknown";
    }
}
exports.SOFTBAN_BAN_UNKNOWN = "⚠️ I couldn't check whether that user is already banned, so nothing was done. Try again in a moment.";
exports.SOFTBAN_BANNED_DURING_CONFIRM = "ℹ️ That user was banned while you were confirming. Nothing was done.";
/**
 * Why this softban can't go ahead, or null. A member who is already banned is
 * refused: the unban half would lift their real ban. So is one whose ban
 * status couldn't be checked.
 */
function softbanBlock(input) {
    if (input.targetId === input.actorId)
        return "❌ You cannot softban yourself.";
    if (input.botId && input.targetId === input.botId)
        return "❌ You cannot softban me.";
    if (input.ownerId && input.targetId === input.ownerId)
        return "❌ You cannot softban the server owner.";
    if (input.banStatus === "banned")
        return "ℹ️ That user is already banned. A softban would lift their ban, so nothing was done.";
    if (input.banStatus === "unknown")
        return exports.SOFTBAN_BAN_UNKNOWN;
    return null;
}
/** Message for the re-check after confirmation, or null when the softban may go ahead. */
function softbanRecheckBlock(banStatus) {
    if (banStatus === "banned")
        return exports.SOFTBAN_BANNED_DURING_CONFIRM;
    if (banStatus === "unknown")
        return exports.SOFTBAN_BAN_UNKNOWN;
    return null;
}
function softbanBanReason(reason, moderatorTag) {
    return (0, safeText_1.auditReason)(`Softban: ${reason} | By ${moderatorTag}`);
}
function softbanUnbanReason(moderatorTag) {
    return (0, safeText_1.auditReason)(`Softban: lifting the ban, messages cleared | By ${moderatorTag}`);
}
