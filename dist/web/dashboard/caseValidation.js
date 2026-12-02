"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPEAL_REVIEW_NOTE_MAX = exports.APPEAL_FILTERS = exports.CASE_QUERY_MAX = exports.CASE_PAGE_SIZES = exports.CASE_TYPES = exports.CASE_REASON_MAX = void 0;
exports.parseCaseReason = parseCaseReason;
exports.isoDay = isoDay;
exports.caseDateRange = caseDateRange;
exports.parseCaseFilter = parseCaseFilter;
exports.parseRevoke = parseRevoke;
exports.parseAppealFilter = parseAppealFilter;
exports.parseAppealReview = parseAppealReview;
/** Cases and appeals: filters from the query string, reason edits, revokes and appeal reviews. */
const formFields_1 = require("./formFields");
exports.CASE_REASON_MAX = 512;
function parseCaseReason(body) {
    const reason = (0, formFields_1.field)(body, "reason");
    if (reason === "")
        return { ok: false, errors: { reason: "Write a reason." } };
    if (reason.length > exports.CASE_REASON_MAX) {
        return { ok: false, errors: { reason: `Keep the reason under ${exports.CASE_REASON_MAX} characters (it is ${reason.length}).` } };
    }
    return { ok: true, value: reason };
}
exports.CASE_TYPES = ["warn", "kick", "ban", "softban", "timeout", "untimeout", "temprole", "unban", "clearwarnings", "purge", "lock", "unlock"];
/** A real calendar day written as YYYY-MM-DD, or null. */
function isoDay(value) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value))
        return null;
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value ? value : null;
}
/** The createdAt bounds for a filter's day range: from 00:00 UTC on `from` to the end of `to`. */
function caseDateRange(filter) {
    if (!filter.from && !filter.to)
        return null;
    return {
        ...(filter.from ? { $gte: new Date(`${filter.from}T00:00:00Z`) } : {}),
        ...(filter.to ? { $lt: new Date(new Date(`${filter.to}T00:00:00Z`).getTime() + 86_400_000) } : {}),
    };
}
/** Page sizes offered on the Cases page. */
exports.CASE_PAGE_SIZES = [10, 25, 50, 100];
exports.CASE_QUERY_MAX = 100;
/** Filters from the query string. Anything malformed is dropped rather than rejected. */
function parseCaseFilter(query) {
    const pick = (key) => {
        const raw = query?.[key];
        const value = Array.isArray(raw) ? raw[0] : raw;
        return typeof value === "string" ? value.trim() : "";
    };
    // Accept a pasted mention (<@123> or <@!123>) as well as a bare ID.
    const id = (value) => value.replace(/^<@!?(\d+)>$/, "$1");
    const type = pick("type");
    const user = id(pick("user"));
    const mod = id(pick("moderator"));
    const page = Number(pick("page"));
    const per = Number(pick("per"));
    const q = pick("q").replace(/\s+/g, " ").slice(0, exports.CASE_QUERY_MAX);
    let from = isoDay(pick("from"));
    let to = isoDay(pick("to"));
    if (from && to && from > to)
        [from, to] = [to, from];
    return {
        type: exports.CASE_TYPES.includes(type) ? type : null,
        userId: /^\d{17,20}$/.test(user) ? user : null,
        moderatorId: /^\d{17,20}$/.test(mod) ? mod : null,
        query: q || null,
        page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
        // Only a non-default allowed size is kept, so the default filter shape is unchanged.
        ...(per !== 25 && exports.CASE_PAGE_SIZES.includes(per) ? { per } : {}),
        ...(from ? { from } : {}),
        ...(to ? { to } : {}),
    };
}
/** Revoke form: whether to also lift the ban in Discord. */
function parseRevoke(body) {
    return { unban: (0, formFields_1.checkbox)(body, "unban") };
}
exports.APPEAL_FILTERS = ["pending", "approved", "denied", "expired", "all"];
function parseAppealFilter(query) {
    const raw = query?.status;
    const value = typeof raw === "string" ? raw : "";
    const page = Number(typeof query?.page === "string" ? query.page : "");
    return {
        status: exports.APPEAL_FILTERS.includes(value) ? value : "pending",
        page: Number.isInteger(page) && page >= 1 && page <= 10_000 ? page : 1,
    };
}
exports.APPEAL_REVIEW_NOTE_MAX = 512;
function parseAppealReview(body) {
    const errors = new formFields_1.Errors();
    const decisionRaw = (0, formFields_1.field)(body, "decision");
    if (decisionRaw !== "approved" && decisionRaw !== "denied")
        errors.add("decision", "Pick approve or deny.");
    const note = (0, formFields_1.optionalText)(body, "note", exports.APPEAL_REVIEW_NOTE_MAX, "note", errors);
    return (0, formFields_1.finish)(errors, { decision: decisionRaw === "approved" ? "approved" : "denied", note });
}
