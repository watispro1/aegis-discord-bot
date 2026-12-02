"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INTERACTION_RESPONSE_BUDGET_MS = void 0;
exports.withinDeadline = withinDeadline;
async function withinDeadline(promise, ms) {
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(() => resolve({ ok: false }), ms);
    });
    try {
        return await Promise.race([promise.then((value) => ({ ok: true, value })), timeout]);
    }
    finally {
        if (timer)
            clearTimeout(timer);
    }
}
/** How long a handler may spend before its first response; Discord allows 3 s. */
exports.INTERACTION_RESPONSE_BUDGET_MS = 2_000;
