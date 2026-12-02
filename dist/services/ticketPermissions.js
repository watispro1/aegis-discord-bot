"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TICKET_STAFF_PERMISSIONS = exports.TICKET_BOT_PERMISSIONS = exports.TICKET_OPENER_PERMISSIONS = void 0;
exports.grantablePermissions = grantablePermissions;
exports.ticketPermissionOverwrites = ticketPermissionOverwrites;
exports.canCreateTicketChannels = canCreateTicketChannels;
exports.ticketCreationFailureMessage = ticketCreationFailureMessage;
/**
 * Permission rules for creating a ticket channel.
 *
 * Discord refuses a permission overwrite that allows a permission the bot does
 * not hold itself, so the ticket channel's overwrites are filtered against
 * Aegis's own permissions. A server invited before Attach Files was added still
 * gets a working ticket instead of the whole creation failing.
 */
const discord_js_1 = require("discord.js");
/** What the ticket opener is allowed to do in their channel. */
exports.TICKET_OPENER_PERMISSIONS = [
    discord_js_1.PermissionFlagsBits.ViewChannel,
    discord_js_1.PermissionFlagsBits.SendMessages,
    discord_js_1.PermissionFlagsBits.ReadMessageHistory,
    discord_js_1.PermissionFlagsBits.AttachFiles,
];
/** What Aegis needs inside the channel it just created. */
exports.TICKET_BOT_PERMISSIONS = [
    discord_js_1.PermissionFlagsBits.ViewChannel,
    discord_js_1.PermissionFlagsBits.SendMessages,
    discord_js_1.PermissionFlagsBits.ManageChannels,
    discord_js_1.PermissionFlagsBits.ManageMessages,
    discord_js_1.PermissionFlagsBits.EmbedLinks,
    discord_js_1.PermissionFlagsBits.AttachFiles,
];
/** What the configured staff role may do in a ticket. */
exports.TICKET_STAFF_PERMISSIONS = [
    discord_js_1.PermissionFlagsBits.ViewChannel,
    discord_js_1.PermissionFlagsBits.SendMessages,
    discord_js_1.PermissionFlagsBits.ReadMessageHistory,
    discord_js_1.PermissionFlagsBits.AttachFiles,
    discord_js_1.PermissionFlagsBits.EmbedLinks,
];
/** The subset of `wanted` Aegis may grant in an overwrite. */
function grantablePermissions(me, wanted) {
    if (!me)
        return [...wanted];
    return wanted.filter(permission => me.permissions.has(permission));
}
/** Overwrites for a brand-new ticket channel: private, open to the opener and staff. */
function ticketPermissionOverwrites(opts) {
    const overwrites = [
        // Hidden from @everyone, including the opener until their own overwrite allows it.
        { id: opts.guildId, deny: [discord_js_1.PermissionFlagsBits.ViewChannel] },
        { id: opts.userId, allow: grantablePermissions(opts.me, exports.TICKET_OPENER_PERMISSIONS) },
        { id: opts.botId, allow: grantablePermissions(opts.me, exports.TICKET_BOT_PERMISSIONS) },
    ];
    if (opts.staffRoleId) {
        overwrites.push({ id: opts.staffRoleId, allow: grantablePermissions(opts.me, exports.TICKET_STAFF_PERMISSIONS) });
    }
    return overwrites;
}
/** Making any channel requires Manage Channels, so this is the one hard requirement. */
function canCreateTicketChannels(me) {
    return Boolean(me?.permissions.has(discord_js_1.PermissionFlagsBits.ManageChannels));
}
/** What to tell the member when a ticket could not be created, without a vague catch-all. */
function ticketCreationFailureMessage(reason) {
    switch (reason) {
        case "pending":
            return "⏳ A ticket is already being created for you. Check your ticket channel in a moment.";
        case "missing_permissions":
            return ("❌ Aegis couldn't create a ticket because it is missing the **Manage Channels** permission. " +
                "Ask a server admin to give it to Aegis's role (Server Settings → Roles), then press the button again.");
        default:
            return ("❌ Aegis couldn't create your ticket. Ask a server admin to check that Aegis has " +
                "**Manage Channels**, **View Channel** and **Send Messages**, then press the button again.");
    }
}
