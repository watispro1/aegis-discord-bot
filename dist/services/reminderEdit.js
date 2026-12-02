"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REMINDER_TEXT_MAX = exports.REMINDER_MAX_DAYS = exports.REMINDER_MIN_SECONDS = void 0;
exports.planReminderEdit = planReminderEdit;
/**
 * /remindme edit: work out the new reminder from what the user changed. Pure,
 * so every rule (limits, repeat on and off, nothing changed) is unit-tested.
 */
const timedActions_1 = require("./timedActions");
exports.REMINDER_MIN_SECONDS = 10;
exports.REMINDER_MAX_DAYS = 365;
exports.REMINDER_TEXT_MAX = 512;
function planReminderEdit(current, input, now = Date.now()) {
    if (input.text === null && input.durationSec === null && input.repeat === null) {
        return { ok: false, error: "Change at least one of `reminder`, `duration` or `repeat`." };
    }
    const changes = [];
    const payload = { ...current };
    if (input.text !== null) {
        const text = input.text.trim();
        if (!text)
            return { ok: false, error: "The reminder text can't be empty." };
        if (text.length > exports.REMINDER_TEXT_MAX)
            return { ok: false, error: `Keep the reminder under ${exports.REMINDER_TEXT_MAX} characters.` };
        payload.text = text;
        changes.push("text");
    }
    let executeAt;
    if (input.durationSec !== null) {
        if (input.durationSec < exports.REMINDER_MIN_SECONDS)
            return { ok: false, error: "Use a duration like `30m`, `2h` or `1d`. The minimum is 10 seconds." };
        if (input.durationSec > exports.REMINDER_MAX_DAYS * 86_400)
            return { ok: false, error: `Reminders can't be set more than ${exports.REMINDER_MAX_DAYS} days ahead.` };
        executeAt = new Date(now + input.durationSec * 1000);
        changes.push("time");
    }
    let intervalMs;
    if (input.repeat !== null) {
        if (input.repeat === "none")
            delete payload.repeat;
        else
            payload.repeat = input.repeat;
        intervalMs = (0, timedActions_1.reminderRepeatIntervalMs)(payload.repeat);
        changes.push("repeat");
    }
    return { ok: true, payload, ...(executeAt ? { executeAt } : {}), ...(intervalMs !== undefined ? { intervalMs } : {}), changes };
}
