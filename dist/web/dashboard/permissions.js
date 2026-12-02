"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.guildInviteUrl = exports.DASHBOARD_PERMISSION_BITS = void 0;
exports.canManageGuild = canManageGuild;
exports.isSnowflake = isSnowflake;
exports.partitionGuilds = partitionGuilds;
/**
 * Who may use the dashboard for a server: its owner, or anyone holding
 * Administrator or Manage Server. Pure helpers, unit-tested.
 */
const discord_js_1 = require("discord.js");
exports.DASHBOARD_PERMISSION_BITS = discord_js_1.PermissionFlagsBits.Administrator | discord_js_1.PermissionFlagsBits.ManageGuild;
function toBigInt(value) {
    if (typeof value === "bigint")
        return value;
    if (typeof value === "number")
        return Number.isSafeInteger(value) && value >= 0 ? BigInt(value) : 0n;
    if (typeof value === "string" && /^\d{1,30}$/.test(value))
        return BigInt(value);
    return 0n;
}
/** True when the bitfield includes Administrator or Manage Server, or the user owns the server. */
function canManageGuild(permissions, isOwner = false) {
    if (isOwner)
        return true;
    return (toBigInt(permissions) & exports.DASHBOARD_PERMISSION_BITS) !== 0n;
}
const SNOWFLAKE = /^\d{17,20}$/;
function isSnowflake(value) {
    return typeof value === "string" && SNOWFLAKE.test(value);
}
/** Split the user's guild list into dashboard servers and invite candidates; everything else is dropped. */
function partitionGuilds(guilds, botHasGuild) {
    const manageable = [];
    const invitable = [];
    for (const g of guilds) {
        if (!g || !isSnowflake(g.id) || !canManageGuild(g.permissions, g.owner === true))
            continue;
        (botHasGuild(g.id) ? manageable : invitable).push(g);
    }
    const byName = (a, b) => a.name.localeCompare(b.name);
    return { manageable: manageable.sort(byName), invitable: invitable.sort(byName) };
}
var invite_1 = require("../invite");
Object.defineProperty(exports, "guildInviteUrl", { enumerable: true, get: function () { return invite_1.guildInviteUrl; } });
