"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.VERIFY_PANEL_DESCRIPTION_MAX = exports.TICKET_PANEL_DESCRIPTION_MAX = exports.PANEL_TITLE_MAX = void 0;
exports.parseTicketPanel = parseTicketPanel;
exports.parseVerificationPanel = parseVerificationPanel;
exports.parseRolePanelRepost = parseRolePanelRepost;
exports.rolePanelBlockedRole = rolePanelBlockedRole;
/** Panel forms: the ticket panel, the verification panel and role panel re-posts. */
const verificationLogic_1 = require("../../services/verificationLogic");
const formFields_1 = require("./formFields");
exports.PANEL_TITLE_MAX = 100;
exports.TICKET_PANEL_DESCRIPTION_MAX = 2000;
exports.VERIFY_PANEL_DESCRIPTION_MAX = 2000;
function parseTicketPanel(body, ctx) {
    const errors = new formFields_1.Errors();
    const channelId = (0, formFields_1.channel)(body, "channelId", ctx, errors, true, "channel") ?? "";
    const staffRoleId = (0, formFields_1.role)(body, "staffRoleId", ctx, errors, false, "staff role", { anyRole: true });
    const title = (0, formFields_1.optionalText)(body, "title", exports.PANEL_TITLE_MAX, "title", errors);
    const description = (0, formFields_1.optionalText)(body, "description", exports.TICKET_PANEL_DESCRIPTION_MAX, "description", errors);
    return (0, formFields_1.finish)(errors, { channelId, staffRoleId, title, description });
}
function parseVerificationPanel(body, ctx) {
    const errors = new formFields_1.Errors();
    const channelId = (0, formFields_1.channel)(body, "channelId", ctx, errors, true, "channel") ?? "";
    const verifiedRoleId = (0, formFields_1.role)(body, "verifiedRoleId", ctx, errors, true, "verified role") ?? "";
    const typeRaw = (0, formFields_1.field)(body, "type");
    if (typeRaw !== "button" && typeRaw !== "captcha")
        errors.add("type", "Pick button or captcha.");
    const kickUnverifiedMinutes = (0, formFields_1.integer)(body, "kickUnverifiedMinutes", 0, verificationLogic_1.MAX_KICK_UNVERIFIED_MINUTES, "Auto-kick delay", errors, { blank: 0 });
    const title = (0, formFields_1.optionalText)(body, "title", exports.PANEL_TITLE_MAX, "title", errors);
    const description = (0, formFields_1.optionalText)(body, "description", exports.VERIFY_PANEL_DESCRIPTION_MAX, "description", errors);
    return (0, formFields_1.finish)(errors, { channelId, verifiedRoleId, type: typeRaw === "captcha" ? "captcha" : "button", kickUnverifiedMinutes, title, description });
}
function parseRolePanelRepost(body, ctx) {
    const errors = new formFields_1.Errors();
    const channelId = (0, formFields_1.channel)(body, "channelId", ctx, errors, true, "channel") ?? "";
    return (0, formFields_1.finish)(errors, { channelId });
}
/**
 * The first of a role panel's roles the viewer may not hand out (at or above
 * their highest role), or null. Re-posting
 * puts the panel's roles in front of a new audience, so it follows the same
 * rule as /rolepanel create.
 */
function rolePanelBlockedRole(roleIds, ctx) {
    for (const id of roleIds) {
        const found = ctx.roles.get(id);
        if (found?.aboveViewer)
            return id;
    }
    return null;
}
