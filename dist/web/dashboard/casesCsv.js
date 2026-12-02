"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASE_CSV_COLUMNS = exports.CASE_EXPORT_MAX = void 0;
exports.csvCell = csvCell;
exports.casesToCsv = casesToCsv;
const premium_1 = require("../../config/premium");
/** Most rows one export holds on a free server, same as /case export; Premium raises it (PREMIUM_LIMITS.caseExport). */
exports.CASE_EXPORT_MAX = premium_1.PREMIUM_LIMITS.caseExport.free;
exports.CASE_CSV_COLUMNS = ["id", "kind", "action", "user_id", "moderator_id", "reason", "details", "proof_url", "revoked", "revoked_by", "revoked_at_utc", "created_at_utc"];
function csvCell(value) {
    let text = value === null || value === undefined ? "" : value instanceof Date ? value.toISOString() : String(value);
    if (/^[=+\-@\t\r]/.test(text))
        text = `'${text}`;
    return `"${text.replace(/"/g, '""')}"`;
}
function isoOrBlank(d) {
    return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : "";
}
function casesToCsv(records) {
    const lines = [exports.CASE_CSV_COLUMNS.join(",")];
    for (const r of records) {
        lines.push([
            r.id, r.kind, r.action, r.userId, r.moderatorId, r.reason, r.details, r.proofUrl,
            r.revoked ? "yes" : "no", r.revokedBy, isoOrBlank(r.revokedAt), isoOrBlank(r.createdAt),
        ].map(csvCell).join(","));
    }
    // CRLF line ends and a byte-order mark so Excel reads UTF-8 names correctly.
    return `\uFEFF${lines.join("\r\n")}\r\n`;
}
