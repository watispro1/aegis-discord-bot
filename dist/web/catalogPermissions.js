"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.permissionMatrix = permissionMatrix;
exports.botPermissionBitfield = botPermissionBitfield;
exports.botPermissionRows = botPermissionRows;
/**
 * Permission views of the command set: which member permissions each command
 * checks, and the bot permissions the invite asks for (every command's
 * `botPermissions` and `featurePermissions`, plus the channel basics).
 */
const discord_js_1 = require("discord.js");
const loader_1 = require("../commands/loader");
const botPermissionGuide_1 = require("../permissions/botPermissionGuide");
const catalog_1 = require("./catalog");
function permissionMatrix() {
    const used = new Map();
    const add = (flag, command) => {
        const bit = discord_js_1.PermissionFlagsBits[flag];
        if (bit === undefined)
            return;
        const key = (0, catalog_1.permissionLabel)(flag);
        const entry = used.get(key) ?? { flag: bit, commands: [] };
        entry.commands.push(command);
        used.set(key, entry);
    };
    for (const cmd of loader_1.commands.values()) {
        for (const permission of cmd.userPermissions ?? []) {
            try {
                for (const flag of new discord_js_1.PermissionsBitField(permission)) {
                    add(flag, `/${cmd.data.name}`);
                }
            }
            catch {
                /* ignore unresolvable permissions */
            }
        }
    }
    return [...used.entries()]
        .map(([permission, value]) => ({
        permission,
        flag: value.flag,
        commands: value.commands,
    }))
        .sort((a, b) => a.permission.localeCompare(b.permission));
}
/**
 * Bitfield of every permission the bot needs at runtime, excluding
 * Administrator. Used to build the OAuth2 invite URL so the invite screen
 * asks for exactly what the command set requires.
 */
function botPermissionBitfield() {
    let bits = 0n;
    for (const cmd of loader_1.commands.values()) {
        for (const permission of [...(cmd.botPermissions ?? []), ...(cmd.featurePermissions ?? [])]) {
            try {
                bits |= new discord_js_1.PermissionsBitField(permission).bitfield;
            }
            catch {
                /* ignore unresolvable permissions */
            }
        }
    }
    // Implicitly required to read and post in the channels Aegis is pointed at.
    for (const flag of botPermissionGuide_1.IMPLICIT_BOT_PERMISSIONS)
        bits |= flag;
    // Administrator must never be requested on the invite screen.
    bits &= ~discord_js_1.PermissionFlagsBits.Administrator;
    return bits;
}
/**
 * Each permission in the invite bitfield, with the commands that declare it.
 * The implicit channel permissions have no commands listed.
 */
function botPermissionRows() {
    const bits = botPermissionBitfield();
    const rows = [];
    for (const flag of new discord_js_1.PermissionsBitField(bits).toArray()) {
        const bit = discord_js_1.PermissionFlagsBits[flag];
        const users = [];
        for (const cmd of loader_1.commands.values()) {
            const declared = new discord_js_1.PermissionsBitField();
            for (const p of [...(cmd.botPermissions ?? []), ...(cmd.featurePermissions ?? [])]) {
                try {
                    declared.add(p);
                }
                catch { /* ignore unresolvable permissions */ }
            }
            if (bit !== undefined && declared.has(bit))
                users.push(`/${cmd.data.name}`);
        }
        rows.push({ permission: (0, catalog_1.permissionLabel)(flag), commands: users.sort(), why: botPermissionGuide_1.BOT_PERMISSION_WHY[flag] ?? "" });
    }
    return rows.sort((a, b) => a.permission.localeCompare(b.permission));
}
