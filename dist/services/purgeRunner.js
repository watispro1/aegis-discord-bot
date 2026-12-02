"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runPurge = runPurge;
exports.describePurgeSkips = describePurgeSkips;
const purgeFilters_1 = require("./purgeFilters");
/** Discord error code for a message that no longer exists. */
const UNKNOWN_MESSAGE = 10008;
function errorCode(err) {
    return err && typeof err === "object" && "code" in err ? err.code : undefined;
}
/**
 * Delete the given messages in batches of 100. Each batch is attempted on its
 * own, so a failure part way through still reports what was removed before it.
 */
async function runPurge(messages, ops, now = Date.now) {
    const out = { requested: messages.length, deleted: 0, alreadyGone: 0, tooOld: 0, failed: 0 };
    for (const batch of (0, purgeFilters_1.chunk)(messages)) {
        if (batch.length === 1) {
            try {
                await ops.deleteOne(batch[0]);
                out.deleted++;
            }
            catch (err) {
                if (errorCode(err) === UNKNOWN_MESSAGE)
                    out.alreadyGone++;
                else {
                    out.failed++;
                    ops.onBatchError?.(err, 1);
                }
            }
            continue;
        }
        const at = now();
        const tooOld = batch.filter((m) => !(0, purgeFilters_1.isBulkDeletable)(m.createdTimestamp, at)).length;
        try {
            const removed = new Set(await ops.bulkDelete(batch));
            const deleted = batch.filter((m) => removed.has(m.id)).length;
            out.deleted += deleted;
            out.tooOld += tooOld;
            out.alreadyGone += Math.max(0, batch.length - deleted - tooOld);
        }
        catch (err) {
            out.failed += batch.length;
            ops.onBatchError?.(err, batch.length);
        }
    }
    return out;
}
/** One line explaining why some selected messages were not deleted, or "" when all were. */
function describePurgeSkips(o) {
    return [
        o.alreadyGone > 0 ? `${o.alreadyGone} already gone` : null,
        o.tooOld > 0 ? `${o.tooOld} older than 14 days` : null,
        o.failed > 0 ? `${o.failed} failed` : null,
    ].filter(Boolean).join(", ");
}
