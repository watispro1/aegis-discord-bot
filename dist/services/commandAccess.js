"use strict";
/**
 * Pure permission rules for /help visibility and /userinfo moderator-only fields.
 * Permissions are plain bigint bitfields so this stays free of Discord imports.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODERATION_PERMISSION_BITS = void 0;
exports.hasModerationPermissions = hasModerationPermissions;
exports.canUseCommand = canUseCommand;
exports.searchCommands = searchCommands;
const ADMINISTRATOR = 1n << 3n;
const KICK_MEMBERS = 1n << 1n;
const BAN_MEMBERS = 1n << 2n;
const MANAGE_MESSAGES = 1n << 13n;
const MODERATE_MEMBERS = 1n << 40n;
/** Permissions that count as "moderation" for showing warn counts and trust scores. */
exports.MODERATION_PERMISSION_BITS = [
    KICK_MEMBERS,
    BAN_MEMBERS,
    MANAGE_MESSAGES,
    MODERATE_MEMBERS,
];
function hasModerationPermissions(memberPermissions) {
    if (memberPermissions == null)
        return false;
    if ((memberPermissions & ADMINISTRATOR) === ADMINISTRATOR)
        return true;
    return exports.MODERATION_PERMISSION_BITS.some(bit => (memberPermissions & bit) === bit);
}
/** Whether the invoking member could run this command where /help was used. */
function canUseCommand(cmd, ctx) {
    if (!ctx.inGuild) {
        if (cmd.guildOnly || cmd.dmPermission === false)
            return false;
        return !cmd.userPermissions;
    }
    const perms = ctx.memberPermissions ?? 0n;
    if ((perms & ADMINISTRATOR) === ADMINISTRATOR)
        return true;
    let required = cmd.userPermissions ?? 0n;
    if (cmd.defaultMemberPermissions != null && cmd.defaultMemberPermissions !== "") {
        try {
            const dmp = BigInt(cmd.defaultMemberPermissions);
            // "0" means admins only.
            if (dmp === 0n)
                return false;
            required |= dmp;
        }
        catch {
            // ignore malformed values
        }
    }
    return (perms & required) === required;
}
/**
 * Rank commands for the /help autocomplete: name prefix matches first, then name
 * contains, then description / category / subcommand matches; alphabetical within a tier.
 */
function searchCommands(list, query, limit = 25) {
    const q = query.trim().toLowerCase().replace(/^\//, "");
    const tier = (c) => {
        if (!q)
            return 0;
        const name = c.name.toLowerCase();
        if (name.startsWith(q))
            return 0;
        if (name.includes(q))
            return 1;
        const hay = `${c.description} ${c.category} ${(c.subcommands ?? []).join(" ")}`.toLowerCase();
        return hay.includes(q) ? 2 : -1;
    };
    return list
        .map(c => ({ c, t: tier(c) }))
        .filter(x => x.t >= 0)
        .sort((a, b) => a.t - b.t || a.c.name.localeCompare(b.c.name))
        .slice(0, limit)
        .map(x => x.c);
}
