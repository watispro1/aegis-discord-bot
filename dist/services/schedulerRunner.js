"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.scheduleTask = scheduleTask;
exports.cancelTask = cancelTask;
exports.getActiveTaskIds = getActiveTaskIds;
exports.initScheduler = initScheduler;
exports.shutdownScheduler = shutdownScheduler;
const scheduledPayload_1 = require("./scheduledPayload");
const embedSpec_1 = require("./embedSpec");
const discord_js_1 = require("discord.js");
const node_crypto_1 = require("node:crypto");
const scheduler_1 = require("./scheduler");
const timedActions_1 = require("./timedActions");
const channels_1 = require("../utils/channels");
const logger_1 = require("../utils/logger");
const scheduledActions_1 = require("./scheduledActions");
const digestService_1 = require("./digestService");
const activeTimers = new Map();
/** After this many failed attempts, give up and delete the task from the DB. */
const MAX_RETRY_ATTEMPTS = 3;
const RETRY_DELAY_MS = 60_000;
/** Track how many times each task has failed so we can cap retries. */
const retryCount = new Map();
/** Identifies this process when it claims a task run, so another process never delivers the same run. */
const RUNNER_ID = (0, node_crypto_1.randomUUID)();
/**
 * Claim the run before delivering it. When another runner holds it, follow the
 * stored task instead: gone means done, a new time means re-arm for that run,
 * and a live claim is checked again when it lapses (in case that runner died).
 */
