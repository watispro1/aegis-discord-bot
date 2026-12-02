"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.notYoursMessage = notYoursMessage;
exports.ownsComponent = ownsComponent;
/**
 * Buttons and menus on a command's reply belong to the person who ran it.
 * Collectors used to filter other people's presses out silently, which left
 * them with Discord's "This interaction failed". These helpers answer them
 * with a short private note instead.
 */
const discord_js_1 = require("discord.js");
/** The note shown to someone pressing a button on another member's reply. Pure. */
function notYoursMessage(commandName) {
    return `These buttons belong to whoever ran this. Run \`/${commandName}\` to get your own.`;
}
/**
 * True when `i` was pressed by `ownerId`. Otherwise answers privately and
 * returns false, so the caller can just `if (!(await ownsComponent(...))) return;`.
 */
async function ownsComponent(i, ownerId, commandName) {
    if (i.user.id === ownerId)
        return true;
    await i.reply({ content: notYoursMessage(commandName), flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
    return false;
}
