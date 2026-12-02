"use strict";
/**
 * Giveaway state transitions (end, reroll), each guarded by an atomic
 * conditional update so that of two concurrent transitions exactly one wins.
 *
 * Lifecycle of the guard fields:
 *   running       ended:false
 *   ending        ended:true,  winnersDrawn:false   (claimed by one end; winners being drawn)
 *   ended         ended:true,  winnersDrawn:true,  rerollSeq:N
 * Older documents have neither field; they count as fully ended with rerollSeq 0.
 *
 * - End claims `ended:false → ended:true, winnersDrawn:false` in one step, so a
 *   second end (button, command, dashboard or the scheduler's auto-end) finds
 *   nothing to claim. Winners are then written only while `winnersDrawn:false`,
 *   so they can never overwrite a reroll.
 * - Reroll refuses an "ending" giveaway and swaps winners only while
 *   `rerollSeq` still holds the value it read, bumping it in the same update.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRANSITION_MESSAGES = void 0;
exports.endClaimFilter = endClaimFilter;
exports.endClaimUpdate = endClaimUpdate;
exports.finalizeFilter = finalizeFilter;
exports.finalizeUpdate = finalizeUpdate;
exports.rerollFilter = rerollFilter;
exports.rerollUpdate = rerollUpdate;
exports.finalizeEnd = finalizeEnd;
exports.endTransition = endTransition;
exports.rerollTransition = rerollTransition;
exports.cancelTransition = cancelTransition;
exports.TRANSITION_MESSAGES = {
    notFound: "No active giveaway found with that message ID.",
    alreadyEnded: "This giveaway has already ended. Its winners stay as drawn; use Reroll if you want new ones.",
    ending: "This giveaway is ending right now. Give it a moment, then check the channel for the winners.",
    notEnded: "No completed giveaway found with that message ID.",
    nobodyLeft: "Every entrant has already won this giveaway; there is nobody new to draw.",
    rerollRace: "Someone else rerolled or ended this giveaway a moment ago. Check the channel for the current winners.",
    cancelled: "This giveaway was cancelled, so it has no winners to reroll.",
};
function endClaimFilter(guildId, messageId) {
    return { guildId, messageId, ended: false };
}
function endClaimUpdate(now) {
    return { $set: { ended: true, endedAt: now, winnersDrawn: false } };
}
function finalizeFilter(guildId, messageId) {
    return { guildId, messageId, ended: true, winnersDrawn: false };
}
function finalizeUpdate(winners) {
    return { $set: { winners, winnersDrawn: true, rerollSeq: 0 } };
}
/** Matches only a fully ended giveaway whose reroll counter still reads `seq` (missing counts as 0). */
function rerollFilter(guildId, messageId, seq) {
    return {
        guildId,
        messageId,
        ended: true,
        winnersDrawn: { $ne: false },
        cancelled: { $ne: true },
        rerollSeq: seq === 0 ? { $in: [0, null] } : seq,
    };
}
function rerollUpdate(previous, winners, seq) {
    return {
        $set: { winners, rerollSeq: seq + 1 },
        $addToSet: { previousWinners: { $each: previous } },
    };
}
/** Draw and store winners for a giveaway this caller has claimed (or one left half-ended by a crash). */
async function finalizeEnd(store, claimed, draw) {
    const winners = draw(claimed, claimed.winnerCount ?? 1, false);
    const done = await store.update(finalizeFilter(claimed.guildId, claimed.messageId), finalizeUpdate(winners));
    if (!done)
        return { ok: false, error: exports.TRANSITION_MESSAGES.alreadyEnded };
    return { ok: true, giveaway: done, winners };
}
/** End a running giveaway. Exactly one of several concurrent callers gets ok:true. */
async function endTransition(store, ids, draw, now = new Date()) {
    // The claim returns the document after `ended` flipped, so its entrant list
    // is final: entry only matches `ended:false`.
    const claimed = await store.update(endClaimFilter(ids.guildId, ids.messageId), endClaimUpdate(now));
    if (!claimed) {
        const current = await store.find({ guildId: ids.guildId, messageId: ids.messageId });
        if (!current)
            return { ok: false, error: exports.TRANSITION_MESSAGES.notFound };
        return { ok: false, error: current.winnersDrawn === false ? exports.TRANSITION_MESSAGES.ending : exports.TRANSITION_MESSAGES.alreadyEnded };
    }
    return finalizeEnd(store, claimed, draw);
}
/** Reroll an ended giveaway. Concurrent rerolls (or a reroll racing an end) cannot both win. */
async function rerollTransition(store, ids, count, draw) {
    const current = await store.find({ guildId: ids.guildId, messageId: ids.messageId, ended: true });
    if (!current)
        return { ok: false, error: exports.TRANSITION_MESSAGES.notEnded };
    if (current.winnersDrawn === false)
        return { ok: false, error: exports.TRANSITION_MESSAGES.ending };
    if (current.cancelled === true)
        return { ok: false, error: exports.TRANSITION_MESSAGES.cancelled };
    const seq = current.rerollSeq ?? 0;
    const winners = draw(current, count ?? current.winnerCount ?? 1, true);
    if (winners.length === 0)
        return { ok: false, error: exports.TRANSITION_MESSAGES.nobodyLeft };
    const swapped = await store.update(rerollFilter(ids.guildId, ids.messageId, seq), rerollUpdate(current.winners ?? [], winners, seq));
    if (!swapped)
        return { ok: false, error: exports.TRANSITION_MESSAGES.rerollRace };
    return { ok: true, giveaway: swapped, winners };
}
/**
 * Cancel a running giveaway: it ends with no winners and can never be
 * rerolled. Claims the same `ended:false` state an end does, so a cancel and
 * an end pressed together cannot both win.
 */
async function cancelTransition(store, ids, now = new Date()) {
    const claimed = await store.update(endClaimFilter(ids.guildId, ids.messageId), { $set: { ended: true, endedAt: now, winnersDrawn: true, cancelled: true, winners: [], rerollSeq: 0 } });
    if (claimed)
        return { ok: true, giveaway: claimed, winners: [] };
    const current = await store.find({ guildId: ids.guildId, messageId: ids.messageId });
    if (!current)
        return { ok: false, error: exports.TRANSITION_MESSAGES.notFound };
    return { ok: false, error: current.winnersDrawn === false ? exports.TRANSITION_MESSAGES.ending : exports.TRANSITION_MESSAGES.alreadyEnded };
}
