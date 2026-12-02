"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StatusNoticeModel = exports.STATIC_NOTICES = void 0;
exports.visibleNotices = visibleNotices;
exports.noticeOpen = noticeOpen;
exports.loadNotices = loadNotices;
/**
 * Incident and maintenance notices for the public status page.
 *
 * Two sources, merged: the STATIC_NOTICES list below (edit and deploy) and the
 * `statusnotices` Mongo collection (insert a document from Atlas to post one
 * without a deploy). Both are public: never put internal hostnames, IPs or
 * secrets in a notice. Reads are cached for a minute and skipped entirely
 * while the database is down.
 */
const mongoose_1 = __importDefault(require("mongoose"));
require("../database/querySafety");
/** Notices shipped with the code. Newest first. */
exports.STATIC_NOTICES = [];
const StatusNoticeSchema = new mongoose_1.default.Schema({
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, default: "", maxlength: 1000 },
    kind: { type: String, enum: ["incident", "maintenance"], default: "incident" },
    severity: { type: String, enum: ["minor", "major", "info"], default: "minor" },
    startsAt: { type: Date, default: Date.now },
    endsAt: { type: Date, default: null },
    resolvedAt: { type: Date, default: null },
}, { versionKey: false });
StatusNoticeSchema.index({ startsAt: -1 });
exports.StatusNoticeModel = mongoose_1.default.models.StatusNotice ?? mongoose_1.default.model("StatusNotice", StatusNoticeSchema);
const RESOLVED_VISIBLE_MS = 7 * 86_400_000;
function clean(raw) {
    const date = (v) => (v instanceof Date || typeof v === "string" || typeof v === "number") && !Number.isNaN(new Date(v).getTime()) ? new Date(v) : null;
    const title = typeof raw.title === "string" ? raw.title.trim().slice(0, 120) : "";
    const startsAt = date(raw.startsAt);
    if (!title || !startsAt)
        return null;
    return {
        title,
        body: typeof raw.body === "string" ? raw.body.slice(0, 1000) : "",
        kind: raw.kind === "maintenance" ? "maintenance" : "incident",
        severity: raw.severity === "major" || raw.severity === "info" ? raw.severity : "minor",
        startsAt,
        endsAt: date(raw.endsAt),
        resolvedAt: date(raw.resolvedAt),
    };
}
/**
 * Notices worth showing now: open incidents, maintenance that has not ended,
 * and anything resolved or finished in the last 7 days. Newest first, max 10.
 */
function visibleNotices(all, nowMs) {
    return all
        .map(n => clean(n))
        .filter((n) => n !== null)
        .filter(n => {
        const closedAt = n.resolvedAt ?? (n.kind === "maintenance" ? n.endsAt : null);
        return !closedAt || nowMs - closedAt.getTime() < RESOLVED_VISIBLE_MS;
    })
        .sort((a, b) => b.startsAt.getTime() - a.startsAt.getTime())
        .slice(0, 10);
}
/** Whether a notice is still open (unresolved incident, or maintenance under way or upcoming). */
function noticeOpen(n, nowMs) {
    if (n.resolvedAt)
        return false;
    if (n.kind === "maintenance")
        return !n.endsAt || n.endsAt.getTime() > nowMs;
    return true;
}
let cache = null;
async function loadNotices(nowMs = Date.now()) {
    if (mongoose_1.default.connection?.readyState === 1 && (!cache || nowMs - cache.at > 60_000)) {
        try {
            const rows = (await exports.StatusNoticeModel.find({}).sort({ startsAt: -1 }).limit(25).lean().maxTimeMS(2000));
            cache = { at: nowMs, rows };
        }
        catch {
            cache = { at: nowMs, rows: cache?.rows ?? [] };
        }
    }
    return visibleNotices([...exports.STATIC_NOTICES, ...(cache?.rows ?? [])], nowMs);
}
