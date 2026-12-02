"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.WELCOME_MESSAGE_MAX = exports.MAX_TIMEOUT_MINUTES = exports.ESCALATION_ROWS = exports.LOG_CATEGORY_LABELS = exports.SECTION_TITLES = exports.SETTINGS_SECTIONS = void 0;
exports.isSettingsSection = isSettingsSection;
exports.parseLogging = parseLogging;
exports.parseEscalation = parseEscalation;
exports.parseWelcome = parseWelcome;
exports.welcomePreview = welcomePreview;
exports.parseTickets = parseTickets;
exports.parseVerification = parseVerification;
exports.isStarboardEmoji = isStarboardEmoji;
exports.parseStarboard = parseStarboard;
/**
 * Validation for the settings sections (logging, escalation, welcome, tickets,
 * verification, starboard). Each parser takes the raw urlencoded body plus the
 * channels and roles the bot can see, and returns either a clean value ready
 * for the matching service or a map of field errors. Limits match the slash
 * commands that set the same values. Automod has its own module.
 */
const configuration_1 = require("../../services/configuration");
const ticketTranscript_1 = require("../../services/ticketTranscript");
const verificationLogic_1 = require("../../services/verificationLogic");
const communityLogic_1 = require("../../services/communityLogic");
const mediaSafety_1 = require("../../services/mediaSafety");
const formFields_1 = require("./formFields");
exports.SETTINGS_SECTIONS = ["logging", "escalation", "automod", "welcome", "tickets", "verification", "starboard", "goodbye"];
function isSettingsSection(value) {
    return typeof value === "string" && exports.SETTINGS_SECTIONS.includes(value);
}
exports.SECTION_TITLES = {
    logging: "Logging",
    escalation: "Escalation",
    automod: "Automod",
    welcome: "Welcome",
    tickets: "Tickets",
    verification: "Verification",
    starboard: "Starboard",
    goodbye: "Goodbye",
};
exports.LOG_CATEGORY_LABELS = [
    ["modActions", "Moderation actions"],
    ["memberJoins", "Member joins"],
    ["memberLeaves", "Member leaves"],
    ["messageEdits", "Message edits"],
    ["messageDeletes", "Message deletes"],
    ["roleChanges", "Role changes"],
    ["channelEvents", "Channel events"],
    ["voiceEvents", "Voice activity"],
];
exports.ESCALATION_ROWS = 8;
exports.MAX_TIMEOUT_MINUTES = 28 * 24 * 60;
exports.WELCOME_MESSAGE_MAX = 1000;
function parseLogging(body, ctx) {
    const errors = new formFields_1.Errors();
    const loggingEnabled = (0, formFields_1.checkbox)(body, "loggingEnabled");
    const loggingChannelId = (0, formFields_1.channel)(body, "loggingChannelId", ctx, errors, loggingEnabled, "log channel");
    const logCategories = Object.fromEntries(exports.LOG_CATEGORY_LABELS.map(([key]) => [key, (0, formFields_1.checkbox)(body, `cat_${key}`)]));
    return (0, formFields_1.finish)(errors, { loggingEnabled, loggingChannelId, logCategories });
}
function parseEscalation(body) {
    const errors = new formFields_1.Errors();
    const enabled = (0, formFields_1.checkbox)(body, "enabled");
    const expiry = (0, formFields_1.integer)(body, "warnExpiryDays", 0, configuration_1.MAX_WARN_EXPIRY_DAYS, "Warning expiry", errors, { blank: 0 });
    const thresholds = [];
    const seen = new Set();
    for (let i = 0; i < exports.ESCALATION_ROWS; i++) {
        const atRaw = (0, formFields_1.field)(body, `t_at_${i}`);
        const actionRaw = (0, formFields_1.field)(body, `t_action_${i}`);
        if (atRaw === "" && (actionRaw === "" || actionRaw === "none"))
            continue;
        const atWarnings = (0, formFields_1.integer)(body, `t_at_${i}`, 1, 100, "Warning count", errors);
        if (actionRaw !== "timeout" && actionRaw !== "kick" && actionRaw !== "ban") {
            errors.add(`t_action_${i}`, "Pick timeout, kick or ban.");
            continue;
        }
        if (seen.has(atWarnings)) {
            errors.add(`t_at_${i}`, `There is already a step at ${atWarnings} warnings.`);
            continue;
        }
        seen.add(atWarnings);
        if (actionRaw === "timeout") {
            const durationMinutes = (0, formFields_1.integer)(body, `t_duration_${i}`, 1, exports.MAX_TIMEOUT_MINUTES, "Timeout length", errors);
            thresholds.push({ atWarnings, action: "timeout", durationMinutes });
        }
        else {
            thresholds.push({ atWarnings, action: actionRaw });
        }
    }
    if (enabled && thresholds.length === 0 && errors.empty) {
        errors.add("enabled", "Add at least one step before turning escalation on.");
    }
    thresholds.sort((a, b) => a.atWarnings - b.atWarnings);
    return (0, formFields_1.finish)(errors, { enabled, thresholds, warnExpiryDays: expiry === 0 ? null : expiry });
}
function parseWelcome(body, ctx, saved = {}) {
    const errors = new formFields_1.Errors();
    const welcomeEnabled = (0, formFields_1.checkbox)(body, "welcomeEnabled");
    const welcomeChannelId = (0, formFields_1.channel)(body, "welcomeChannelId", ctx, errors, welcomeEnabled, "welcome channel");
    // Keep the message's own line breaks; only trim the ends.
    const rawMessage = body?.welcomeMessage;
    const welcomeMessage = (typeof rawMessage === "string" ? rawMessage : "").replace(/\r\n/g, "\n").trim();
    if (welcomeMessage === "")
        errors.add("welcomeMessage", "Write a welcome message.");
    else if (welcomeMessage.length > exports.WELCOME_MESSAGE_MAX) {
        errors.add("welcomeMessage", `Keep the message under ${exports.WELCOME_MESSAGE_MAX} characters (it is ${welcomeMessage.length}).`);
    }
    const welcomeRoleId = (0, formFields_1.role)(body, "welcomeRoleId", ctx, errors, false, "join role", { saved: saved.welcomeRoleId ?? null });
    return (0, formFields_1.finish)(errors, { welcomeEnabled, welcomeChannelId, welcomeMessage, welcomeRoleId });
}
/** The welcome text as it would look for `username`; mentions are shown as plain @names. */
function welcomePreview(template, sample) {
    const marker = "\u0000user\u0000";
    return (0, communityLogic_1.renderWelcomeTemplate)(template, { userId: marker, username: sample.username, serverName: sample.serverName, memberCount: sample.memberCount })
        .split(`<@${marker}>`)
        .join(`@${sample.username}`);
}
function parseTickets(body, ctx) {
    const errors = new formFields_1.Errors();
    const transcriptLogging = (0, formFields_1.checkbox)(body, "transcriptLogging");
    const logChannelId = (0, formFields_1.channel)(body, "logChannelId", ctx, errors, false, "transcript channel");
    const autoCloseHours = (0, formFields_1.integer)(body, "autoCloseHours", 0, ticketTranscript_1.MAX_TICKET_AUTOCLOSE_HOURS, "Auto-close", errors);
    return (0, formFields_1.finish)(errors, { logChannelId, autoCloseHours, transcriptLogging });
}
function parseVerification(body, ctx, saved = {}) {
    const errors = new formFields_1.Errors();
    const enabled = (0, formFields_1.checkbox)(body, "enabled");
    const verifiedRoleId = (0, formFields_1.role)(body, "verifiedRoleId", ctx, errors, true, "verified role", { saved: saved.verifiedRoleId ?? null }) ?? "";
    const typeRaw = (0, formFields_1.field)(body, "type");
    if (typeRaw !== "button" && typeRaw !== "captcha")
        errors.add("type", "Pick button or captcha.");
    const kickUnverifiedMinutes = (0, formFields_1.integer)(body, "kickUnverifiedMinutes", 0, verificationLogic_1.MAX_KICK_UNVERIFIED_MINUTES, "Auto-kick delay", errors, { blank: 0 });
    return (0, formFields_1.finish)(errors, {
        enabled,
        verifiedRoleId,
        type: typeRaw === "captcha" ? "captcha" : "button",
        kickUnverifiedMinutes,
    });
}
/** A custom emoji (<:name:id> or <a:name:id>) or one Unicode emoji, as `/starboard emoji` takes. */
function isStarboardEmoji(value) {
    if (/^<a?:\w{2,32}:\d{17,20}>$/.test(value))
        return true;
    if (value.length === 0 || value.length > 32)
        return false;
    // The whole value must be exactly one emoji sequence, so "⭐1" or "⭐x" is refused.
    return SINGLE_EMOJI.test(value);
}
/** One pictograph with optional variation selector / skin tone. */
const EMOJI_PART = String.raw `\p{Extended_Pictographic}(?:\uFE0F|\p{Emoji_Modifier})?`;
/**
 * Exactly one Unicode emoji sequence: a keycap, a flag (one or two regional
 * indicators), or pictographs joined by ZWJ with an optional tag sequence
 * (subdivision flags such as England).
 */
