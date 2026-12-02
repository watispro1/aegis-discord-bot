"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseModmailSettings = parseModmailSettings;
exports.parseModmailBlock = parseModmailBlock;
exports.parseDigestSettings = parseDigestSettings;
/** Form parsing for the ModMail and Digest pages. Same rules as validation.ts. */
const modmailLogic_1 = require("../../services/modmailLogic");
const digestLogic_1 = require("../../services/digestLogic");
const moduleValidation_1 = require("./moduleValidation");
const validation_1 = require("./validation");
const SNOWFLAKE = /^\d{17,20}$/;
/** A saved channel may be kept as is (it can be a forum set with /modmail setup); a new pick must be a visible text channel. */
function keptOrChannel(body, key, ctx, errors, required, label, saved) {
    const raw = (0, validation_1.field)(body, key);
    if (raw && raw === saved && !ctx.hiddenChannelIds?.has(raw))
        return raw;
    return (0, validation_1.channel)(body, key, ctx, errors, required, label);
}
function parseModmailSettings(body, ctx, saved, guildId = "") {
    const errors = new validation_1.Errors();
    const enabled = (0, validation_1.checkbox)(body, "enabled");
    const channelId = keptOrChannel(body, "channelId", ctx, errors, enabled, "ModMail channel", saved.channelId);
    const roleRaw = (0, validation_1.field)(body, "staffRoleId");
    let staffRoleId = null;
    if (roleRaw) {
        const found = ctx.roles.get(roleRaw);
        // @everyone as the staff role would let every member answer and close tickets.
        if (roleRaw === guildId)
            errors.add("staffRoleId", "@everyone can't be the staff role. Pick a staff role.");
        else if (!found)
            errors.add("staffRoleId", "That role does not exist in this server. Pick one from the list.");
        // Granting ModMail access is a privilege: same hierarchy rule as every role picker.
        else if (found.aboveViewer && roleRaw !== saved.staffRoleId)
            errors.add("staffRoleId", validation_1.ROLE_ABOVE_VIEWER_ERROR);
        else
            staffRoleId = roleRaw;
    }
    const prefix = (0, validation_1.field)(body, "relayPrefix").trim();
    if (prefix.length > modmailLogic_1.MODMAIL_PREFIX_MAX || /\s/.test(prefix))
        errors.add("relayPrefix", `The prefix is up to ${modmailLogic_1.MODMAIL_PREFIX_MAX} characters with no spaces, or blank to turn it off.`);
    const greeting = (0, validation_1.checkbox)(body, "mg_on") ? (0, moduleValidation_1.readEmbed)(body, "mg_", errors) : null;
    const closeMessage = (0, validation_1.checkbox)(body, "mc_on") ? (0, moduleValidation_1.readEmbed)(body, "mc_", errors) : null;
    return (0, validation_1.finish)(errors, (0, modmailLogic_1.normalizeModmailConfig)({
        ...saved, enabled, channelId, staffRoleId, relayPrefix: prefix,
        pingStaff: (0, validation_1.checkbox)(body, "pingStaff"), anonymousByDefault: (0, validation_1.checkbox)(body, "anonymousByDefault"),
        greeting, closeMessage,
    }));
}
function parseModmailBlock(body, saved, block) {
    const errors = new validation_1.Errors();
    const userId = (0, validation_1.field)(body, "userId").trim();
    if (!SNOWFLAKE.test(userId))
        errors.add("userId", "Enter a Discord user ID (17–20 digits). Right-click the member → Copy User ID.");
    return (0, validation_1.finish)(errors, { userId, config: (0, modmailLogic_1.withBlocked)(saved, userId, block) });
}
function parseDigestSettings(body, ctx, saved) {
    const errors = new validation_1.Errors();
    const tz = (0, validation_1.field)(body, "timezone").trim() || "UTC";
    if (!(0, digestLogic_1.isValidTimeZone)(tz))
        errors.add("timezone", "Use an IANA time zone such as UTC, America/Chicago or Europe/London.");
    return (0, validation_1.finish)(errors, (0, digestLogic_1.normalizeDigestConfig)({
        enabled: (0, validation_1.checkbox)(body, "enabled"),
        channelId: keptOrChannel(body, "channelId", ctx, errors, false, "digest channel", saved.channelId),
        day: (0, validation_1.integer)(body, "day", 0, 6, "The day", errors, { blank: 1 }),
        hour: (0, validation_1.integer)(body, "hour", 0, 23, "The hour", errors, { blank: 9 }),
        timezone: tz,
    }));
}
