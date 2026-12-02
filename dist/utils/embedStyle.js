"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COLORS = void 0;
exports.actionColor = actionColor;
exports.caseFooter = caseFooter;
exports.confirmFooter = confirmFooter;
exports.noticeFooter = noticeFooter;
exports.footer = footer;
exports.permissionName = permissionName;
exports.missingPermissionHint = missingPermissionHint;
/**
 * Shared embed styling so every command looks the same: brand colours,
 * a consistent "Aegis · …" footer, and actionable error text.
 */
exports.COLORS = {
    brand: 0x5865f2, ok: 0x57f287, warn: 0xfee75c, danger: 0xed4245, muted: 0x99aab5,
    /** Kicks and softbans: firmer than a timeout, short of a ban. */
    caution: 0xe67e22,
    /** A revoked case or warning. */
    revoked: 0x95a5a6,
    info: 0x3498db,
};
/**
 * One colour per moderation action, shared by command confirmations, DMs,
 * mod-log entries and /case, so the same action always looks the same.
 */
function actionColor(action, revoked = false) {
    if (revoked)
        return exports.COLORS.revoked;
    switch (action.toLowerCase()) {
        case "ban":
        case "massban": return exports.COLORS.danger;
        case "kick":
        case "softban": return exports.COLORS.caution;
        case "timeout":
        case "warn": return exports.COLORS.warn;
        case "unban":
        case "untimeout":
        case "removetimeout":
        case "unlock":
        case "clearwarnings": return exports.COLORS.ok;
        default: return exports.COLORS.info;
    }
}
/** Footer for a moderation result: "Aegis · Case 65a1…" so staff can paste the ID into /case. */
function caseFooter(caseId, label = "Case") {
    return footer(caseId ? `${label} ${caseId}` : null);
}
/** Footer for a confirm/cancel prompt that times out. */
function confirmFooter(seconds = 30) {
    return footer(`This confirmation expires in ${seconds} seconds`);
}
/** Footer for a DM telling a member about an action taken in a server. */
function noticeFooter(text = "If you think this was a mistake, contact the server's staff") {
    return footer(text);
}
/** Footer in the house style: "Aegis · <text>". Text is capped to Discord's 2048. */
function footer(text) {
    const t = (text ?? "").trim();
    return { text: (t ? `Aegis · ${t}` : "Aegis").slice(0, 2048) };
}
/** Human names for the permissions commands most often lack. */
const PERMISSION_NAMES = {
    ManageGuild: "Manage Server", ModerateMembers: "Timeout Members", KickMembers: "Kick Members", BanMembers: "Ban Members",
    ManageMessages: "Manage Messages", ManageChannels: "Manage Channels", ManageRoles: "Manage Roles", ManageThreads: "Manage Threads",
    SendMessages: "Send Messages", EmbedLinks: "Embed Links", ViewChannel: "View Channel", ReadMessageHistory: "Read Message History",
    CreatePrivateThreads: "Create Private Threads", SendMessagesInThreads: "Send Messages in Threads", AddReactions: "Add Reactions",
    ManageNicknames: "Manage Nicknames", Administrator: "Administrator",
};
function permissionName(flag) {
    return PERMISSION_NAMES[flag] ?? flag.replace(/([a-z])([A-Z])/g, "$1 $2");
}
/** "You need Manage Server. Ask an admin…" / "Aegis needs …" with where to fix it. */
function missingPermissionHint(who, flags, where = "this channel") {
    const names = flags.map(permissionName).map(n => `**${n}**`).join(", ");
    return who === "you"
        ? `❌ You need ${names} to use this. An admin can grant it in Server Settings → Roles.`
        : `❌ Aegis needs ${names} in ${where}. Fix it in the channel's settings → Permissions → Aegis (or Aegis's role in Server Settings → Roles).`;
}
