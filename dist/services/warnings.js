"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.NOT_REVOKED = void 0;
exports.addWarning = addWarning;
exports.getWarningsForUser = getWarningsForUser;
exports.clearWarningsForUser = clearWarningsForUser;
exports.getWarningRecordsForUser = getWarningRecordsForUser;
exports.deleteWarningsByIds = deleteWarningsByIds;
exports.countWarningRecords = countWarningRecords;
exports.describeWarningRecords = describeWarningRecords;
exports.getTotalWarningCount = getTotalWarningCount;
exports.removeWarning = removeWarning;
exports.revokeWarning = revokeWarning;
const mongo_1 = require("../database/mongo");
const trustHooks_1 = require("./trustHooks");
const rustClient_1 = require("../database/rustClient");
const aegisMirror_1 = require("./aegisMirror");
/** Mongo filter that leaves out warnings reversed with the /warn Undo button. */
exports.NOT_REVOKED = { revoked: { $ne: true } };
async function addWarning(guildId, userId, moderatorId, reason, proofUrl = null) {
    const warning = await mongo_1.WarningModel.create({
        guildId,
        userId,
        moderatorId,
        reason,
        proofUrl,
    });
    const obj = warning.toObject();
    (0, trustHooks_1.noteTrustChange)(guildId, userId);
    // Best-effort mirror to AegisDB (Mongo stays the source of truth). The Mongo
    // _id is the AegisDB warning id, so a retried write overwrites, never duplicates.
    const warnRef = String(warning._id);
    void (0, aegisMirror_1.mirrorToAegis)({
        key: `warn:${guildId}:${userId}`,
        label: `createWarning ${guildId}/${warnRef}`,
        run: () => (0, rustClient_1.getRustClient)().createWarning(guildId, {
            warn_ref: warnRef,
            user_id: userId,
            mod_id: moderatorId,
            reason,
            proof_url: proofUrl,
        }),
    });
    return { ...obj, _id: String(warning._id) };
}
/** Active (not revoked) warnings for a member, newest first. */
async function getWarningsForUser(guildId, userId) {
    const warnings = await mongo_1.WarningModel.find({ guildId, userId, ...exports.NOT_REVOKED }).sort({ createdAt: -1 }).limit(500).lean();
    return warnings;
}
async function clearWarningsForUser(guildId, userId) {
    const result = await mongo_1.WarningModel.deleteMany({ guildId, userId });
    if (result.deletedCount)
        (0, trustHooks_1.noteTrustChange)(guildId, userId);
    return result.deletedCount || 0;
}
/**
 * Every warning record for a member, newest first, revoked ones included.
 * This is the full set /clearwarnings deletes, so its confirmation can show
 * exactly what goes.
 */
async function getWarningRecordsForUser(guildId, userId) {
    const warnings = await mongo_1.WarningModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(1000).lean();
    return warnings;
}
/** Delete exactly these warning records (scoped to the guild and member). Returns how many were deleted. */
async function deleteWarningsByIds(guildId, userId, ids) {
    if (ids.length === 0)
        return 0;
    const result = await mongo_1.WarningModel.deleteMany({ guildId, userId, _id: { $in: ids } });
    if (result.deletedCount)
        (0, trustHooks_1.noteTrustChange)(guildId, userId);
    return result.deletedCount || 0;
}
/** Split warning records into active and revoked (undone) ones. */
function countWarningRecords(records) {
    const revoked = records.filter(r => r.revoked === true).length;
    return { active: records.length - revoked, revoked, total: records.length };
}
/**
 * Human wording for a set of warning records, e.g. "**3** warning(s)" or
 * "**4** warning record(s) (**3** active, **1** revoked)". Pass `bold: false`
 * for plain text (case details).
 */
function describeWarningRecords(c, bold = true) {
    const b = (n) => (bold ? `**${n}**` : String(n));
    if (c.revoked === 0)
        return `${b(c.active)} warning(s)`;
    if (c.active === 0)
        return `${b(c.revoked)} revoked warning record(s)`;
    return `${b(c.total)} warning record(s) (${b(c.active)} active, ${b(c.revoked)} revoked)`;
}
/**
 * Count a member's active warnings. When `since` is given, only warnings
 * issued at or after that time count (used for escalation warning expiry).
 */
async function getTotalWarningCount(guildId, userId, since = null) {
    return await mongo_1.WarningModel.countDocuments({
        guildId,
        userId,
        ...exports.NOT_REVOKED,
        ...(since ? { createdAt: { $gte: since } } : {}),
    });
}
async function removeWarning(guildId, warningId) {
    const result = await mongo_1.WarningModel.findOneAndDelete({ _id: warningId, guildId });
    if (result)
        (0, trustHooks_1.noteTrustChange)(guildId, String(result.userId ?? ""));
    return result !== null;
}
/** Mark a warning revoked (kept for the record). Returns false if missing or already revoked. */
async function revokeWarning(guildId, warningId, revokedBy) {
    const result = await mongo_1.WarningModel.findOneAndUpdate({ _id: warningId, guildId, ...exports.NOT_REVOKED }, { $set: { revoked: true, revokedBy, revokedAt: new Date() } });
    if (result)
        (0, trustHooks_1.noteTrustChange)(guildId, String(result.userId ?? ""));
    return result !== null;
}
