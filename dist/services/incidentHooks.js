"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setIncidentSink = setIncidentSink;
exports.noteIncidentCase = noteIncidentCase;
exports.noteIncidentDeletes = noteIncidentDeletes;
let sink = null;
function setIncidentSink(fn) {
    sink = fn;
}
/** A moderation case was recorded. */
function noteIncidentCase(guildId, caseId, action, userId) {
    if (!sink || !caseId)
        return;
    void Promise.resolve(sink(guildId, { at: new Date(), kind: "case", text: `Case ${caseId}: ${action} for ${userId}`, userId, caseId }, { cases: 1 }, caseId)).catch(() => undefined);
}
/** Messages were deleted (automod or purge). */
function noteIncidentDeletes(guildId, count, source, userId) {
    if (!sink || !(count > 0))
        return;
    void Promise.resolve(sink(guildId, { at: new Date(), kind: "delete", text: `${count} message(s) deleted by ${source}`, userId: userId ?? null }, { deleted: count })).catch(() => undefined);
}