const SINGLE_EMOJI = new RegExp(String.raw `^(?:[#*0-9]\uFE0F?\u20E3|\p{Regional_Indicator}{1,2}|${EMOJI_PART}(?:\u200D${EMOJI_PART})*(?:[\u{E0020}-\u{E007E}]+\u{E007F})?)$`, "u");
function parseStarboard(body, ctx, previous = { ignoredChannels: [], ignoredRoles: [] }) {
    const errors = new formFields_1.Errors();
    const enabled = (0, formFields_1.checkbox)(body, "enabled");
    const channelId = (0, formFields_1.channel)(body, "channelId", ctx, errors, enabled, "starboard channel");
    const threshold = (0, formFields_1.integer)(body, "threshold", 1, 100, "Star threshold", errors);
    const selfStar = (0, formFields_1.checkbox)(body, "selfStar");
    const emoji = (0, formFields_1.field)(body, "emoji") || "⭐";
    if (!isStarboardEmoji(emoji))
        errors.add("emoji", "Use one emoji, such as ⭐ or 🌟, or a custom emoji written as <:name:id>.");
    const ignoredChannels = (0, formFields_1.pickedIds)(body, "ignoredChannels", id => ctx.textChannelIds.has(id), previous.ignoredChannels, "ignored channels", errors);
    const ignoredRoles = (0, formFields_1.pickedIds)(body, "ignoredRoles", id => ctx.roles.has(id), previous.ignoredRoles, "ignored roles", errors);
    let mediaSafety;
    if (body.mediaSafetyMode !== undefined) {
        const mode = (0, formFields_1.field)(body, "mediaSafetyMode");
        if (!mediaSafety_1.MEDIA_SAFETY_MODES.includes(mode))
            errors.add("mediaSafetyMode", "Pick placeholder or spoiler.");
        else
            mediaSafety = { enabled: (0, formFields_1.checkbox)(body, "mediaSafetyEnabled"), mode: mode };
    }
    return (0, formFields_1.finish)(errors, { enabled, channelId, threshold, selfStar, emoji, ignoredChannels, ignoredRoles, ...(mediaSafety ? { mediaSafety } : {}) });
}
