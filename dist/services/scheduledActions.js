"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.deliverPersonalReminder = deliverPersonalReminder;
exports.performChannelUnlock = performChannelUnlock;
exports.performTimedUnban = performTimedUnban;
const discord_js_1 = require("discord.js");
const timedActions_1 = require("./timedActions");
const logging_1 = require("./logging");
const channels_1 = require("../utils/channels");
const logger_1 = require("../utils/logger");
const softFail_1 = require("../utils/softFail");
const safeText_1 = require("../utils/safeText");
const duration_1 = require("../utils/duration");
const moderationCases_1 = require("./moderationCases");
/**
 * Deliver a `/remindme` reminder: DM the user, and ping them in the channel
 * the reminder was set from when they asked for that or the DM failed.
 * Delivery failures are not retried, so a user with closed DMs is not spammed.
 */
async function deliverPersonalReminder(client, task) {
    const payload = (0, timedActions_1.decodePersonalReminder)(task.payload);
    if (!payload) {
        logger_1.logger.warn(`Task ${task.id}: unreadable personal reminder payload — removing task.`);
        return;
    }
    try {
        const dmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(0x5865F2)
            .setTitle("⏰ Reminder!")
            .setDescription(`You asked me to remind you about:\n\n**${payload.text}**`)
            .addFields({ name: "📝 Reminder", value: payload.text.slice(0, 1024) }, { name: "⏳ Set", value: `<t:${Math.floor(payload.setAt / 1000)}:R>` }, { name: "📌 From", value: payload.sourceName })
            .setFooter({
            text: payload.repeat
                ? `Repeats ${payload.repeat} · ID ${task.id} · stop with /remindme cancel`
                : "Set with /remindme",
        })
            .setTimestamp();
        const snoozeRow = new discord_js_1.ActionRowBuilder().addComponents(...timedActions_1.SNOOZE_OPTIONS_MINUTES.map(min => new discord_js_1.ButtonBuilder()
            .setCustomId((0, timedActions_1.reminderSnoozeCustomId)(task.creatorId, min))
            .setLabel(min >= 60 ? `Snooze ${min / 60}h` : `Snooze ${min}m`)
            .setStyle(discord_js_1.ButtonStyle.Secondary)
            .setEmoji("💤")), ...(payload.jumpUrl ? [new discord_js_1.ButtonBuilder().setLabel("Jump to message").setStyle(discord_js_1.ButtonStyle.Link).setURL(payload.jumpUrl)] : []));
        const user = await client.users.fetch(task.creatorId).catch(() => null);
        const dm = user
            ? await user.send({ embeds: [dmEmbed], components: [snoozeRow] }).catch((0, softFail_1.softFail)(`Reminder DM to ${task.creatorId}`, "debug"))
            : null;
        if ((0, timedActions_1.reminderPostsInChannel)(payload.inChannel, dm !== null)) {
            const channel = await client.channels.fetch(task.channelId).catch(() => null);
            if ((0, channels_1.isSendableChannel)(channel)) {
                await channel.send({
                    content: (0, timedActions_1.reminderChannelContent)(task.creatorId, payload.text, payload.inChannel),
                    allowedMentions: { users: [task.creatorId] },
                }).catch((0, softFail_1.softFail)(`Reminder ping in channel ${task.channelId}`));
            }
        }
    }
    catch (err) {
        logger_1.logger.warn(`Reminder delivery failed for user ${task.creatorId}`, err);
    }
}
/**
 * Lift a timed `/lock channel` lock. Throws if the permission edit fails so the
 * normal retry path runs; a missing channel just drops the task.
 */
