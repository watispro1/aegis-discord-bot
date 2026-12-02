"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runLatest = runLatest;
exports.pendingLatestKeys = pendingLatestKeys;
const tails = new Map();
/**
 * Run `task` after every earlier task for `key`. With `coalesce` (default), a
 * call made while another coalescing task for the key is still waiting to
 * start returns that task's promise instead of queueing a duplicate. Pass
 * `coalesce: false` for a task that must run itself (closing a poll).
 */
function runLatest(key, task, opts = {}) {
    const coalesce = opts.coalesce ?? true;
    const current = tails.get(key);
    if (coalesce && current && !current.started && current.coalesce)
        return current.promise;
    const previous = current?.promise ?? Promise.resolve();
    const entry = { promise: Promise.resolve(), started: false, coalesce };
    entry.promise = previous
        .catch(() => undefined)
        .then(() => {
        entry.started = true;
        return task();
    })
        .finally(() => {
        if (tails.get(key) === entry)
            tails.delete(key);
    });
    tails.set(key, entry);
    return entry.promise;
}
/** Keys with work queued or running (tests, diagnostics). */
function pendingLatestKeys() {
    return tails.size;
}
