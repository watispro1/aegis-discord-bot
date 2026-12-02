"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.reminderRoutes = exports.snoozingMessages = void 0;
/**
 * Snooze buttons on delivered /remindme DMs.
 *
 * customId (unchanged): remindsnooze_<userId>_<minutes>
 */
const discord_js_1 = require("discord.js");
const timedActions_1 = require("../../services/timedActions");
const scheduler_1 = require("../../services/scheduler");
const schedulerRunner_1 = require("../../services/schedulerRunner");
/** Pending reminders a single user may hold (matches /remindme). */
const MAX_PENDING_REMINDERS_PER_USER = 25;
/**
 * Delivered reminders being snoozed right now. A quick double press used to
 * create two reminders, because the buttons are only removed after the first
 * snooze is saved.
 */
exports.snoozingMessages = new Set();
exports.reminderRoutes = [
    {
        name: "reminder-snooze",
        match: /^remindsnooze_/,
        async handle(interaction) {
            if (!interaction.isButton())
                return;
            const parsed = (0, timedActions_1.parseReminderSnoozeCustomId)(interaction.customId);
            if (!parsed || parsed.userId !== interaction.user.id) {
                await interaction.reply({ content: "❌ This reminder is not yours to snooze.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const embed = interaction.message.embeds[0];
            const text = embed?.fields.find(f => f.name === "📝 Reminder")?.value?.trim();
            const sourceName = embed?.fields.find(f => f.name === "📌 From")?.value ?? "Direct Message";
            if (!text) {
                await interaction.reply({ content: "❌ I couldn't read this reminder to snooze it. Set a new one with `/remindme set`.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const lockKey = interaction.message.id;
            if (exports.snoozingMessages.has(lockKey)) {
                await interaction.reply({ content: "💤 Already snoozing this reminder.", flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
                return;
            }
            exports.snoozingMessages.add(lockKey);
            try {
                await snooze(interaction, parsed.minutes, text, sourceName);
            }
            finally {
                exports.snoozingMessages.delete(lockKey);
            }
        },
    },
];
async function snooze(interaction, minutes, text, sourceName) {
    const pending = await (0, scheduler_1.getTasksForCreator)(interaction.user.id, "personal_reminder");
    if (pending.length >= MAX_PENDING_REMINDERS_PER_USER) {
        await interaction.reply({
            content: `❌ You already have ${pending.length} pending reminders. Cancel one with \`/remindme cancel\` first.`,
            flags: discord_js_1.MessageFlags.Ephemeral,
        });
        return;
    }
    const fireAt = new Date(Date.now() + minutes * 60_000);
    const task = await (0, scheduler_1.createTask)(interaction.guildId ?? "dm", interaction.channelId, interaction.user.id, "personal_reminder", (0, timedActions_1.encodePersonalReminder)({ text, inChannel: false, sourceName, setAt: Date.now() }), fireAt);
    (0, schedulerRunner_1.scheduleTask)(interaction.client, task);
    // Snooze once per delivered reminder: drop the buttons from this message.
    await interaction.update({ components: [] }).catch(() => null);
    const ts = Math.floor(fireAt.getTime() / 1000);
    await interaction.followUp({
        content: `💤 Snoozed. I'll remind you again <t:${ts}:R>.`,
        flags: interaction.guildId ? discord_js_1.MessageFlags.Ephemeral : undefined,
    }).catch(() => null);
}
