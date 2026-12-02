"use strict";
/**
 * Pure helpers for timed actions persisted through the Mongo-backed scheduler
 * (`ScheduledTask` documents). Kept free of Discord/Mongo imports so they can
 * be unit-tested directly.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEMP_BAN_MAX_SECONDS = exports.TEMP_BAN_MIN_SECONDS = exports.REMINDER_SNOOZE_PREFIX = exports.SNOOZE_OPTIONS_MINUTES = exports.MAX_TIMEOUT_MS = void 0;
exports.nextTimerDelay = nextTimerDelay;
exports.reminderRepeatIntervalMs = reminderRepeatIntervalMs;
exports.reminderSnoozeCustomId = reminderSnoozeCustomId;
exports.parseReminderSnoozeCustomId = parseReminderSnoozeCustomId;
exports.reminderPostsInChannel = reminderPostsInChannel;
exports.reminderChannelContent = reminderChannelContent;
exports.encodePersonalReminder = encodePersonalReminder;
exports.decodePersonalReminder = decodePersonalReminder;
exports.encodeChannelUnlock = encodeChannelUnlock;
exports.decodeChannelUnlock = decodeChannelUnlock;
exports.tempBanMarker = tempBanMarker;
exports.shouldLiftTimedBan = shouldLiftTimedBan;
exports.isUnknownBanError = isUnknownBanError;
exports.encodeTimedUnban = encodeTimedUnban;
exports.decodeTimedUnban = decodeTimedUnban;
exports.afterTaskFailure = afterTaskFailure;
/** Largest delay Node's setTimeout honours (~24.8 days); longer values fire after 1 ms. */
exports.MAX_TIMEOUT_MS = 2_147_483_647;
/**
 * Work out how long to wait before the next timer tick for a task due at `executeAt`.
 * `final` is false when the delay had to be chunked and the task must be re-armed
 * rather than executed when the timer fires.
 */
function nextTimerDelay(executeAtMs, nowMs) {
    const remaining = Math.max(0, executeAtMs - nowMs);
    if (remaining > exports.MAX_TIMEOUT_MS)
        return { waitMs: exports.MAX_TIMEOUT_MS, final: false };
    return { waitMs: remaining, final: true };
}
const DAY_MS = 86_400_000;
/** Interval for a repeating reminder, or null for a one-off. */
function reminderRepeatIntervalMs(repeat) {
    if (repeat === "daily")
        return DAY_MS;
    if (repeat === "weekly")
        return 7 * DAY_MS;
    return null;
}
/** Snooze lengths offered on a delivered reminder, in minutes. */
exports.SNOOZE_OPTIONS_MINUTES = [10, 60];
exports.REMINDER_SNOOZE_PREFIX = "remindsnooze_";
function reminderSnoozeCustomId(userId, minutes) {
    return `${exports.REMINDER_SNOOZE_PREFIX}${userId}_${minutes}`;
}
/** Parse a snooze button id; only the offered lengths are accepted. */
function parseReminderSnoozeCustomId(customId) {
    const m = /^remindsnooze_(\d{1,20})_(\d{1,4})$/.exec(customId);
    if (!m)
        return null;
    const minutes = Number(m[2]);
    if (!exports.SNOOZE_OPTIONS_MINUTES.includes(minutes))
        return null;
    return { userId: m[1], minutes };
}
/**
 * Whether a due reminder is also posted in the channel it was set from: when
 * the user asked for that, or when the DM could not be delivered (closed DMs,
 * unknown user), so the reminder is not lost.
 */
function reminderPostsInChannel(inChannel, dmDelivered) {
    return inChannel || !dmDelivered;
}
/**
 * The channel message for a due reminder. The text is shown only when the
 * user asked for a channel ping; a DM-only reminder was set privately, so the
 * fallback after a failed DM pings them without saying what it was about.
 */
