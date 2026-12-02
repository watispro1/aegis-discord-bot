"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_LOCK_MINUTES = void 0;
exports.isLockable = isLockable;
exports.categoryChildren = categoryChildren;
exports.applyLock = applyLock;
exports.postLockNotice = postLockNotice;
exports.clearPendingUnlocks = clearPendingUnlocks;
exports.lockDurationMinutes = lockDurationMinutes;
/**
 * Channel locking shared by /lock (and reusable elsewhere): which channels may
 * be locked, applying or lifting the @everyone Send Messages overwrite, the
 * persisted auto-unlock, the lock notice, and the duration options.
 * Split out of commands/moderation/lock.ts to keep that file readable.
 */
const discord_js_1 = require("discord.js");
const duration_1 = require("../utils/duration");
const logger_1 = require("../utils/logger");
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const timedActions_1 = require("./timedActions");
const channels_1 = require("../utils/channels");
/**
 * A channel Aegis may lock. Obfuscated channels (Aegis lacks View Channel) are
 * never lockable: their overwrites are a placeholder, and editing them would
 * clobber the channel's real permissions.
 */
function isLockable(ch) {
    return Boolean(ch && !(0, channels_1.isObfuscatedChannel)(ch) && !ch.isThread() && ch.type !== discord_js_1.ChannelType.GuildCategory && "permissionOverwrites" in ch);
}
/** Channels inside a category that a lock applies to. */
function categoryChildren(guild, categoryId) {
    return [...guild.channels.cache.values()]
        .filter((ch) => ch.parentId === categoryId && isLockable(ch))
        .sort((a, b) => ("position" in a && "position" in b ? a.position - b.position : 0));
}
/**
 * Lock or unlock one channel, replace any pending auto-unlock, and (when
 * locking with a duration) persist a new one on the scheduler.
 * Returns the auto-unlock markup, "None", or a warning string.
 */
async function applyLock(client, guild, channel, isLocking, durationMinutes, moderator) {
    await channel.permissionOverwrites.edit(guild.roles.everyone, { SendMessages: isLocking ? false : null });
    await clearPendingUnlocks(guild.id, channel.id);
    if (!isLocking || durationMinutes <= 0)
        return "None";
    const unlockAt = new Date(Date.now() + durationMinutes * 60_000);
    try {
        // Persisted so a restart or deploy can't leave the channel locked forever.
        const task = await (0, scheduler_1.createTask)(guild.id, channel.id, moderator.id, "channel_unlock", (0, timedActions_1.encodeChannelUnlock)({ moderatorTag: moderator.tag, durationMinutes }), unlockAt);
        (0, schedulerRunner_1.scheduleTask)(client, task);
        return `<t:${Math.floor(unlockAt.getTime() / 1000)}:R>`;
    }
    catch (err) {
        logger_1.logger.error(`Failed to schedule auto-unlock for channel ${channel.id} in guild ${guild.id}`, err);
        return "⚠️ Could not be scheduled — use /lock unlock";
    }
}
async function postLockNotice(channel, text, moderatorTag) {
    if (!("send" in channel) || typeof channel.send !== "function")
        return;
    await channel.send({
        embeds: [
            new discord_js_1.EmbedBuilder()
                .setColor(0xED4245)
                .setTitle("🔒 This channel has been locked")
                .setDescription(text)
                .setFooter({ text: `Locked by ${moderatorTag}` })
                .setTimestamp(),
        ],
    }).catch(() => null);
}
/** Cancel and remove every pending persisted auto-unlock for a channel. */
async function clearPendingUnlocks(guildId, channelId) {
    const pending = await (0, scheduler_1.getTasksForChannel)(guildId, channelId, "channel_unlock");
    for (const task of pending) {
        (0, schedulerRunner_1.cancelTask)(task.id);
        await (0, scheduler_1.deleteTask)(guildId, task.id);
    }
}
/** Longest auto-unlock the friendly duration option accepts (the scheduler keeps it across restarts). */
exports.MAX_LOCK_MINUTES = 7 * 24 * 60;
/**
 * The auto-unlock length in minutes from /lock's two options. duration_minutes
 * (0–1440) keeps working; duration takes "90m", "6h", "1d 12h" up to 7 days.
 * Giving both is refused so nobody is surprised by which one won.
 */
function lockDurationMinutes(minutes, text) {
    const raw = (text ?? "").trim();
    if (raw && minutes !== null && minutes !== 0)
        return { error: "Use either `duration` or `duration_minutes`, not both." };
    if (!raw)
        return { minutes: Math.max(0, minutes ?? 0) };
    if (raw === "0")
        return { minutes: 0 };
    const seconds = (0, duration_1.parseFriendlyDuration)(raw);
    if (seconds === null)
        return { error: "I couldn't read that duration. Try `90m`, `6h` or `1d 12h`." };
    const m = Math.round(seconds / 60);
    if (m < 1)
        return { error: "The auto-unlock needs to be at least 1 minute." };
    if (m > exports.MAX_LOCK_MINUTES)
        return { error: "Auto-unlock can be at most 7 days. Leave it blank to lock until someone runs `/lock unlock`." };
    return { minutes: m };
}
