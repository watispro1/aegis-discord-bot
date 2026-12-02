"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.avatarFormats = avatarFormats;
exports.avatarLinkLine = avatarLinkLine;
exports.colorHex = colorHex;
exports.channelTypeLabel = channelTypeLabel;
exports.slowmodeLabel = slowmodeLabel;
exports.notablePermissions = notablePermissions;
exports.yesNo = yesNo;
exports.roleMemberCount = roleMemberCount;
/** Pure text helpers for /avatar, /roleinfo and /channelinfo (tested without Discord). */
const discord_js_1 = require("discord.js");
/** Image formats offered as download links; gif only when the avatar is animated. */
function avatarFormats(animated) {
    return animated ? ["gif", "png", "webp", "jpg"] : ["png", "webp", "jpg"];
}
/** "PNG · WEBP · JPG" style markdown links built from a URL factory. */
function avatarLinkLine(urlFor, animated) {
    return avatarFormats(animated).map(ext => `[${ext.toUpperCase()}](${urlFor(ext)})`).join(" · ");
}
/** Role colour as #RRGGBB, or "Default" for colour 0. */
function colorHex(color) {
    if (!Number.isInteger(color) || color <= 0)
        return "Default";
    return `#${color.toString(16).padStart(6, "0").toUpperCase()}`;
}
const CHANNEL_TYPE_LABELS = {
    [discord_js_1.ChannelType.GuildText]: "Text channel",
    [discord_js_1.ChannelType.GuildVoice]: "Voice channel",
    [discord_js_1.ChannelType.GuildCategory]: "Category",
    [discord_js_1.ChannelType.GuildAnnouncement]: "Announcement channel",
    [discord_js_1.ChannelType.AnnouncementThread]: "Announcement thread",
    [discord_js_1.ChannelType.PublicThread]: "Public thread",
    [discord_js_1.ChannelType.PrivateThread]: "Private thread",
    [discord_js_1.ChannelType.GuildStageVoice]: "Stage channel",
    [discord_js_1.ChannelType.GuildForum]: "Forum channel",
    [discord_js_1.ChannelType.GuildMedia]: "Media channel",
};
function channelTypeLabel(type) {
    return CHANNEL_TYPE_LABELS[type] ?? "Channel";
}
/** Slowmode as words: "Off", "30 seconds", "2 minutes", "1 hour 30 minutes". */
function slowmodeLabel(seconds) {
    const s = Math.max(0, Math.floor(seconds ?? 0));
    if (s === 0)
        return "Off";
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = s % 60;
    const part = (n, unit) => (n ? `${n} ${unit}${n === 1 ? "" : "s"}` : "");
    return [part(h, "hour"), part(m, "minute"), part(sec, "second")].filter(Boolean).join(" ");
}
/** The permissions worth calling out on a role, in a fixed order. */
const NOTABLE_PERMISSIONS = [
    [discord_js_1.PermissionFlagsBits.Administrator, "Administrator"],
    [discord_js_1.PermissionFlagsBits.ManageGuild, "Manage Server"],
    [discord_js_1.PermissionFlagsBits.ManageRoles, "Manage Roles"],
    [discord_js_1.PermissionFlagsBits.ManageChannels, "Manage Channels"],
    [discord_js_1.PermissionFlagsBits.BanMembers, "Ban Members"],
    [discord_js_1.PermissionFlagsBits.KickMembers, "Kick Members"],
    [discord_js_1.PermissionFlagsBits.ModerateMembers, "Timeout Members"],
    [discord_js_1.PermissionFlagsBits.ManageMessages, "Manage Messages"],
    [discord_js_1.PermissionFlagsBits.ManageWebhooks, "Manage Webhooks"],
    [discord_js_1.PermissionFlagsBits.MentionEveryone, "Mention Everyone"],
    [discord_js_1.PermissionFlagsBits.ViewAuditLog, "View Audit Log"],
];
function notablePermissions(bits) {
    const field = new discord_js_1.PermissionsBitField(bits);
    if (field.has(discord_js_1.PermissionFlagsBits.Administrator))
        return ["Administrator (every permission)"];
    return NOTABLE_PERMISSIONS.filter(([flag]) => field.has(flag)).map(([, name]) => name);
}
/** "Yes"/"No" for embed fields. */
function yesNo(value) {
    return value ? "Yes" : "No";
}
/** Member count text for a role, flagging that it only counts members Aegis has cached. */
function roleMemberCount(cached, everyoneRole, guildMemberCount) {
    if (everyoneRole)
        return guildMemberCount.toLocaleString("en-US");
    return `${cached.toLocaleString("en-US")} (members Aegis has loaded)`;
}
