"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const logger_1 = require("../../utils/logger");
const discord_js_1 = require("discord.js");
const scheduler_1 = require("../../services/scheduler");
const reminderEdit_1 = require("../../services/reminderEdit");
const schedulerRunner_1 = require("../../services/schedulerRunner");
const timedActions_1 = require("../../services/timedActions");
const duration_1 = require("../../utils/duration");
const personalReminders_1 = require("../../services/personalReminders");
const moderationPresets_1 = require("../../utils/moderationPresets");
const listPager_1 = require("../../utils/listPager");
const embedStyle_1 = require("../../utils/embedStyle");
const controls_1 = require("./remindme/controls");
function reminderText(payload) {
    return (0, timedActions_1.decodePersonalReminder)(payload)?.text ?? "(unreadable reminder)";
}
function preview(text, max = 60) {
    return text.length > max ? text.substring(0, max) + "…" : text;
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("remindme")
        .setDescription("Personal reminders Aegis DMs you, with snooze and a link back, even across restarts.")
        .addSubcommand(sub => sub
        .setName("set")
        .setDescription("Set a personal reminder that Aegis will DM you after the specified time.")
        .addStringOption(opt => opt.setName("reminder").setDescription("What should I remind you about?").setRequired(true).setMaxLength(512))
        .addStringOption(opt => opt.setName("duration").setMaxLength(100).setDescription("When to remind you (e.g. 30m, 2h, 1d 12h, 2 weeks)").setRequired(true).setAutocomplete(true))
        .addBooleanOption(opt => opt.setName("channel_reminder").setDescription("Also ping you in this channel (default: DM only)").setRequired(false))
        .addStringOption(opt => opt
        .setName("repeat")
        .setDescription("Repeat the reminder after it fires (default: once)")
        .setRequired(false)
        .addChoices({ name: "Once", value: "none" }, { name: "Daily", value: "daily" }, { name: "Weekly", value: "weekly" })))
        .addSubcommand(sub => sub
        .setName("edit")
        .setDescription("Change a pending reminder's text, time or repeat.")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Reminder ID (from /remindme list)").setRequired(true).setAutocomplete(true))
        .addStringOption(opt => opt.setName("reminder").setDescription("New text").setRequired(false).setMaxLength(512))
        .addStringOption(opt => opt.setName("duration").setMaxLength(100).setDescription("New time, counted from now (e.g. 30m, 2h, 1d)").setRequired(false).setAutocomplete(true))
        .addStringOption(opt => opt
        .setName("repeat")
        .setDescription("Repeat after it fires")
        .setRequired(false)
        .addChoices({ name: "Once", value: "none" }, { name: "Daily", value: "daily" }, { name: "Weekly", value: "weekly" })))
        .addSubcommand(sub => sub.setName("list").setDescription("List your pending reminders."))
        .addSubcommand(sub => sub
        .setName("cancel")
        .setDescription("Cancel one of your pending reminders.")
        .addStringOption(opt => opt.setName("id").setMaxLength(100).setDescription("Reminder ID (from /remindme list)").setRequired(true).setAutocomplete(true))),
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        // list
        if (sub === "list") {
            const reminders = await (0, scheduler_1.getTasksForCreator)(interaction.user.id, "personal_reminder");
            if (reminders.length === 0) {
                return interaction.reply({ content: "You have no pending reminders.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            await (0, listPager_1.replyPagedList)(interaction, {
                title: `📋 Your Reminders (${reminders.length}/${personalReminders_1.MAX_PENDING_PER_USER})`,
                lines: [...reminders].sort((a, b) => new Date(a.executeAt).getTime() - new Date(b.executeAt).getTime()).map(personalReminders_1.reminderListLine),
                perPage: 8,
                note: "Change one with /remindme edit, or cancel it with /remindme cancel",
                ephemeral: true,
            });
            return;
        }
        // edit
        if (sub === "edit") {
            const id = interaction.options.getString("id", true).trim();
            const task = (await (0, scheduler_1.getTasksForCreator)(interaction.user.id, "personal_reminder")).find(t => t.id === id);
            const current = task ? (0, timedActions_1.decodePersonalReminder)(task.payload) : null;
            if (!task || !current) {
                return interaction.reply({ content: `❌ Reminder \`${id}\` not found. Use \`/remindme list\` to see your reminders.`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const durationRaw = interaction.options.getString("duration");
            const durationSec = durationRaw === null ? null : (0, duration_1.parseFriendlyDuration)(durationRaw) ?? 0;
            const repeatRaw = interaction.options.getString("repeat");
            const plan = (0, reminderEdit_1.planReminderEdit)(current, {
                text: interaction.options.getString("reminder"),
                durationSec,
                repeat: repeatRaw === "none" || repeatRaw === "daily" || repeatRaw === "weekly" ? repeatRaw : null,
            });
            if (!plan.ok)
                return interaction.reply({ content: `❌ ${plan.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
            const updated = await (0, scheduler_1.updateTaskForCreator)(interaction.user.id, "personal_reminder", id, {
                payload: (0, timedActions_1.encodePersonalReminder)(plan.payload),
                ...(plan.executeAt ? { executeAt: plan.executeAt } : {}),
                ...(plan.intervalMs !== undefined ? { intervalMs: plan.intervalMs } : {}),
            });
            if (!updated) {
                return interaction.reply({ content: "❌ That reminder fired or was cancelled while you were editing it.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            (0, schedulerRunner_1.cancelTask)(id);
            (0, schedulerRunner_1.scheduleTask)(interaction.client, updated);
            const ts = Math.floor(updated.executeAt.getTime() / 1000);
            return interaction.reply({
                content: `✅ Reminder \`${id}\` updated (${plan.changes.join(", ")}). It fires <t:${ts}:R>${plan.payload.repeat ? `, then ${plan.payload.repeat}` : ""}.\n*${preview(plan.payload.text)}*`,
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        // cancel
        if (sub === "cancel") {
            const id = interaction.options.getString("id", true).trim();
            // Read first so the confirmation can say which reminder went.
            const reminders = await (0, scheduler_1.getTasksForCreator)(interaction.user.id, "personal_reminder").catch(() => []);
            const deleted = await (0, scheduler_1.deleteTaskForCreator)(interaction.user.id, "personal_reminder", id);
            if (!deleted) {
                return interaction.reply({
                    content: `❌ Reminder \`${id}\` not found. Use \`/remindme list\` to see your reminders.`,
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
            }
            (0, schedulerRunner_1.cancelTask)(id);
            const was = reminders.find(t => t.id === id);
            return interaction.reply({
                content: `✅ Reminder \`${id}\` cancelled.${was ? `\n-# ${preview(reminderText(was.payload)).replace(/\n/g, " ")}` : ""}`,
                flags: discord_js_1.MessageFlags.Ephemeral,
                allowedMentions: { parse: [] },
            });
        }
        // set
        const text = interaction.options.getString("reminder", true);
        const durationRaw = interaction.options.getString("duration", true);
        const inChannel = interaction.options.getBoolean("channel_reminder") ?? false;
        const repeatRaw = interaction.options.getString("repeat");
        const repeat = repeatRaw === "daily" || repeatRaw === "weekly" ? repeatRaw : undefined;
        const durationSec = (0, duration_1.parseFriendlyDuration)(durationRaw) ?? 0;
        // A link back to the conversation it was set in, shown as a button on the DM.
        const jumpUrl = (0, controls_1.reminderJumpUrl)(interaction.guildId, interaction.channelId, interaction.channel?.lastMessageId);
        let result;
        try {
            result = await (0, personalReminders_1.createPersonalReminder)(interaction.client, {
                userId: interaction.user.id,
                guildId: interaction.guildId,
                guildName: interaction.guild?.name ?? null,
                channelId: interaction.channelId,
                text,
                durationSec,
                inChannel,
                repeat,
                jumpUrl,
            });
        }
        catch (err) {
            logger_1.logger.error(`Failed to save reminder for user ${interaction.user.id}`, err);
            return interaction.reply({ content: "❌ Couldn't save your reminder. Please try again in a moment.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (!result.ok)
            return interaction.reply({ content: `❌ ${result.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const fireTs = Math.floor(result.fireAt.getTime() / 1000);
        const confirmEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.brand)
            .setTitle("⏰ Reminder Set!")
            .setDescription(`I'll remind you <t:${fireTs}:R> (at <t:${fireTs}:f>).`)
            .addFields({ name: "📝 Reminder", value: text, inline: false }, { name: "⏳ Duration", value: (0, duration_1.formatDurationLong)(durationSec), inline: true }, { name: "🔔 Delivery", value: inChannel ? "DM + Channel Ping" : "DM only", inline: true }, { name: "🔁 Repeats", value: repeat ? (repeat === "daily" ? "Daily" : "Weekly") : "Once", inline: true })
            .setFooter((0, embedStyle_1.footer)(`ID: ${result.task.id} · I'll DM you when the time comes, with snooze buttons.`))
            .setTimestamp();
        const response = await interaction.reply({
            embeds: [confirmEmbed],
            components: [(0, controls_1.reminderControlRow)(result.task.id, jumpUrl)],
            flags: discord_js_1.MessageFlags.Ephemeral,
            withResponse: true,
        });
        const message = response?.resource?.message;
        if (message)
            (0, controls_1.runReminderControls)(interaction, message, result.task.id, result.fireAt, jumpUrl);
    },
    async autocomplete(interaction) {
        const focusedOpt = interaction.options.getFocused(true);
        const focused = focusedOpt.value.trim().toLowerCase();
        if (focusedOpt.name === "id") {
            const reminders = await (0, scheduler_1.getTasksForCreator)(interaction.user.id, "personal_reminder").catch(() => []);
            const choices = reminders
                .map(t => ({ id: t.id, text: reminderText(t.payload) }))
                .filter(r => !focused || r.id.includes(focused) || r.text.toLowerCase().includes(focused))
                .slice(0, 25)
                .map(r => ({ name: preview(`${r.text} (${r.id.slice(-6)})`, 99), value: r.id }));
            await interaction.respond(choices);
            return;
        }
        await interaction.respond((0, moderationPresets_1.buildDurationSuggestions)(focusedOpt.value, personalReminders_1.REMINDER_DURATION_PRESETS, personalReminders_1.REMINDER_BOUNDS));
    },
};
exports.default = exports.command;
