"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REMIND_CONTROLS_IDLE_MS = exports.PUSH_BACK_MINUTES = void 0;
exports.reminderJumpUrl = reminderJumpUrl;
exports.pushBackPlan = pushBackPlan;
exports.reminderControlIds = reminderControlIds;
exports.reminderControlRow = reminderControlRow;
exports.runReminderControls = runReminderControls;
/**
 * The buttons under a fresh `/remindme set` confirmation: push the reminder
 * back (snooze it before it fires), cancel it, or jump to where it was set.
 * The delivered DM keeps its own snooze buttons (remindsnooze_…); these only
 * live on the private confirmation, through a collector, so they need no
 * persistent route. The plans are pure and unit-tested.
 */
const discord_js_1 = require("discord.js");
const scheduler_1 = require("../../../services/scheduler");
const schedulerRunner_1 = require("../../../services/schedulerRunner");
const personalReminders_1 = require("../../../services/personalReminders");
const collectorGuard_1 = require("../../../utils/collectorGuard");
/** How far each "Later" press pushes a pending reminder back, in minutes. */
exports.PUSH_BACK_MINUTES = 60;
/** How long the confirmation's buttons keep working after the last press. */
exports.REMIND_CONTROLS_IDLE_MS = 300_000;
/**
 * Link to where a reminder was set: the newest message in that channel when
 * it was set (the conversation it was about). Null when there is none. Pure.
 */
function reminderJumpUrl(guildId, channelId, lastMessageId) {
    if (!channelId || !lastMessageId)
        return undefined;
    return (0, personalReminders_1.safeJumpUrl)(`https://discord.com/channels/${guildId ?? "@me"}/${channelId}/${lastMessageId}`);
}
/** The new fire time after pushing back by `minutes`, or why it can't move. Pure. */
function pushBackPlan(executeAtMs, nowMs, minutes, maxSeconds = personalReminders_1.REMINDER_BOUNDS.maxSeconds) {
    const base = Math.max(executeAtMs, nowMs);
    const at = base + minutes * 60_000;
    if (at - nowMs > maxSeconds * 1000)
        return { ok: false, error: `Reminders can't be more than ${Math.round(maxSeconds / 86_400)} days ahead.` };
    return { ok: true, at: new Date(at) };
}
function reminderControlIds(taskId) {
    return { later: `remindme_later_${taskId}`, cancel: `remindme_cancel_${taskId}` };
}
/** Later (+1h) · Cancel · Jump to where it was set. */
function reminderControlRow(taskId, jumpUrl, disabled = false) {
    const ids = reminderControlIds(taskId);
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(ids.later).setLabel(`Later (+${exports.PUSH_BACK_MINUTES / 60}h)`).setEmoji("💤").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(disabled), new discord_js_1.ButtonBuilder().setCustomId(ids.cancel).setLabel("Cancel reminder").setEmoji("🗑️").setStyle(discord_js_1.ButtonStyle.Danger).setDisabled(disabled));
    if (jumpUrl)
        row.addComponents(new discord_js_1.ButtonBuilder().setLabel("Jump to where you set it").setStyle(discord_js_1.ButtonStyle.Link).setURL(jumpUrl));
    return row;
}
/** Keep the confirmation's buttons live until they idle out, then leave only the link. */
function runReminderControls(interaction, message, taskId, firstFireAt, jumpUrl) {
    const ids = reminderControlIds(taskId);
    let fireAt = firstFireAt;
    const collector = message.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        idle: exports.REMIND_CONTROLS_IDLE_MS,
        filter: (i) => i.user.id === interaction.user.id && (i.customId === ids.later || i.customId === ids.cancel),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("remindme", i, async () => {
        if (i.customId === ids.cancel) {
            const deleted = await (0, scheduler_1.deleteTaskForCreator)(interaction.user.id, "personal_reminder", taskId);
            if (deleted)
                (0, schedulerRunner_1.cancelTask)(taskId);
            collector.stop("done");
            await i.update({
                content: deleted ? `🗑️ Reminder \`${taskId}\` cancelled.` : "This reminder already fired or was cancelled.",
                embeds: [], components: [],
            });
            return;
        }
        const plan = pushBackPlan(fireAt.getTime(), Date.now(), exports.PUSH_BACK_MINUTES);
        if (!plan.ok) {
            await i.reply({ content: `❌ ${plan.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const updated = await (0, scheduler_1.updateTaskForCreator)(interaction.user.id, "personal_reminder", taskId, { executeAt: plan.at });
        if (!updated) {
            collector.stop("done");
            await i.update({ content: "This reminder already fired or was cancelled.", embeds: [], components: [] });
            return;
        }
        (0, schedulerRunner_1.cancelTask)(taskId);
        (0, schedulerRunner_1.scheduleTask)(interaction.client, updated);
        fireAt = updated.executeAt;
        const ts = Math.floor(updated.executeAt.getTime() / 1000);
        const embed = i.message.embeds[0];
        await i.update({
            content: `💤 Pushed back. It now fires <t:${ts}:R>.`,
            ...(embed ? { embeds: [{ ...embed.toJSON(), description: `I'll remind you <t:${ts}:R> (at <t:${ts}:f>).` }] } : {}),
        });
    }));
    collector.on("end", (_c, reason) => {
        if (reason === "done")
            return;
        interaction.editReply({ components: jumpUrl ? [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Jump to where you set it").setStyle(discord_js_1.ButtonStyle.Link).setURL(jumpUrl))] : [] }).catch(() => null);
    });
}
