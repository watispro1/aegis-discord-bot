"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.caseLabel = caseLabel;
exports.caseLinkButton = caseLinkButton;
exports.userHistoryButton = userHistoryButton;
exports.dashboardButton = dashboardButton;
exports.modLogRow = modLogRow;
exports.caseActionsRow = caseActionsRow;
/**
 * Link buttons shared by moderation confirmations and the audit log.
 *
 * These are plain https link buttons, so they keep working on old messages and
 * need no customId route. They turn a log line into a one-click jump to the case
 * page or the member's case history.
 */
const discord_js_1 = require("discord.js");
const links_1 = require("../config/links");
/** Short label for a case ID without losing the part moderators recognise. */
function caseLabel(caseId) {
    return `Case ${caseId.slice(-6)}`;
}
function caseLinkButton(guildId, caseId, label) {
    return new discord_js_1.ButtonBuilder()
        .setLabel(label ?? "View case")
        .setStyle(discord_js_1.ButtonStyle.Link)
        .setURL((0, links_1.caseUrl)(guildId, caseId))
        .setEmoji("📂");
}
function userHistoryButton(guildId, userId) {
    return new discord_js_1.ButtonBuilder()
        .setLabel("User history")
        .setStyle(discord_js_1.ButtonStyle.Link)
        .setURL((0, links_1.caseListUrl)(guildId, userId))
        .setEmoji("📜");
}
function dashboardButton(guildId) {
    return new discord_js_1.ButtonBuilder()
        .setLabel("Dashboard")
        .setStyle(discord_js_1.ButtonStyle.Link)
        .setURL((0, links_1.dashboardUrl)(guildId))
        .setEmoji("🌐");
}
/** Full row for a mod-log entry: case, member history, guild dashboard. */
function modLogRow(guildId, userId, caseId) {
    const buttons = [
        ...(caseId ? [caseLinkButton(guildId, caseId, caseLabel(caseId))] : []),
        userHistoryButton(guildId, userId),
        dashboardButton(guildId),
    ];
    return new discord_js_1.ActionRowBuilder().addComponents(...buttons);
}
/** Compact row for a confirmation embed, where other action buttons already exist. */
function caseActionsRow(guildId, userId, caseId) {
    const buttons = [
        ...(caseId ? [caseLinkButton(guildId, caseId)] : []),
        userHistoryButton(guildId, userId),
    ];
    return new discord_js_1.ActionRowBuilder().addComponents(...buttons);
}
