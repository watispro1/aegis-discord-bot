"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.toCaseView = toCaseView;
exports.findCaseOrWarning = findCaseOrWarning;
exports.recentWarningsForAutocomplete = recentWarningsForAutocomplete;
exports.caseColor = caseColor;
/**
 * Find a moderation case or, when no case has that ID, a warning. Warnings
 * live in their own collection, and /warn shows a warning ID that /case edit
 * already accepted, but /case view used to answer "No case" for it.
 */
const mongoose_1 = require("mongoose");
const mongo_1 = require("../../../database/mongo");
const embedStyle_1 = require("../../../utils/embedStyle");
/** Normalise a case or warning document into one shape. Pure. */
function toCaseView(raw, kind) {
    return {
        kind,
        id: String(raw._id),
        action: kind === "warning" ? "warn" : String(raw.action ?? "unknown"),
        userId: raw.userId,
        moderatorId: raw.moderatorId,
        reason: raw.reason || "No reason provided",
        details: raw.details ?? null,
        proofUrl: raw.proofUrl ?? null,
        revoked: Boolean(raw.revoked),
        revokedBy: raw.revokedBy ?? null,
        revokedAt: raw.revokedAt ? new Date(raw.revokedAt) : null,
        createdAt: new Date(raw.createdAt),
    };
}
async function findCaseOrWarning(guildId, id) {
    if (!(0, mongoose_1.isValidObjectId)(id))
        return null;
    const record = await mongo_1.ModerationCaseModel.findOne({ guildId, _id: id }).lean().catch(() => null);
    if (record)
        return toCaseView(record, "case");
    const warning = await mongo_1.WarningModel.findOne({ guildId, _id: id }).lean().catch(() => null);
    return warning ? toCaseView(warning, "warning") : null;
}
/** Recent warnings for the case_id autocomplete on view and edit (not delete, which removes cases only). */
async function recentWarningsForAutocomplete(guildId, limit) {
    const rows = await mongo_1.WarningModel.find({ guildId })
        .select("_id reason userId createdAt")
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean()
        .catch(() => []);
    return rows.map(w => ({ _id: w._id, action: "warn", reason: w.reason, userId: w.userId, createdAt: w.createdAt }));
}
/** Embed colour per action, so a case reads at a glance. Pure. */
function caseColor(action, revoked = false) {
    return (0, embedStyle_1.actionColor)(action, revoked);
}
