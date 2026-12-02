"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUGGESTION_FILTERS = exports.SUGGESTION_NOTE_MAX = exports.SCHEDULED_MESSAGE_MAX = exports.AUTORESPONDER_RESPONSE_MAX = exports.AUTORESPONDER_TRIGGER_MAX = void 0;
exports.multiline = multiline;
exports.parseColor = parseColor;
exports.readEmbed = readEmbed;
exports.parseAnnouncement = parseAnnouncement;
exports.parseGoodbye = parseGoodbye;
exports.parseWelcomeEmbed = parseWelcomeEmbed;
exports.parseLogChannels = parseLogChannels;
exports.parseAutoResponder = parseAutoResponder;
exports.isResponderId = isResponderId;
exports.parseAutomation = parseAutomation;
exports.isTaskId = isTaskId;
exports.isMessageId = isMessageId;
exports.isSuggestionId = isSuggestionId;
exports.parseSuggestionReview = parseSuggestionReview;
exports.parseSuggestionFilter = parseSuggestionFilter;
exports.parseSuggestionChannel = parseSuggestionChannel;
/**
 * Validation for the module pages and the embed builder. Same conventions as
 * validation.ts: every reader takes the raw urlencoded body, nothing is
 * trusted, and errors are keyed by field name so the form can point at them.
 * Limits match Discord's (services/embedSpec.ts).
 */