async function performChannelUnlock(client, task) {
    const { moderatorTag, durationMinutes } = (0, timedActions_1.decodeChannelUnlock)(task.payload);
    const channel = await client.channels.fetch(task.channelId).catch(() => null);
    if (!channel || channel.isDMBased() || channel.isThread() || !("permissionOverwrites" in channel)) {
        logger_1.logger.warn(`Task ${task.id}: unlock target ${task.channelId} is gone or not lockable — removing task.`);
        return;
    }
    if (channel.guild.id !== task.guildId) {
        logger_1.logger.error(`Task ${task.id}: unlock target ${task.channelId} is not in guild ${task.guildId} — removing task.`);
        return;
    }
    if ((0, channels_1.isObfuscatedChannel)(channel)) {
        // Its overwrites are a placeholder; editing them would clobber the real ones.
        // Throw so the normal retry path runs in case View Channel is given back.
        throw new Error(`Unlock target ${task.channelId} is hidden from Aegis (no View Channel); not editing its permissions.`);
    }
    await channel.permissionOverwrites.edit(channel.guild.roles.everyone, { SendMessages: null });
    await (0, logging_1.sendGuildLog)(client, task.guildId, {
        title: "🔓 Auto-Unlock",
        color: 0x57F287,
        description: `**Channel:** <#${channel.id}> was automatically unlocked after ${durationMinutes} minute(s).\n**Original Moderator:** ${moderatorTag}`,
    }, "modActions").catch(err => logger_1.logger.warn(`Task ${task.id}: auto-unlock log failed`, err));
    if ((0, channels_1.isSendableChannel)(channel)) {
        await channel.send({
            embeds: [
                new discord_js_1.EmbedBuilder()
                    .setColor(0x57F287)
                    .setTitle("🔓 Channel Unlocked")
                    .setDescription(`This channel has been automatically unlocked after a ${durationMinutes}-minute lockdown.`)
                    .setTimestamp(),
            ],
        }).catch(() => null);
    }
}
/**
 * Lift a `/ban duration:` ban. The task's creatorId is the banned user. A ban
 * that is already gone (unbanned by hand) just drops the task; a failure to
 * unban throws so the normal retry path runs.
 */
async function performTimedUnban(client, task) {
    const payload = (0, timedActions_1.decodeTimedUnban)(task.payload);
    const guild = client.guilds.cache.get(task.guildId);
    if (!guild) {
        // Not cached yet (outage, boot) or the bot was removed: retry rather than
        // drop it, so a temporary ban never silently becomes permanent.
        throw new Error(`Guild ${task.guildId} is not available for timed unban.`);
    }
    const userId = task.creatorId;
    // Only Discord's "Unknown Ban" means the ban is already gone. Any other
    // lookup error (outage, rate limit) throws, so the retry path runs instead
    // of the task being dropped and the ban becoming permanent.
    let ban;
    try {
        ban = await guild.bans.fetch({ user: userId, force: true });
    }
    catch (err) {
        if ((0, timedActions_1.isUnknownBanError)(err))
            return;
        throw err;
    }
    if (!(0, timedActions_1.shouldLiftTimedBan)(ban.reason, payload.banRef)) {
        // The member was unbanned and banned again outside Aegis: that newer ban is not ours to lift.
        logger_1.logger.info(`Task ${task.id}: ban on ${userId} in ${guild.id} is not the temporary ban this task was for; leaving it.`);
        return;
    }
    const reason = `Temporary ban expired${payload.caseId ? ` (case ${payload.caseId})` : ""}`;
    await guild.members.unban(userId, (0, safeText_1.auditReason)(`${reason} | Banned by ${payload.moderatorTag}`));
    await (0, moderationCases_1.addModerationCase)({
        guildId: guild.id,
        userId,
        moderatorId: client.user?.id ?? payload.moderatorId,
        action: "unban",
        reason,
        details: `Automatic unban after ${(0, duration_1.formatDurationLong)(payload.durationSeconds)}`,
    }).catch(() => null);
    await (0, logging_1.sendGuildLog)(client, guild.id, {
        title: "⏲️ Temporary Ban Expired",
        color: 0x57F287,
        description: `**User:** ${ban.user.tag} (<@${userId}>)\n**Ban length:** ${(0, duration_1.formatDurationLong)(payload.durationSeconds)}\n**Originally banned by:** ${payload.moderatorTag}${payload.caseId ? `\n**Case:** \`${payload.caseId}\`` : ""}`,
    }, "modActions").catch(err => logger_1.logger.warn(`Task ${task.id}: timed-unban log failed`, err));
}
