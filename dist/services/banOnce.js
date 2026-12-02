"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.banOnce = banOnce;
/**
 * Ban a user once even when two moderators (or /ban and the dashboard) confirm
 * at the same moment. Bans of one user in one server run one at a time in this
 * process, and each checks Discord's ban list first, so the second one sees the
 * first ban and records no second case or appeal code.
 */
const keyedQueue_1 = require("../utils/keyedQueue");
/** Runs `ban` only when the user is not banned yet; `ban` does the Discord call (and anything that must come before it). */
async function banOnce(guild, userId, ban) {
    let result = { ok: false, reason: "already_banned" };
    await (0, keyedQueue_1.serializeByKey)(`ban:${guild.id}:${userId}`, async () => {
        if (await guild.bans.fetch(userId).catch(() => null))
            return;
        result = { ok: true, value: await ban() };
    });
    return result;
}
