"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODMAIL_FORUM_PERMISSIONS = exports.MODMAIL_THREAD_PERMISSIONS = exports.POSTING_PERMISSIONS = void 0;
exports.missingPermissions = missingPermissions;
exports.configuredChannels = configuredChannels;
exports.accessLine = accessLine;
exports.fitField = fitField;
exports.checkConfiguredChannels = checkConfiguredChannels;
exports.checkModmailChannel = checkModmailChannel;
/**
 * Per-channel permission checks for /diagnostics: every channel a module is
 * configured to post in, and the ModMail staff channel's thread permissions.
 * From 2026-11-16 Discord hides channels a bot lacks View Channel on, so a
 * missing View Channel turns into a channel Aegis can't see at all.
 */
const discord_js_1 = require("discord.js");
const channels_1 = require("../utils/channels");
/** What Aegis needs in any channel it posts embeds to. */
exports.POSTING_PERMISSIONS = [
    [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
    [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
    [discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"],
];
/** What ModMail needs in a text staff channel: it opens one private thread per conversation. */
exports.MODMAIL_THREAD_PERMISSIONS = [
    [discord_js_1.PermissionFlagsBits.CreatePrivateThreads, "Create Private Threads"],
    [discord_js_1.PermissionFlagsBits.SendMessagesInThreads, "Send Messages in Threads"],
    [discord_js_1.PermissionFlagsBits.ManageThreads, "Manage Threads"],
];
/** In a forum staff channel each conversation is a post instead. */
exports.MODMAIL_FORUM_PERMISSIONS = [
    [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
    [discord_js_1.PermissionFlagsBits.SendMessagesInThreads, "Send Messages in Threads"],
    [discord_js_1.PermissionFlagsBits.ManageThreads, "Manage Threads"],
];
function missingPermissions(has, check) {
    return check.filter(([bit]) => !has(bit)).map(([, name]) => name);
}
const LOG_LABELS = {
    modActions: "mod action log", memberJoins: "join log", memberLeaves: "leave log", messageEdits: "edit log",
    messageDeletes: "delete log", roleChanges: "role log", channelEvents: "channel log", voiceEvents: "voice log",
};
/**
 * The channels modules are set to post in, each listed once with every use.
 * Only modules that are switched on count, so an old ID left in a disabled
 * module is not reported.
 */
function configuredChannels(input) {
    const out = new Map();
    const add = (id, label) => {
        if (!id || !/^\d{17,20}$/.test(id))
            return;
        const labels = out.get(id) ?? [];
        if (!labels.includes(label))
            labels.push(label);
        out.set(id, labels);
    };
    const g = input.guild;
    if (g.loggingEnabled) {
        add(g.loggingChannelId, "log channel");
        for (const [key, id] of Object.entries(g.logChannels ?? {}))
            add(id, LOG_LABELS[key] ?? "log channel");
    }
    if (g.welcomeEnabled)
        add(g.welcomeChannelId, "welcome");
    if (g.goodbyeEnabled)
        add(g.goodbyeChannelId, "goodbye");
    add(g.suggestionsChannelId, "suggestions");
    if (g.digest?.enabled)
        add(g.digest.channelId, "staff digest");
    if (input.starboard?.enabled)
        add(input.starboard.channelId, "starboard");
    add(input.ticketLogChannelId, "ticket transcripts");
    if (input.verification?.enabled)
        add(input.verification.channelId, "verification panel");
    return [...out].map(([id, labels]) => ({ id, labels }));
}
/** One line for a channel with a problem, or null when Aegis has what it needs there. */
function accessLine(channel, problem) {
    if (!problem)
        return null;
    const what = channel.labels.join(", ");
    switch (problem.kind) {
        case "hidden": return `⚠️ <#${channel.id}> (${what}): Aegis can't see it. Give Aegis **View Channel** there.`;
        case "deleted": return `⚠️ \`${channel.id}\` (${what}): deleted or not a channel any more. Pick a new one.`;
        case "missing": return `⚠️ <#${channel.id}> (${what}): missing ${problem.permissions.map(p => `**${p}**`).join(", ")}`;
    }
}
/** Joins lines into one embed field value, saying how many were left out when they don't fit. */
function fitField(lines, max = 1024) {
    const out = [];
    let used = 0;
    for (let i = 0; i < lines.length; i++) {
        const left = lines.length - i - 1;
        const reserve = left ? `\n…and ${left} more`.length : 0;
        const sep = out.length ? 1 : 0;
        if (used + sep + lines[i].length + reserve > max) {
            out.push(`…and ${lines.length - i} more`);
            break;
        }
        out.push(lines[i]);
        used += sep + lines[i].length;
    }
    return out.join("\n");
}
async function resolve(guild, id) {
    return guild.channels.cache.get(id) ?? await guild.channels.fetch(id).catch(() => null);
}
/** Checks each configured channel for View Channel, Send Messages and Embed Links. */
async function checkConfiguredChannels(guild, me, channels) {
    const lines = [];
    for (const c of channels) {
        const channel = await resolve(guild, c.id);
        let problem = null;
        if ((0, channels_1.isObfuscatedChannel)(channel))
            problem = { kind: "hidden" };
        else if (!channel || !("permissionsFor" in channel))
            problem = { kind: "deleted" };
        else {
            const perms = channel.permissionsFor(me);
            const missing = missingPermissions(bit => Boolean(perms?.has(bit)), exports.POSTING_PERMISSIONS);
            if (missing.length)
                problem = { kind: "missing", permissions: missing };
        }
        const line = accessLine(c, problem);
        if (line)
            lines.push(line);
    }
    return lines;
}
/** The ModMail staff channel check: null when ModMail is not set up. */
async function checkModmailChannel(guild, me, modmail) {
    if (!modmail?.enabled || !modmail.channelId)
        return null;
    const channel = await resolve(guild, modmail.channelId);
    if ((0, channels_1.isObfuscatedChannel)(channel))
        return `⚠️ Aegis can't see <#${modmail.channelId}>. Give Aegis **View Channel** there.`;
    if (!channel || !("permissionsFor" in channel))
        return "⚠️ The ModMail staff channel was deleted. Pick a new one with `/modmail setup`.";
    const forum = channel.type === discord_js_1.ChannelType.GuildForum;
    const perms = channel.permissionsFor(me);
    const has = (bit) => Boolean(perms?.has(bit));
    const missing = [
        ...missingPermissions(has, [exports.POSTING_PERMISSIONS[0]]),
        ...missingPermissions(has, forum ? exports.MODMAIL_FORUM_PERMISSIONS : exports.MODMAIL_THREAD_PERMISSIONS),
    ];
    return missing.length
        ? `⚠️ <#${channel.id}> is missing ${missing.map(p => `**${p}**`).join(", ")}. New conversations can't open a ${forum ? "post" : "thread"} until these are given.`
        : `✅ <#${channel.id}>: Aegis can open and answer ${forum ? "posts" : "private threads"}.`;
}