async function claimRun(client, task) {
    const taskId = task.id;
    try {
        if (await (0, scheduler_1.claimTask)(task.guildId, taskId, new Date(task.executeAt), RUNNER_ID))
            return true;
        const current = await (0, scheduler_1.getTaskClaim)(task.guildId, taskId);
        activeTimers.delete(taskId);
        if (!current)
            return false;
        if (new Date(current.task.executeAt).getTime() !== new Date(task.executeAt).getTime()) {
            scheduleTask(client, current.task);
        }
        else {
            const wait = Math.max(1_000, (current.claimedUntil?.getTime() ?? Date.now()) - Date.now());
            activeTimers.set(taskId, setTimeout(() => void executeTask(client, current.task), Math.min(wait, timedActions_1.MAX_TIMEOUT_MS)));
        }
        logger_1.logger.debug(`Task ${taskId}: run already claimed by another runner.`);
    }
    catch (err) {
        logger_1.logger.warn(`Task ${taskId}: could not claim the run, retrying in ${RETRY_DELAY_MS / 1000}s — ${err}`);
        activeTimers.set(taskId, setTimeout(() => void executeTask(client, task), RETRY_DELAY_MS));
    }
    return false;
}
async function executeTask(client, task) {
    const taskId = task.id;
    if (!(await claimRun(client, task)))
        return;
    let shouldRetry = false;
    let taskDeleted = false;
    try {
        if (task.type === "staff_digest") {
            // Never throws and always chains next week's task, so the retry path is not used.
            await (0, digestService_1.runDigestTask)(client, task);
            return;
        }
        if (task.type === "personal_reminder") {
            await (0, scheduledActions_1.deliverPersonalReminder)(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "channel_unlock") {
            await (0, scheduledActions_1.performChannelUnlock)(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "ticket_autoclose") {
            const { runTicketAutoClose } = await Promise.resolve().then(() => __importStar(require("./ticketService")));
            await runTicketAutoClose(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "verify_kick") {
            const { runVerifyKick } = await Promise.resolve().then(() => __importStar(require("./verificationService")));
            await runVerifyKick(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "timed_unban") {
            await (0, scheduledActions_1.performTimedUnban)(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "temprole_remove") {
            // Lazy import: tempRole.ts imports this module to arm its timers.
            const { performTempRoleRemoval } = await Promise.resolve().then(() => __importStar(require("./tempRole")));
            await performTempRoleRemoval(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "slowmode_revert") {
            // Lazy import: slowmodeRevert.ts imports this module to arm its timers.
            const { performSlowmodeRevert } = await Promise.resolve().then(() => __importStar(require("./slowmodeRevert")));
            await performSlowmodeRevert(client, task);
            retryCount.delete(taskId);
            return;
        }
        if (task.type === "poll_close") {
            // Lazy import: polls.ts imports this module to arm its timers.
            const { closePollFromTask } = await Promise.resolve().then(() => __importStar(require("./polls")));
            await closePollFromTask(client, task);
            retryCount.delete(taskId);
            return;
        }
        const channel = await client.channels.fetch(task.channelId).catch(() => null);
        if (!channel) {
            logger_1.logger.warn(`Task ${taskId}: channel ${task.channelId} not accessible — removing task.`);
            await (0, scheduler_1.deleteTask)(task.guildId, taskId).catch(err => logger_1.logger.error(`Task ${taskId}: failed to delete undeliverable task`, err));
            taskDeleted = true;
            return;
        }
        if ((0, channels_1.isObfuscatedChannel)(channel)) {
            // Keep the task: the send fails and the normal retry path runs, in case View Channel is given back.
            throw new Error(`Channel ${task.channelId} is hidden from Aegis (no View Channel).`);
        }
        // Text, announcement and thread channels can all take a scheduled post.
        if (!(0, channels_1.isGuildPostChannel)(channel)) {
            logger_1.logger.warn(`Task ${taskId}: channel ${task.channelId} is not a text, announcement or thread channel — removing task.`);
            await (0, scheduler_1.deleteTask)(task.guildId, taskId).catch(err => logger_1.logger.error(`Task ${taskId}: failed to delete invalid-channel task`, err));
            taskDeleted = true;
            return;
        }
        if (channel.guild.id !== task.guildId) {
            logger_1.logger.error(`Task ${taskId}: channel ${task.channelId} belongs to guild ${channel.guild.id}, not ${task.guildId} — removing task.`);
            await (0, scheduler_1.deleteTask)(task.guildId, taskId).catch(err => logger_1.logger.error(`Task ${taskId}: failed to delete cross-guild task`, err));
            taskDeleted = true;
            return;
        }
        // A scheduled message built with the dashboard's embed builder carries its own embed.
        const custom = task.type === "scheduled" ? (0, scheduledPayload_1.decodeScheduledPayload)(task.payload) : null;
        if (custom?.embed) {
            await channel.send({ content: custom.text || undefined, embeds: [(0, embedSpec_1.buildEmbedFromSpec)(custom.embed)], allowedMentions: { parse: ["users"] } });
            retryCount.delete(taskId);
            return;
        }
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(task.type === "reminder" ? 0x5865F2 : 0x57F287)
            .setTitle(task.type === "reminder" ? "⏰ Reminder" : "📅 Scheduled Message")
            .setDescription(custom ? custom.text || "(empty message)" : task.payload)
            .setTimestamp();
        if (task.type === "reminder") {
            const creator = client.users.cache.get(task.creatorId) ?? await client.users.fetch(task.creatorId).catch(() => null);
            embed.setFooter({ text: creator ? `Reminder for ${creator.tag ?? creator.username}` : `Reminder ID: ${taskId}` });
        }
        await channel.send({
            content: task.type === "reminder" ? `<@${task.creatorId}>` : undefined,
            embeds: [embed],
        });
        retryCount.delete(taskId);
    }
    catch (err) {
        shouldRetry = true;
        logger_1.logger.warn(`Task ${taskId}: failed to deliver — ${err}`);
    }
    finally {
        activeTimers.delete(taskId);
        if (shouldRetry) {
            const attempts = (retryCount.get(taskId) ?? 0) + 1;
            retryCount.set(taskId, attempts);
            const next = (0, timedActions_1.afterTaskFailure)(attempts, MAX_RETRY_ATTEMPTS, Boolean(task.intervalMs));
            if (next === "skip-to-next") {
                // A recurring task keeps its schedule: skip this run, try again next time.
                retryCount.delete(taskId);
                const nextTime = new Date(Date.now() + task.intervalMs);
                const updated = await (0, scheduler_1.updateTaskNextRun)(task.guildId, taskId, nextTime);
                logger_1.logger.warn(`Task ${taskId}: failed ${attempts} time(s); skipping this run, next at ${nextTime.toISOString()}.`);
                if (updated)
                    scheduleTask(client, updated);
            }
            else if (next === "delete") {
                logger_1.logger.error(`Task ${taskId} failed after ${attempts} attempt(s) — giving up and removing from DB.`);
                retryCount.delete(taskId);
                await (0, scheduler_1.deleteTask)(task.guildId, taskId).catch(err2 => logger_1.logger.error(`Task ${taskId}: also failed to delete after max retries`, err2));
            }
            else {
                const handle = setTimeout(() => void executeTask(client, task), RETRY_DELAY_MS);
                activeTimers.set(taskId, handle);
                logger_1.logger.info(`Task ${taskId} will retry in ${RETRY_DELAY_MS / 1000}s (attempt ${attempts}/${MAX_RETRY_ATTEMPTS}).`);
            }
        }
        else if (!taskDeleted) {
            if (task.intervalMs) {
                const nextTime = new Date(Date.now() + task.intervalMs);
                const updated = await (0, scheduler_1.updateTaskNextRun)(task.guildId, taskId, nextTime);
                if (updated) {
                    scheduleTask(client, updated);
                    logger_1.logger.debug(`Task ${taskId} delivered and rescheduled for ${nextTime.toISOString()}.`);
                }
                else {
                    logger_1.logger.error(`Task ${taskId}: delivered but failed to update next run time in DB`);
                }
            }
            else {
                await (0, scheduler_1.deleteTask)(task.guildId, taskId).catch(err => logger_1.logger.error(`Task ${taskId}: delivered but failed to remove from DB`, err));
                logger_1.logger.debug(`Task ${taskId} delivered and removed.`);
            }
        }
    }
}
function scheduleTask(client, task) {
    const taskId = task.id;
    const { waitMs, final } = (0, timedActions_1.nextTimerDelay)(new Date(task.executeAt).getTime(), Date.now());
    // Don't double-schedule a task that's already in the timer map
    if (activeTimers.has(taskId)) {
        logger_1.logger.warn(`Task ${taskId}: already scheduled, skipping duplicate.`);
        return;
    }
    // Node clamps timers beyond ~24.8 days to 1 ms. Re-check long-lived tasks
    // in chunks so monthly reminders and recurring jobs cannot fire immediately.
    const handle = setTimeout(() => {
        if (!final) {
            activeTimers.delete(taskId);
            scheduleTask(client, task);
        }
        else {
            void executeTask(client, task);
        }
    }, waitMs);
    activeTimers.set(taskId, handle);
    logger_1.logger.debug(`Task ${taskId} (${task.type}) scheduled in ${Math.round(waitMs / 1000)}s${final ? "" : " (chunked)"}.`);
}
function cancelTask(id) {
    const handle = activeTimers.get(id);
    if (handle === undefined)
        return false;
    clearTimeout(handle);
    activeTimers.delete(id);
    retryCount.delete(id);
    return true;
}
/** Returns a snapshot of currently active timer IDs for monitoring. */
function getActiveTaskIds() {
    return [...activeTimers.keys()];
}
async function initScheduler(client) {
    let scheduled = 0;
    let expired = 0;
    let failed = 0;
    const skipped = {};
    let pending;
    try {
        pending = await (0, scheduler_1.loadPendingTasks)();
    }
    catch (err) {
        logger_1.logger.error("Scheduler: failed to load pending tasks from DB — scheduler will not start.", err);
        return;
    }
    if (pending.capHit) {
        logger_1.logger.warn(`Scheduler: restore cap of ${scheduler_1.MAX_RESTORED_TASKS} tasks reached; left in the database until the next restart: ${(0, scheduler_1.formatCounts)(pending.capped)}.`);
    }
    const now = new Date();
    for (const task of pending.tasks) {
        const executeAt = new Date(task.executeAt);
        // Sanity-check: skip tasks with malformed data
        if (!task.id || !task.channelId || !task.guildId || isNaN(executeAt.getTime())) {
            logger_1.logger.warn(`Scheduler: skipping malformed task ${task.id ?? "(no id)"}`);
            failed++;
            continue;
        }
        const plan = (0, scheduler_1.planRestore)(task, now.getTime());
        if (plan.kind === "fire") {
            // Fire overdue tasks immediately in the background; don't block init
            void executeTask(client, task);
            expired++;
        }
        else if (plan.kind === "reschedule") {
            const updated = await (0, scheduler_1.updateTaskNextRun)(task.guildId, task.id, plan.at).catch(() => null);
            if (updated) {
                scheduleTask(client, updated);
                scheduled++;
            }
            else
                failed++;
        }
        else if (plan.kind === "schedule") {
            scheduleTask(client, task);
            scheduled++;
        }
        else {
            skipped[task.type] = (skipped[task.type] ?? 0) + 1;
        }
    }
    try {
        const pruned = await (0, scheduler_1.deleteStaleTasks)(now.getTime());
        for (const [type, n] of Object.entries(pruned.byType))
            skipped[type] = (skipped[type] ?? 0) + n;
    }
    catch (err) {
        logger_1.logger.warn("Scheduler: could not prune stale one-off tasks:", err);
    }
    const skippedLine = (0, scheduler_1.formatCounts)(skipped);
    if (skippedLine !== "none")
        logger_1.logger.info(`Scheduler: skipped one-off task(s) overdue by more than a day: ${skippedLine}.`);
    logger_1.logger.info(`Scheduler initialised: ${scheduled} pending, ${expired} overdue (fired), ${failed} skipped (malformed). Restored by type: ${(0, scheduler_1.formatCounts)(pending.loaded)}.`);
}
function shutdownScheduler() {
    const count = activeTimers.size;
    for (const [, handle] of activeTimers) {
        clearTimeout(handle);
    }
    activeTimers.clear();
    retryCount.clear();
    logger_1.logger.info(`Scheduler shut down cleanly (cancelled ${count} timer(s)).`);
}