const embedSpec_1 = require("../../services/embedSpec");
const configuration_1 = require("../../services/configuration");
const duration_1 = require("../../utils/duration");
const validation_1 = require("./validation");
/** A textarea's value with its own line breaks kept (CRLF folded), ends trimmed. */
function multiline(body, key) {
    const raw = body?.[key];
    const value = Array.isArray(raw) ? raw[raw.length - 1] : raw;
    return (typeof value === "string" ? value : "").replace(/\r\n/g, "\n").trim();
}
function limited(body, key, max, label, errors, multi = false) {
    const v = multi ? multiline(body, key) : (0, validation_1.field)(body, key);
    if (v.length > max)
        errors.add(key, `${label} can be at most ${max.toLocaleString("en-US")} characters (it is ${v.length.toLocaleString("en-US")}).`);
    return v ? v.slice(0, max) : null;
}
/** "#5865f2" / "5865F2" → 0x5865f2; blank → null. */
function parseColor(raw) {
    const s = raw.trim().replace(/^#/, "");
    if (!s)
        return null;
    return /^[0-9a-f]{6}$/i.test(s) ? parseInt(s, 16) : "bad";
}
/**
 * The embed builder's fields under `p` (e_title, e_description, …, e_fname_0).
 * Returns null when every field is blank. Field rows need both a name and a
 * value; a half-filled row is an error rather than silently dropped.
 */
function readEmbed(body, p, errors) {
    const color = parseColor((0, validation_1.field)(body, `${p}color`));
    if (color === "bad")
        errors.add(`${p}color`, "Colour must be a hex code such as #5865F2.");
    const url = (key, label) => {
        const raw = (0, validation_1.field)(body, key);
        if (!raw)
            return null;
        const ok = (0, embedSpec_1.safeEmbedUrl)(raw);
        if (!ok)
            errors.add(key, `${label} must be a full https:// link to an image.`);
        return ok;
    };
    const fields = [];
    for (let i = 0; i < embedSpec_1.EMBED_BUILDER_FIELDS; i++) {
        const name = limited(body, `${p}fname_${i}`, embedSpec_1.EMBED_LIMITS.fieldName, `Field ${i + 1} name`, errors);
        const value = limited(body, `${p}fvalue_${i}`, embedSpec_1.EMBED_LIMITS.fieldValue, `Field ${i + 1} value`, errors, true);
        if (!name && !value)
            continue;
        if (!name) {
            errors.add(`${p}fname_${i}`, `Field ${i + 1} needs a name as well as a value.`);
            continue;
        }
        if (!value) {
            errors.add(`${p}fvalue_${i}`, `Field ${i + 1} needs a value as well as a name.`);
            continue;
        }
        fields.push({ name, value, inline: (0, validation_1.checkbox)(body, `${p}finline_${i}`) });
    }
    const spec = {
        title: limited(body, `${p}title`, embedSpec_1.EMBED_LIMITS.title, "Title", errors),
        description: limited(body, `${p}description`, embedSpec_1.EMBED_LIMITS.description, "Description", errors, true),
        color: color === "bad" ? null : color,
        authorName: limited(body, `${p}author`, embedSpec_1.EMBED_LIMITS.author, "Author", errors),
        footerText: limited(body, `${p}footer`, embedSpec_1.EMBED_LIMITS.footer, "Footer", errors),
        imageUrl: url(`${p}image`, "Image"),
        thumbnailUrl: url(`${p}thumbnail`, "Thumbnail"),
        fields,
    };
    if ((0, embedSpec_1.embedIsEmpty)(spec))
        return null;
    const total = (0, embedSpec_1.embedLength)(spec);
    if (total > embedSpec_1.EMBED_LIMITS.total)
        errors.add(`${p}description`, `Discord allows ${embedSpec_1.EMBED_LIMITS.total.toLocaleString("en-US")} characters across the whole embed; this one has ${total.toLocaleString("en-US")}.`);
    return spec;
}
function parseAnnouncement(body, ctx) {
    const errors = new validation_1.Errors();
    const channelId = (0, validation_1.channel)(body, "channelId", ctx, errors, true, "channel");
    const content = limited(body, "content", embedSpec_1.EMBED_LIMITS.content, "Message text", errors, true);
    const embed = readEmbed(body, "e_", errors);
    if (!embed)
        errors.add("e_title", "Give the embed at least a title, a description, a field or an image.");
    return (0, validation_1.finish)(errors, { channelId: channelId ?? "", content, embed: embed });
}
function parseGoodbye(body, ctx) {
    const errors = new validation_1.Errors();
    const goodbyeEnabled = (0, validation_1.checkbox)(body, "goodbyeEnabled");
    const goodbyeChannelId = (0, validation_1.channel)(body, "goodbyeChannelId", ctx, errors, goodbyeEnabled, "goodbye channel");
    const goodbyeMessage = multiline(body, "goodbyeMessage");
    if (goodbyeMessage.length > configuration_1.GOODBYE_MESSAGE_MAX)
        errors.add("goodbyeMessage", `Keep the message under ${configuration_1.GOODBYE_MESSAGE_MAX} characters (it is ${goodbyeMessage.length}).`);
    const goodbyeEmbed = (0, validation_1.checkbox)(body, "ge_on") ? readEmbed(body, "ge_", errors) : null;
    if (goodbyeEnabled && !goodbyeMessage && !goodbyeEmbed)
        errors.add("goodbyeMessage", "Write a goodbye message or turn on the embed.");
    return (0, validation_1.finish)(errors, { goodbyeEnabled, goodbyeChannelId, goodbyeMessage: goodbyeMessage.slice(0, configuration_1.GOODBYE_MESSAGE_MAX), goodbyeEmbed });
}
/** The welcome section's optional embed (we_ prefix, switched on by we_on). */
function parseWelcomeEmbed(body, errors = new validation_1.Errors()) {
    return (0, validation_1.checkbox)(body, "we_on") ? readEmbed(body, "we_", errors) : null;
}
/** Per-category log channel overrides (chan_<category>); blank means the main channel. */
function parseLogChannels(body, ctx, categories, errors) {
    const out = {};
    for (const key of categories) {
        const id = (0, validation_1.channel)(body, `chan_${key}`, ctx, errors, false, "log channel");
        if (id)
            out[key] = id;
    }
    return Object.keys(out).length ? out : null;
}
/* Autoresponders */
exports.AUTORESPONDER_TRIGGER_MAX = 100;
exports.AUTORESPONDER_RESPONSE_MAX = 2000;
const MATCH_TYPES = ["contains", "exact", "startsWith"];
function parseAutoResponder(body) {
    const errors = new validation_1.Errors();
    const trigger = (0, validation_1.field)(body, "trigger");
    if (trigger.length < 1)
        errors.add("trigger", "Type the text that triggers the response.");
    else if (trigger.length > exports.AUTORESPONDER_TRIGGER_MAX)
        errors.add("trigger", `Keep the trigger under ${exports.AUTORESPONDER_TRIGGER_MAX} characters.`);
    const response = multiline(body, "response");
    if (!response)
        errors.add("response", "Write the response Aegis sends.");
    else if (response.length > exports.AUTORESPONDER_RESPONSE_MAX)
        errors.add("response", `Keep the response under ${exports.AUTORESPONDER_RESPONSE_MAX} characters (it is ${response.length}).`);
    const rawType = (0, validation_1.field)(body, "matchType");
    const matchType = MATCH_TYPES.includes(rawType) ? rawType : null;
    if (!matchType)
        errors.add("matchType", "Pick how the trigger is matched.");
    return (0, validation_1.finish)(errors, { trigger, response, matchType: matchType ?? "contains" });
}
/** Responder IDs as minted by addAutoResponder ("ar-" + UUID). */
function isResponderId(id) {
    return /^ar-[0-9a-f-]{1,64}$/i.test(id);
}
/* Scheduled messages */
exports.SCHEDULED_MESSAGE_MAX = 2000;
const MIN_DELAY_S = 60;
const MAX_DELAY_S = 28 * 86_400;
function parseAutomation(body, ctx) {
    const errors = new validation_1.Errors();
    const channelId = (0, validation_1.channel)(body, "channelId", ctx, errors, true, "channel");
    const message = multiline(body, "message");
    // The embed builder is optional: a message, an embed, or both.
    const embed = readEmbed(body, "e_", errors);
    if (!message && !embed)
        errors.add("message", "Write the message to post, or build an embed below.");
    else if (message.length > exports.SCHEDULED_MESSAGE_MAX)
        errors.add("message", `Keep the message under ${exports.SCHEDULED_MESSAGE_MAX} characters (it is ${message.length}).`);
    const delay = (0, duration_1.parseFriendlyDuration)((0, validation_1.field)(body, "delay"));
    if (delay === null || delay < MIN_DELAY_S || delay > MAX_DELAY_S)
        errors.add("delay", "Post it in 1 minute to 28 days, such as 30m, 2h or 1d 12h.");
    const rawRepeat = (0, validation_1.field)(body, "repeat");
    let intervalMs = null;
    if (rawRepeat) {
        const repeat = (0, duration_1.parseFriendlyDuration)(rawRepeat);
        if (repeat === null || repeat < 10 * 60 || repeat > MAX_DELAY_S)
            errors.add("repeat", "Repeat every 10 minutes to 28 days, or leave it blank to post once.");
        else
            intervalMs = repeat * 1000;
    }
    return (0, validation_1.finish)(errors, { channelId: channelId ?? "", message, delayMs: (delay ?? 0) * 1000, intervalMs, embed });
}
/** Task IDs are Mongo ObjectIds. */
function isTaskId(id) {
    return /^[0-9a-f]{24}$/i.test(id);
}
/* Giveaways, suggestions, watchlist */
function isMessageId(id) {
    return /^\d{17,20}$/.test(id);
}
function isSuggestionId(id) {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
}
exports.SUGGESTION_NOTE_MAX = 1000;
function parseSuggestionReview(body) {
    const errors = new validation_1.Errors();
    const raw = (0, validation_1.field)(body, "action");
    const action = raw === "approve" || raw === "deny" || raw === "consider" ? raw : null;
    if (!action)
        errors.add("action", "Pick approve, consider or deny.");
    const note = multiline(body, "note");
    if (note.length > exports.SUGGESTION_NOTE_MAX)
        errors.add("note", `Keep the note under ${exports.SUGGESTION_NOTE_MAX} characters.`);
    return (0, validation_1.finish)(errors, { action: action ?? "consider", note: note || null });
}
exports.SUGGESTION_FILTERS = ["open", "approved", "rejected", "all"];
function parseSuggestionFilter(query) {
    const f = typeof query.status === "string" ? query.status : "";
    const p = typeof query.page === "string" && /^\d{1,4}$/.test(query.page) ? Math.max(1, Number(query.page)) : 1;
    return { filter: exports.SUGGESTION_FILTERS.includes(f) ? f : "open", page: p };
}
/** The suggestions channel picker on the Suggestions page (/suggest setup). */
function parseSuggestionChannel(body, ctx) {
    const errors = new validation_1.Errors();
    const suggestionsChannelId = (0, validation_1.channel)(body, "suggestionsChannelId", ctx, errors, false, "suggestions channel");
    return (0, validation_1.finish)(errors, { suggestionsChannelId });
}
