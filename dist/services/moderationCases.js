"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createModerationCase = void 0;
exports.addModerationCase = addModerationCase;
exports.addModerationCases = addModerationCases;
exports.revokeModerationCase = revokeModerationCase;
exports.editCaseReason = editCaseReason;
exports.getRecentCasesForGuild = getRecentCasesForGuild;
exports.getTopOffendersForGuild = getTopOffendersForGuild;
exports.getModerationCases = getModerationCases;
const mongoose_1 = require("mongoose");
const mongo_1 = require("../database/mongo");
const incidentHooks_1 = require("./incidentHooks");
const trustHooks_1 = require("./trustHooks");
const logger_1 = require("../utils/logger");
const rustClient_1 = require("../database/rustClient");
const aegisMirror_1 = require("./aegisMirror");
/**
 * Mirrors a case already saved in Mongo into AegisDB, keyed by its Mongo _id
 * (`case_ref`) so later revokes and edits from the bot find the same case and
 * a retried create is a no-op. Never throws; failures are logged and retried.
 */
function mirrorCase(id, input) {
    return (0, aegisMirror_1.mirrorToAegis)({
        key: `case:${input.guildId}`,
        label: `createCase ${input.guildId}/${id}`,
        run: () => (0, rustClient_1.getRustClient)().createCase(input.guildId, {
            case_ref: id,
            target_id: input.userId,
            target_tag: input.targetTag,
            mod_id: input.moderatorId,
            mod_tag: input.modTag,
            action: input.action,
            reason: input.reason,
            duration_ms: input.durationMs,
        }),
    });
}
function mirrorCasePatch(guildId, caseId, payload, what) {
    return (0, aegisMirror_1.mirrorToAegis)({
        key: `case:${guildId}`,
        label: `${what} ${guildId}/${caseId}`,
        run: async () => {
            const updated = await (0, rustClient_1.getRustClient)().patchCase(guildId, caseId, payload);
            if (!updated)
                throw new Error("case not in AegisDB yet");
        },
    });
}
async function addModerationCase(input) {
    try {
        const { targetTag: _t, modTag: _m, durationMs: _d, ...stored } = input;
        const doc = await mongo_1.ModerationCaseModel.create(stored);
        const id = String(doc._id);
        void mirrorCase(id, input);
        (0, incidentHooks_1.noteIncidentCase)(input.guildId, id, input.action, input.userId);
        (0, trustHooks_1.noteTrustChange)(input.guildId, input.userId);
        return id;
    }
    catch (error) {
        logger_1.logger.error(`Failed to record ${input.action} case for user ${input.userId}:`, error);
        return null;
    }
}
/**
 * Record many cases in one database round trip (bulk actions such as
 * /massban), instead of one insert per member. Returns the new case IDs in
 * input order, or an empty list when the write failed.
 */
async function addModerationCases(inputs) {
    if (!inputs.length)
        return [];
    try {
        const docs = await mongo_1.ModerationCaseModel.insertMany(inputs.map(({ targetTag: _t, modTag: _m, durationMs: _d, ...stored }) => stored), { ordered: false });
        const ids = docs.map(d => String(d._id));
        docs.forEach((doc, n) => {
            const input = inputs[n];
            void mirrorCase(String(doc._id), input);
            (0, incidentHooks_1.noteIncidentCase)(input.guildId, String(doc._id), input.action, input.userId);
            (0, trustHooks_1.noteTrustChange)(input.guildId, input.userId);
        });
        return ids;
    }
    catch (error) {
        logger_1.logger.error(`Failed to record ${inputs.length} bulk ${inputs[0].action} case(s):`, error);
        return [];
    }
}
/**
 * Mark a case revoked after its action was reversed (Undo button). The case is
 * kept for the paper trail. Returns false if missing or already revoked.
 */
async function revokeModerationCase(guildId, caseId, revokedBy) {
    try {
        const result = await mongo_1.ModerationCaseModel.findOneAndUpdate({ _id: caseId, guildId, revoked: { $ne: true } }, { $set: { revoked: true, revokedBy, revokedAt: new Date() } });
        if (result)
            (0, trustHooks_1.noteTrustChange)(guildId, String(result.userId ?? ""));
        if (result)
            void mirrorCasePatch(guildId, caseId, { revoked: true, revoked_by: revokedBy }, "revokeCase");
        return result !== null;
    }
    catch (error) {
        logger_1.logger.error(`Failed to revoke case ${caseId} in guild ${guildId}:`, error);
        return false;
    }
}
/**
 * Change the reason on a moderation case or, if no case has that ID, on a
 * warning (warnings live in their own collection). Shared by `/case edit` and
 * the web dashboard. Returns what was changed, or null when nothing matched.
 */
async function editCaseReason(guildId, caseId, reason) {
    if (!(0, mongoose_1.isValidObjectId)(caseId))
        return null;
    // Return the old documents so callers can log the previous reason.
    const record = await mongo_1.ModerationCaseModel.findOneAndUpdate({ guildId, _id: caseId }, { $set: { reason } }, { returnDocument: "before" }).catch(() => null);
    if (record) {
        void mirrorCasePatch(guildId, caseId, { reason }, "editCase");
        return { kind: "case", userId: record.userId, previousReason: record.reason };
    }
    const warning = await mongo_1.WarningModel.findOneAndUpdate({ guildId, _id: caseId }, { $set: { reason } }, { returnDocument: "before" }).catch(() => null);
    if (warning)
        return { kind: "warning", userId: warning.userId, previousReason: warning.reason };
    return null;
}
// Alias used by the escalation service
exports.createModerationCase = addModerationCase;
async function getRecentCasesForGuild(guildId, limit = 20) {
    const cases = await mongo_1.ModerationCaseModel.find({ guildId }).sort({ createdAt: -1 }).limit(limit).lean();
    return cases.map(entry => ({ ...entry, _id: String(entry._id) }));
}
async function getTopOffendersForGuild(guildId, limit = 10) {
    const results = await mongo_1.ModerationCaseModel.aggregate([
        { $match: { guildId } },
        { $group: { _id: "$userId", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: limit },
    ]);
    return results.map(r => ({ userId: String(r._id), count: r.count }));
}
async function getModerationCases(guildId, userId, limit = 10) {
    const [cases, warnings] = await Promise.all([
        mongo_1.ModerationCaseModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(limit).lean(),
        mongo_1.WarningModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(limit).lean(),
    ]);
    const moderationCases = cases.map((entry) => ({
        ...entry,
        _id: String(entry._id),
    }));
    const warningCases = warnings.map((warning) => ({
        _id: String(warning._id),
        guildId: warning.guildId,
        userId: warning.userId,
        moderatorId: warning.moderatorId,
        action: "warn",
        reason: warning.reason,
        details: null,
        proofUrl: warning.proofUrl ?? null,
        revoked: warning.revoked === true,
        createdAt: warning.createdAt,
    }));
    return moderationCases
        .concat(warningCases)
        .sort((left, right) => new Date(right.createdAt).getTime() - new Date(left.createdAt).getTime())
        .slice(0, limit);
}
