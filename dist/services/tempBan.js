"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.clearTimedUnbans = clearTimedUnbans;
exports.scheduleTimedUnban = scheduleTimedUnban;
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const timedActions_1 = require("./timedActions");
/**
 * Cancel any pending automatic unban for a member: a new ban replaces a
 * temporary one, and a manual unban or undo makes it moot. Without this an old
 * temporary ban's timer could lift a later permanent ban.
 */
async function clearTimedUnbans(guildId, userId) {
    const ids = await (0, scheduler_1.deleteTasksForCreatorInGuild)(guildId, userId, "timed_unban");
    for (const id of ids)
        (0, schedulerRunner_1.cancelTask)(id);
    return ids.length;
}
async function scheduleTimedUnban(client, input) {
    const task = await (0, scheduler_1.createTask)(input.guildId, input.channelId, input.userId, "timed_unban", (0, timedActions_1.encodeTimedUnban)(input.payload), input.executeAt);
    (0, schedulerRunner_1.scheduleTask)(client, task);
}
