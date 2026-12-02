"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SLOWMODE_FOR_PRESETS = exports.SLOWMODE_REVERT_MIN_SECONDS = exports.SLOWMODE_REVERT_MAX_SECONDS = void 0;
exports.encodeSlowmodeRevert = encodeSlowmodeRevert;
exports.decodeSlowmodeRevert = decodeSlowmodeRevert;
exports.slowmodeRevertDecision = slowmodeRevertDecision;
exports.slowmodeForProblem = slowmodeForProblem;
exports.clearSlowmodeReverts = clearSlowmodeReverts;
exports.pendingSlowmodeRevert = pendingSlowmodeRevert;
exports.scheduleSlowmodeRevert = scheduleSlowmodeRevert;
exports.performSlowmodeRevert = performSlowmodeRevert;
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const logging_1 = require("./logging");
const channels_1 = require("../utils/channels");
const duration_1 = require("../utils/duration");
const safeText_1 = require("../utils/safeText");
const logger_1 = require("../utils/logger");
/** Longest a timed slowmode can run before reverting. */
exports.SLOWMODE_REVERT_MAX_SECONDS = 7 * 86_400;
exports.SLOWMODE_REVERT_MIN_SECONDS = 60;
exports.SLOWMODE_FOR_PRESETS = [
    { name: "15 minutes", value: "15m" },
    { name: "30 minutes", value: "30m" },
    { name: "1 hour", value: "1h" },
    { name: "2 hours", value: "2h" },
    { name: "6 hours", value: "6h" },
    { name: "12 hours", value: "12h" },
    { name: "1 day", value: "1d" },
    { name: "3 days", value: "3d" },
    { name: "1 week", value: "7d" },
];
function encodeSlowmodeRevert(p) {
    return JSON.stringify(p);
}
function decodeSlowmodeRevert(raw) {
    try {
        const o = JSON.parse(raw);
        const ok = (n) => typeof n === "number" && Number.isInteger(n) && n >= 0 && n <= 21_600;
        if (!ok(o.previousRate) || !ok(o.appliedRate))
            return null;
        return { previousRate: o.previousRate, appliedRate: o.appliedRate, moderatorTag: typeof o.moderatorTag === "string" ? o.moderatorTag : "a moderator" };
    }
    catch {
        return null;
    }
}
/** What a due revert does with the channel's current rate. Pure. */
function slowmodeRevertDecision(currentRate, payload) {
    if (currentRate === payload.previousRate)
        return "already";
    if (currentRate !== payload.appliedRate)
        return "changed-since";
    return "revert";
}
/** Why a `for` length can't be used, or null. Pure. */
function slowmodeForProblem(seconds, newRate, previousRate) {
    if (seconds === null)
        return "`for` isn't a duration. Try 30m, 2h, 1d or 3 days.";
    if (seconds < exports.SLOWMODE_REVERT_MIN_SECONDS)
        return "`for` must be at least 1 minute.";
    if (seconds > exports.SLOWMODE_REVERT_MAX_SECONDS)
        return "`for` can be at most 7 days.";
    if (newRate === previousRate)
        return `Slowmode is already ${newRate === 0 ? "off" : "at that rate"} there, so there's nothing to change back.`;
    return null;
}
/** Drop any pending revert for this channel (a new slowmode replaces it). Returns how many were removed. */
async function clearSlowmodeReverts(guildId, channelId) {
    const pending = await (0, scheduler_1.getTasksForChannel)(guildId, channelId, "slowmode_revert").catch(() => []);
    for (const t of pending) {
        (0, schedulerRunner_1.cancelTask)(t.id);
        await (0, scheduler_1.deleteTask)(guildId, t.id).catch(() => false);
    }
    return pending.length;
}
async function pendingSlowmodeRevert(guildId, channelId) {
    const pending = await (0, scheduler_1.getTasksForChannel)(guildId, channelId, "slowmode_revert").catch(() => []);
    return pending[0] ?? null;
}
async function scheduleSlowmodeRevert(client, guildId, channelId, payload, at) {
    await clearSlowmodeReverts(guildId, channelId);
    // creatorId is the channel, like timed_unban uses the banned user: one revert per channel.
    const task = await (0, scheduler_1.createTask)(guildId, channelId, channelId, "slowmode_revert", encodeSlowmodeRevert(payload), at);
    (0, schedulerRunner_1.scheduleTask)(client, task);
    return task;
}
/** Run a due revert. Throws when the edit fails so the scheduler's retry path runs. */
async function performSlowmodeRevert(client, task) {
    const payload = decodeSlowmodeRevert(task.payload);
    if (!payload) {
        logger_1.logger.warn(`Task ${task.id}: unreadable slowmode revert payload — removing task.`);
        return;
    }
    const channel = await client.channels.fetch(task.channelId).catch(() => null);
    if (!channel || channel.isDMBased() || !("setRateLimitPerUser" in channel) || channel.guild.id !== task.guildId) {
        logger_1.logger.warn(`Task ${task.id}: slowmode revert target ${task.channelId} is gone — removing task.`);
        return;
    }
    if ((0, channels_1.isObfuscatedChannel)(channel))
        throw new Error(`Slowmode revert target ${task.channelId} is hidden from Aegis (no View Channel).`);
    const current = channel.rateLimitPerUser ?? 0;
    const decision = slowmodeRevertDecision(current, payload);
    if (decision !== "revert") {
        logger_1.logger.debug(`Task ${task.id}: slowmode revert skipped (${decision}).`);
        return;
    }
    await channel.setRateLimitPerUser(payload.previousRate, (0, safeText_1.auditReason)(`Timed slowmode ended (set by ${payload.moderatorTag})`));
    await (0, logging_1.sendGuildLog)(client, task.guildId, {
        title: "⏲️ Timed Slowmode Ended",
        color: 0x99aab5,
        description: `**Channel:** <#${task.channelId}>\n**Restored:** ${payload.previousRate === 0 ? "Off" : (0, duration_1.formatDurationLong)(payload.previousRate)}\n**Was:** ${(0, duration_1.formatDurationLong)(payload.appliedRate)} (set by ${payload.moderatorTag})`,
    }, "modActions");
}
