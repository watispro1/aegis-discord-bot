"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REMINDER_BOUNDS = exports.REMINDER_DURATION_PRESETS = exports.MAX_PENDING_PER_USER = void 0;
exports.reminderRequestProblem = reminderRequestProblem;
exports.safeJumpUrl = safeJumpUrl;
exports.messageReminderText = messageReminderText;
exports.reminderListLine = reminderListLine;
exports.createPersonalReminder = createPersonalReminder;
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const timedActions_1 = require("./timedActions");
const reminderEdit_1 = require("./reminderEdit");
/** Pending reminders a single user may hold; they are persisted, so keep it bounded. */
exports.MAX_PENDING_PER_USER = 25;
/** Duration presets offered by autocomplete. */
exports.REMINDER_DURATION_PRESETS = [
    { name: "10 minutes", value: "10m" },
    { name: "30 minutes", value: "30m" },
    { name: "1 hour", value: "1h" },
    { name: "2 hours", value: "2h" },
    { name: "4 hours", value: "4h" },
    { name: "8 hours", value: "8h" },
    { name: "12 hours", value: "12h" },
    { name: "1 day (tomorrow)", value: "1d" },
    { name: "3 days", value: "3d" },
    { name: "1 week", value: "1w" },
];
exports.REMINDER_BOUNDS = { minSeconds: reminderEdit_1.REMINDER_MIN_SECONDS, maxSeconds: reminderEdit_1.REMINDER_MAX_DAYS * 86_400 };
/** Why a new reminder can't be set, or null when it can. Pure. */
function reminderRequestProblem(input) {
    if (!input.text.trim())
        return "The reminder text can't be empty.";
    if (input.text.length > reminderEdit_1.REMINDER_TEXT_MAX)
        return `Keep the reminder under ${reminderEdit_1.REMINDER_TEXT_MAX} characters.`;
    if (!input.durationSec || input.durationSec < reminderEdit_1.REMINDER_MIN_SECONDS)
        return "Invalid duration. Use formats like `30m`, `2h`, `1d 12h`. Minimum is 10 seconds.";
    if (input.durationSec > exports.REMINDER_BOUNDS.maxSeconds)
        return `Reminders cannot be set more than ${reminderEdit_1.REMINDER_MAX_DAYS} days ahead.`;
    if (input.pending >= exports.MAX_PENDING_PER_USER)
        return `You already have ${input.pending} pending reminders. Cancel one with \`/remindme cancel\` first.`;
    return null;
}
/** Only Discord message links are kept as a reminder's jump link. Pure. */
function safeJumpUrl(url) {
    if (!url)
        return undefined;
    return /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/channels\/(?:\d{17,20}|@me)\/\d{17,20}\/\d{17,20}$/.test(url) ? url : undefined;
}
/** The default text for a reminder about a message: its first line, or what it carries. Pure. */
function messageReminderText(note, message) {
    const n = note?.trim();
    if (n)
        return n.slice(0, reminderEdit_1.REMINDER_TEXT_MAX);
    const firstLine = message.content.split("\n").find(l => l.trim())?.trim() ?? "";
    const what = firstLine
        ? `“${firstLine.length > 200 ? `${firstLine.slice(0, 199)}…` : firstLine}”`
        : message.attachments ? `${message.attachments} attachment${message.attachments === 1 ? "" : "s"}` : "a message";
    return `Message from ${message.authorTag}: ${what}`.slice(0, reminderEdit_1.REMINDER_TEXT_MAX);
}
/** One line of the reminders list. Pure. */
function reminderListLine(task) {
    const payload = (0, timedActions_1.decodePersonalReminder)(task.payload);
    const ts = Math.floor(new Date(task.executeAt).getTime() / 1000);
    const text = payload?.text ?? "(unreadable reminder)";
    const shown = text.length > 80 ? `${text.slice(0, 79)}…` : text;
    return `⏰ \`${task.id}\` · <t:${ts}:R>${payload?.repeat ? ` · 🔁 ${payload.repeat}` : ""}${payload?.jumpUrl ? ` · [message](${payload.jumpUrl})` : ""}\n-# ${shown.replace(/\n/g, " ")}`;
}
/** Validate, save and arm a reminder. Errors come back as text for the user. */
async function createPersonalReminder(client, input) {
    const pending = await (0, scheduler_1.getTasksForCreator)(input.userId, "personal_reminder");
    const problem = reminderRequestProblem({ text: input.text, durationSec: input.durationSec, pending: pending.length });
    if (problem)
        return { ok: false, error: problem };
    const setAt = Date.now();
    const fireAt = new Date(setAt + input.durationSec * 1000);
    const jumpUrl = safeJumpUrl(input.jumpUrl);
    const task = await (0, scheduler_1.createTask)(input.guildId ?? "dm", input.channelId, input.userId, "personal_reminder", (0, timedActions_1.encodePersonalReminder)({
        text: input.text.trim(),
        inChannel: input.inChannel,
        sourceName: input.guildName ?? "Direct Message",
        setAt,
        ...(input.repeat ? { repeat: input.repeat } : {}),
        ...(jumpUrl ? { jumpUrl } : {}),
    }), fireAt, (0, timedActions_1.reminderRepeatIntervalMs)(input.repeat));
    (0, schedulerRunner_1.scheduleTask)(client, task);
    return { ok: true, task, fireAt };
}
