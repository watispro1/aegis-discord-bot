"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNDO_WINDOW_MS = void 0;
exports.isUndoWindowOpen = isUndoWindowOpen;
exports.undoPermissionFor = undoPermissionFor;
exports.canPressUndo = canPressUndo;
exports.buildUndoButton = buildUndoButton;
/**
 * Shared rules for the Undo button shown after /warn, /timeout and /ban.
 * Pure helpers only, so they can be unit-tested without Discord or Mongo.
 */
const discord_js_1 = require("discord.js");
/** How long the Undo button stays usable after the action. */
exports.UNDO_WINDOW_MS = 5 * 60 * 1000;
/** True while an action taken at `actionAtMs` can still be undone at `nowMs`. */
function isUndoWindowOpen(actionAtMs, nowMs, windowMs = exports.UNDO_WINDOW_MS) {
    const elapsed = nowMs - actionAtMs;
    return elapsed >= 0 && elapsed <= windowMs;
}
/** Permission a moderator needs to press Undo for each action. */
function undoPermissionFor(action) {
    return action === "ban" ? discord_js_1.PermissionFlagsBits.BanMembers : discord_js_1.PermissionFlagsBits.ModerateMembers;
}
/** Only staff holding the action's permission may press Undo. */
function canPressUndo(action, permissions) {
    return permissions?.has(undoPermissionFor(action)) === true;
}
/** Undo button with a consistent look. `done` renders it disabled as "Undone". */
function buildUndoButton(customId, state = "ready") {
    const label = state === "done" ? "Undone" : state === "expired" ? "Undo expired" : "Undo (5 min)";
    return new discord_js_1.ButtonBuilder()
        .setCustomId(customId)
        .setLabel(label)
        .setStyle(discord_js_1.ButtonStyle.Danger)
        .setEmoji("↩️")
        .setDisabled(state !== "ready");
}
