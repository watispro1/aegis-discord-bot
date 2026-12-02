"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeByKey = serializeByKey;
/** Runs tasks that share a key one at a time, in arrival order; different keys run in parallel. */
const inFlight = new Map();
function serializeByKey(key, task) {
    const previous = inFlight.get(key) ?? Promise.resolve();
    const next = previous.then(task, task);
    const tracked = next.catch(() => undefined).finally(() => {
        if (inFlight.get(key) === tracked)
            inFlight.delete(key);
    });
    inFlight.set(key, tracked);
    return next;
}
