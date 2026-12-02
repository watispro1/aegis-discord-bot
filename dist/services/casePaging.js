"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASE_USER_ACTIONS = exports.MAX_CASES_BROWSABLE = exports.CASES_PER_PAGE = void 0;
exports.pageInfo = pageInfo;
exports.stepPage = stepPage;
exports.movePage = movePage;
exports.showJumpButtons = showJumpButtons;
exports.caseUserQuery = caseUserQuery;
exports.caseCountLabel = caseCountLabel;
exports.describeCaseFilter = describeCaseFilter;
exports.caseHistoryMore = caseHistoryMore;
/** Pure pagination helpers for /case user. */
const premium_1 = require("../config/premium");
exports.CASES_PER_PAGE = 5;
/** How many cases /case user loads for paging on a free server; Premium raises it (PREMIUM_LIMITS.caseHistory). */
exports.MAX_CASES_BROWSABLE = premium_1.PREMIUM_LIMITS.caseHistory.free;
function pageInfo(total, requestedPage, perPage = exports.CASES_PER_PAGE) {
    const size = Math.max(1, Math.floor(perPage));
    const totalPages = Math.max(1, Math.ceil(Math.max(0, total) / size));
    const page = Math.min(Math.max(0, Math.floor(requestedPage) || 0), totalPages - 1);
    const start = page * size;
    return {
        page,
        totalPages,
        start,
        end: Math.min(start + size, Math.max(0, total)),
        hasPrev: page > 0,
        hasNext: page < totalPages - 1,
    };
}
function stepPage(current, direction, total, perPage = exports.CASES_PER_PAGE) {
    return pageInfo(total, current + (direction === "next" ? 1 : -1), perPage).page;
}
/** Move to the first/previous/next/last page, clamped to the range. */
function movePage(current, move, total, perPage = exports.CASES_PER_PAGE) {
    const { totalPages } = pageInfo(total, 0, perPage);
    if (move === "first")
        return 0;
    if (move === "last")
        return totalPages - 1;
    return stepPage(current, move, total, perPage);
}
/** First/Last buttons only earn their place once there are more than two pages. */
function showJumpButtons(totalPages) {
    return totalPages > 2;
}
/** Case actions /case user can filter by (the same set /case search offers). */
exports.CASE_USER_ACTIONS = ["warn", "timeout", "untimeout", "kick", "ban", "softban", "unban", "temprole", "clearwarnings", "purge", "lock", "unlock"];
/** The Mongo filter behind /case user. Uses the (guildId, userId, createdAt) index. */
function caseUserQuery(guildId, userId, filter = {}) {
    const query = { guildId, userId };
    if (filter.action)
        query.action = filter.action;
    if (filter.hideRevoked)
        query.revoked = { $ne: true };
    return query;
}
/** "Case History for x (12)", or "(showing 100 of 240)" when the list was capped. */
function caseCountLabel(loaded, total) {
    return total > loaded ? `showing ${loaded} of ${total}` : String(loaded);
}
/** A human summary of the active filters for the embed footer, or "" when there are none. */
function describeCaseFilter(filter) {
    const parts = [];
    if (filter.action)
        parts.push(`action: ${filter.action}`);
    if (filter.hideRevoked)
        parts.push("revoked hidden");
    return parts.join(" · ");
}
/**
 * Footer note when /case user loaded only the newest cases. Points to the
 * dashboard's member filter and CSV download: /case export refuses a server
 * over its export cap outright, so it can't be relied on for the rest. Pure.
 */
function caseHistoryMore(loaded, total, upsell = "") {
    if (total <= loaded)
        return "";
    return `Newest ${loaded} loaded; the dashboard's Cases page, filtered to this member, has the rest as CSV.${upsell}`;
}
