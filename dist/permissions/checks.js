"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasUserPermission = hasUserPermission;
exports.hasBotPermission = hasBotPermission;
exports.isAdmin = isAdmin;
exports.isGuildOwner = isGuildOwner;
const discord_js_1 = require("discord.js");
/**
 * Checks if the member who triggered an interaction has all of the given permissions.
 */
function hasUserPermission(interaction, ...permissions) {
    if (!interaction.memberPermissions)
        return false;
    return permissions.every(p => interaction.memberPermissions.has(p));
}
/**
 * Checks if the bot has all of the given permissions in the interaction context.
 */
function hasBotPermission(interaction, ...permissions) {
    if (!interaction.appPermissions)
        return false;
    return permissions.every(p => interaction.appPermissions.has(p));
}
/** Returns true if the user is a server administrator. */
function isAdmin(interaction) {
    return hasUserPermission(interaction, discord_js_1.PermissionFlagsBits.Administrator);
}
/** Returns true if the user is the guild owner. */
async function isGuildOwner(interaction) {
    if (!interaction.guild)
        return false;
    const guild = await interaction.guild.fetch().catch(() => null);
    return guild?.ownerId === interaction.user.id;
}
