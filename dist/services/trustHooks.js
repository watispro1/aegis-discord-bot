"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setTrustChangeSink = setTrustChangeSink;
exports.noteTrustChange = noteTrustChange;
let sink = null;
function setTrustChangeSink(fn) {
    sink = fn;
}
/** A case or warning for this member was added, revoked or removed. */
function noteTrustChange(guildId, userId) {
    if (!sink || !userId)
        return;
    try {
        sink(guildId, userId);
    }
    catch {
        // The sink only queues work; a failure there must never break the moderation action.
    }
}