function reminderChannelContent(creatorId, text, inChannel) {
    if (inChannel)
        return `<@${creatorId}> ⏰ **Reminder:** ${text}`;
    return `<@${creatorId}> ⏰ A reminder you set is due, but I couldn't DM it to you. Allow direct messages from this server's members so I can deliver reminders privately.`;
}
function encodePersonalReminder(payload) {
    return JSON.stringify(payload);
}
function decodePersonalReminder(raw) {
    try {
        const obj = JSON.parse(raw);
        if (!obj || typeof obj !== "object")
            return null;
        const o = obj;
        if (typeof o.text !== "string" || o.text.length === 0)
            return null;
        const payload = {
            text: o.text,
            inChannel: o.inChannel === true,
            sourceName: typeof o.sourceName === "string" ? o.sourceName : "Direct Message",
            setAt: typeof o.setAt === "number" && Number.isFinite(o.setAt) ? o.setAt : Date.now(),
        };
        if (o.repeat === "daily" || o.repeat === "weekly")
            payload.repeat = o.repeat;
        if (typeof o.jumpUrl === "string" && o.jumpUrl.startsWith("https://"))
            payload.jumpUrl = o.jumpUrl;
        return payload;
    }
    catch {
        return null;
    }
}
function encodeChannelUnlock(payload) {
    return JSON.stringify(payload);
}
function decodeChannelUnlock(raw) {
    try {
        const obj = JSON.parse(raw);
        if (obj && typeof obj === "object") {
            const o = obj;
            return {
                moderatorTag: typeof o.moderatorTag === "string" ? o.moderatorTag : "Unknown",
                durationMinutes: typeof o.durationMinutes === "number" ? o.durationMinutes : 0,
            };
        }
    }
    catch {
        // fall through
    }
    // An unlock must still happen even if the payload is unreadable.
    return { moderatorTag: "Unknown", durationMinutes: 0 };
}
// /ban duration (temporary ban)
/** Shortest and longest temporary ban `/ban duration:` accepts. */
exports.TEMP_BAN_MIN_SECONDS = 60;
exports.TEMP_BAN_MAX_SECONDS = 365 * 86_400;
/** The marker `/ban duration:` puts at the start of the ban reason. */
function tempBanMarker(banRef) {
    return `[temp:${banRef}]`;
}
/**
 * Whether a timed unban should lift the member's current ban: only when the
 * ban reason still carries this task's marker. Tasks without a marker (none
 * are created that way) are allowed through for compatibility.
 */
function shouldLiftTimedBan(currentBanReason, banRef) {
    if (!banRef)
        return true;
    return typeof currentBanReason === "string" && currentBanReason.includes(tempBanMarker(banRef));
}
/** Discord's "Unknown Ban" (10026): the only lookup error that means "not banned". */
function isUnknownBanError(err) {
    return typeof err === "object" && err !== null && err.code === 10026;
}
function encodeTimedUnban(payload) {
    return JSON.stringify(payload);
}
/** Never throws: a ban must still be lifted even if its payload is unreadable. */
function decodeTimedUnban(raw) {
    try {
        const o = JSON.parse(raw);
        if (o && typeof o === "object") {
            return {
                moderatorId: typeof o.moderatorId === "string" ? o.moderatorId : "",
                moderatorTag: typeof o.moderatorTag === "string" ? o.moderatorTag : "Unknown",
                caseId: typeof o.caseId === "string" ? o.caseId : null,
                durationSeconds: typeof o.durationSeconds === "number" && Number.isFinite(o.durationSeconds) ? o.durationSeconds : 0,
                banRef: typeof o.banRef === "string" && /^[a-z0-9]{4,16}$/.test(o.banRef) ? o.banRef : null,
            };
        }
    }
    catch {
        // fall through
    }
    return { moderatorId: "", moderatorTag: "Unknown", caseId: null, durationSeconds: 0, banRef: null };
}
// Scheduler retry policy
/**
 * What to do after a task failed `attempts` times. One-off tasks retry and are
 * then dropped. A recurring task is never dropped for a run that failed: it
 * skips that run and waits for the next one, so a channel that is hidden for
 * a while doesn't kill the schedule.
 */
function afterTaskFailure(attempts, maxAttempts, recurring) {
    if (attempts < maxAttempts)
        return "retry";
    return recurring ? "skip-to-next" : "delete";
}
