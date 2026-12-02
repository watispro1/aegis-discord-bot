"use strict";
/**
 * Ghost Watch Service
 *
 * Monitors server activity for members placed on a moderator's watchlist.
 * Fires private DM alerts to the watching moderator whenever a watched member
 * takes a monitored action. The watched member is never notified.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.startWatchlistSync = exports.syncActiveWatches = exports.cachedWatches = exports.removeWatchFromCache = exports.updateWatchCache = exports.WATCH_EVENT_PRESETS = void 0;
exports.resolveWatchEvents = resolveWatchEvents;
exports.messageAlertKind = messageAlertKind;
exports.watchesVoice = watchesVoice;
exports.watcherMayReceive = watcherMayReceive;
exports.sourceIsPrivate = sourceIsPrivate;
exports.redactAlertEmbed = redactAlertEmbed;
exports.watchlistOnJoin = watchlistOnJoin;
exports.watchlistOnLeave = watchlistOnLeave;
exports.watchlistOnMessage = watchlistOnMessage;
exports.watchlistOnMessageEdit = watchlistOnMessageEdit;
exports.watchlistOnMessageDelete = watchlistOnMessageDelete;
exports.watchlistOnRoleChange = watchlistOnRoleChange;
exports.watchlistOnVoiceJoin = watchlistOnVoiceJoin;
const discord_js_1 = require("discord.js");
const channels_1 = require("../utils/channels");
const safeText_1 = require("../utils/safeText");
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const watchlistCache_1 = require("./watchlistCache");
/** `/watchlist add events:` choices mapped to the events they alert on. */
exports.WATCH_EVENT_PRESETS = {
    all: ["message", "edit", "delete", "join", "leave", "roleChange", "voice", "firstMessage"],
    messages: ["message", "edit", "delete"],
    presence: ["join", "leave", "voice"],
    roles: ["roleChange"],
    voice: ["voice"],
    first_message: ["firstMessage"],
    daily: ["firstMessage", "voice"],
};
function resolveWatchEvents(preset) {
    return [...(exports.WATCH_EVENT_PRESETS[preset ?? "all"] ?? exports.WATCH_EVENT_PRESETS.all)];
}
/**
 * Which alert (if any) a new message should raise for a watch. A first message
 * of the day is labelled as such whenever the watch cares about messages.
 */
function messageAlertKind(events, isFirstOfDay) {
    if (isFirstOfDay && (events.includes("firstMessage") || events.includes("message")))
        return "firstMessage";
    if (events.includes("message"))
        return "message";
    return null;
}
/** Older entries stored "presence"/"all" literally; treat them as voice watchers too. */
function watchesVoice(events) {
    return events.includes("voice") || events.includes("presence") || events.includes("all");
}
var watchlistCache_2 = require("./watchlistCache");
Object.defineProperty(exports, "updateWatchCache", { enumerable: true, get: function () { return watchlistCache_2.updateWatchCache; } });
Object.defineProperty(exports, "removeWatchFromCache", { enumerable: true, get: function () { return watchlistCache_2.removeWatchFromCache; } });
Object.defineProperty(exports, "cachedWatches", { enumerable: true, get: function () { return watchlistCache_2.cachedWatches; } });
Object.defineProperty(exports, "syncActiveWatches", { enumerable: true, get: function () { return watchlistCache_2.syncActiveWatches; } });
Object.defineProperty(exports, "startWatchlistSync", { enumerable: true, get: function () { return watchlistCache_2.startWatchlistSync; } });
/**
 * Whether a watcher may still receive an alert: they are still in the server,
 * still hold Moderate Members (the permission /watchlist needs), and, for an
 * event that happened in a channel, can currently view that channel.
 * Anything that cannot be confirmed counts as "no".
 */
async function watcherMayReceive(source, moderatorId) {
    try {
        const member = source.guild.members.cache.get(moderatorId)
            ?? await source.guild.members.fetch(moderatorId).catch(() => null);
        if (!member)
            return false;
        if (!member.permissions.has(discord_js_1.PermissionFlagsBits.ModerateMembers))
            return false;
        if (!source.channelId)
            return true;
        const channel = source.guild.channels.cache.get(source.channelId)
            ?? await source.guild.channels.fetch(source.channelId).catch(() => null);
        if (!channel || (0, channels_1.isObfuscatedChannel)(channel))
            return false;
        const perms = channel.permissionsFor(member);
        return Boolean(perms?.has(discord_js_1.PermissionFlagsBits.ViewChannel));
    }
    catch {
        return false;
    }
}
/**
 * Whether the staff alert channel post should leave out what was said and
 * where: when the source channel is private (its @everyone cannot view it),
 * people in the alert channel may not be allowed to read it.
 */
function sourceIsPrivate(source) {
    if (!source.channelId)
        return false;
    const channel = source.guild.channels.cache.get(source.channelId);
    if (!channel || (0, channels_1.isObfuscatedChannel)(channel))
        return true;
    const perms = channel.permissionsFor(source.guild.roles.everyone);
    return !perms?.has(discord_js_1.PermissionFlagsBits.ViewChannel);
}
/** A copy of an alert embed without message content or jump links, for alert channels. */
function redactAlertEmbed(embed) {
    const copy = discord_js_1.EmbedBuilder.from(embed.toJSON());
    const fields = (copy.data.fields ?? []).filter(f => !/Content|Jump/i.test(f.name));
    copy.setFields(fields);
    copy.addFields({ name: "🔒 Redacted", value: "This happened in a private channel, so the content is only in the watcher's DM.", inline: false });
    return copy;
}
// Internal helpers
/**
 * DM the watching moderator and, if the watch has one, post to its staff alert
 * channel. Nothing is sent unless the watcher still qualifies (see
 * watcherMayReceive). `postedChannels` de-duplicates channel posts when several
 * moderators watching the same member share a channel.
 * Returns whether anything was delivered.
 */
async function sendWatchAlert(client, source, watch, embed, postedChannels) {
    if (!(await watcherMayReceive(source, watch.moderatorId))) {
        logger_1.logger.debug(`Ghost Watch: skipped alert for ${watch.moderatorId} in ${source.guild.id} (no longer a moderator or cannot view the source channel)`);
        return false;
    }
    try {
        const mod = client.users.cache.get(watch.moderatorId) ?? await client.users.fetch(watch.moderatorId);
        await mod.send({ embeds: [embed], allowedMentions: { parse: [] } });
    }
    catch {
        // DMs closed or the user is gone
    }
    const channelId = watch.alertChannelId;
    if (!channelId || postedChannels?.has(channelId))
        return true;
    postedChannels?.add(channelId);
    try {
        const channel = client.channels.cache.get(channelId) ?? await client.channels.fetch(channelId);
        if ((0, channels_1.isSendableChannel)(channel) && "guildId" in channel && channel.guildId === source.guild.id) {
            const posted = sourceIsPrivate(source) ? redactAlertEmbed(embed) : embed;
            await channel.send({ embeds: [posted], allowedMentions: { parse: [] } });
        }
    }
    catch {
        // Channel deleted or no access
    }
    return true;
}
async function incrementAlertCount(guildId, targetId, moderatorId) {
    await mongo_1.WatchlistEntryModel.updateOne({ guildId, targetId, moderatorId }, { $inc: { alertCount: 1 } }).catch(() => null);
}
// Event handlers
/** Called from GuildMemberAdd */
async function watchlistOnJoin(client, member) {
    const watches = await (0, watchlistCache_1.getWatches)(member.guild.id, member.id);
    const posted = new Set();
    for (const w of watches) {
        if (!w.events.includes("join"))
            continue;
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0x5865F2)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Member Joined", iconURL: member.user.displayAvatarURL() })
            .setDescription(`**${member.user.tag}** joined **${member.guild.name}**.`)
            .addFields({ name: "👤 User", value: `${member.user.tag} (<@${member.id}>)`, inline: true }, { name: "🏠 Server", value: member.guild.name, inline: true }, { name: "📅 Joined", value: `<t:${Math.floor(Date.now() / 1000)}:R>`, inline: true })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: member.guild }, w, embed, posted))
            await incrementAlertCount(member.guild.id, member.id, w.moderatorId);
    }
}
/** Called from GuildMemberRemove */
async function watchlistOnLeave(client, member) {
    const user = member.user;
    if (!user)
        return;
    const watches = await (0, watchlistCache_1.getWatches)(member.guild.id, member.id);
    const posted = new Set();
    for (const w of watches) {
        if (!w.events.includes("leave"))
            continue;
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0xFEE75C)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Member Left", iconURL: user.displayAvatarURL() })
            .setDescription(`**${user.tag}** left **${member.guild.name}**.`)
            .addFields({ name: "👤 User", value: `${user.tag} (<@${member.id}>)`, inline: true }, { name: "🏠 Server", value: member.guild.name, inline: true })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: member.guild }, w, embed, posted))
            await incrementAlertCount(member.guild.id, member.id, w.moderatorId);
    }
}
/** Called from MessageCreate */
async function watchlistOnMessage(client, message, isFirstOfDay = false) {
    if (!message.guildId || !message.guild || message.author.bot)
        return;
    const watches = await (0, watchlistCache_1.getWatches)(message.guildId, message.author.id);
    const posted = new Set();
    for (const w of watches) {
        const kind = messageAlertKind(w.events, isFirstOfDay);
        if (!kind)
            continue;
        const alertTitle = kind === "firstMessage" ? "🕵️ Ghost Watch Alert — First Message of the Day ☀️" : "🕵️ Ghost Watch Alert — Message Sent";
        const preview = message.content.slice(0, 200) || "[No text content]";
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(kind === "firstMessage" ? 0xF1C40F : 0x5865F2)
            .setAuthor({ name: alertTitle, iconURL: message.author.displayAvatarURL() })
            .setDescription(`**${message.author.tag}** sent a message in <#${message.channelId}>.`)
            .addFields({ name: "👤 User", value: `${message.author.tag} (<@${message.author.id}>)`, inline: true }, { name: "📺 Channel", value: `<#${message.channelId}>`, inline: true }, { name: "🔗 Jump", value: `[Open Message](${message.url})`, inline: true }, { name: "💬 Content", value: (0, safeText_1.codeBlock)(preview), inline: false })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: message.guild, channelId: message.channelId }, w, embed, posted))
            await incrementAlertCount(message.guildId, message.author.id, w.moderatorId);
    }
}
/** Called from MessageUpdate */
async function watchlistOnMessageEdit(client, message) {
    if (!message.guildId || !message.guild || !message.author || message.author.bot)
        return;
    const watches = await (0, watchlistCache_1.getWatches)(message.guildId, message.author.id);
    const posted = new Set();
    for (const w of watches) {
        if (!w.events.includes("edit"))
            continue;
        const preview = message.content?.slice(0, 200) ?? "[Unknown content]";
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0xFFA500)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Message Edited", iconURL: message.author.displayAvatarURL() })
            .setDescription(`**${message.author.tag}** edited a message in <#${message.channelId}>.`)
            .addFields({ name: "👤 User", value: `${message.author.tag} (<@${message.author.id}>)`, inline: true }, { name: "📺 Channel", value: `<#${message.channelId}>`, inline: true }, { name: "🔗 Jump", value: `[Open Message](${message.url})`, inline: true }, { name: "💬 New Content", value: (0, safeText_1.codeBlock)(preview), inline: false })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: message.guild, channelId: message.channelId }, w, embed, posted))
            await incrementAlertCount(message.guildId, message.author.id, w.moderatorId);
    }
}
/** Called from MessageDelete */
async function watchlistOnMessageDelete(client, message) {
    if (!message.guildId || !message.guild || !message.author || message.author.bot)
        return;
    const watches = await (0, watchlistCache_1.getWatches)(message.guildId, message.author.id);
    const posted = new Set();
    for (const w of watches) {
        if (!w.events.includes("delete"))
            continue;
        const preview = message.content?.slice(0, 200) ?? "[Unknown content]";
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0xED4245)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Message Deleted", iconURL: message.author.displayAvatarURL() })
            .setDescription(`**${message.author.tag}** deleted a message in <#${message.channelId}>.`)
            .addFields({ name: "👤 User", value: `${message.author.tag} (<@${message.author.id}>)`, inline: true }, { name: "📺 Channel", value: `<#${message.channelId}>`, inline: true }, { name: "💬 Deleted Content", value: (0, safeText_1.codeBlock)(preview), inline: false })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: message.guild, channelId: message.channelId }, w, embed, posted))
            await incrementAlertCount(message.guildId, message.author.id, w.moderatorId);
    }
}
/** Called from GuildMemberUpdate (role changes, nickname changes, etc.) */
async function watchlistOnRoleChange(client, oldMember, newMember) {
    const watches = await (0, watchlistCache_1.getWatches)(newMember.guild.id, newMember.id);
    if (watches.length === 0)
        return;
    const oldRoles = "roles" in oldMember && oldMember.roles ? oldMember.roles.cache : new Map();
    const newRoles = newMember.roles.cache;
    const added = [...newRoles.values()].filter(r => !oldRoles.has(r.id));
    const removed = [...oldRoles.values()].filter(r => !newRoles.has(r.id));
    if (added.length === 0 && removed.length === 0)
        return; // No role change
    const posted = new Set();
    for (const w of watches) {
        if (!w.events.includes("roleChange"))
            continue;
        const changeLines = [
            added.length > 0 ? `✅ **Added:**   ${added.map(r => `<@&${r.id}>`).join(", ")}` : null,
            removed.length > 0 ? `❌ **Removed:** ${removed.map(r => `<@&${r.id}>`).join(", ")}` : null,
        ].filter(Boolean).join("\n");
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0x9B59B6)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Role Changed", iconURL: newMember.user.displayAvatarURL() })
            .setDescription(`**${newMember.user.tag}**'s roles changed in **${newMember.guild.name}**.`)
            .addFields({ name: "👤 User", value: `${newMember.user.tag} (<@${newMember.id}>)`, inline: true }, { name: "🔧 Changes", value: changeLines, inline: false })
            .setFooter({ text: `Ghost Watch • You are watching this member` })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: newMember.guild }, w, embed, posted))
            await incrementAlertCount(newMember.guild.id, newMember.id, w.moderatorId);
    }
}
/** Called from VoiceStateUpdate */
async function watchlistOnVoiceJoin(client, voiceState) {
    if (!voiceState.guild?.id || !voiceState.member || voiceState.member.user.bot)
        return;
    const channel = voiceState.channel;
    if (!channel)
        return;
    const watches = await (0, watchlistCache_1.getWatches)(voiceState.guild.id, voiceState.member.id);
    const posted = new Set();
    for (const w of watches) {
        if (!watchesVoice(w.events))
            continue;
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(0x2ECC71)
            .setAuthor({ name: "🕵️ Ghost Watch Alert — Joined Voice 🎙️", iconURL: voiceState.member.user.displayAvatarURL() })
            .setDescription(`**${voiceState.member.user.tag}** joined voice channel <#${channel.id}> (${(0, channels_1.channelDisplayName)(channel)}) in **${voiceState.guild.name}**.`)
            .addFields({ name: "👤 User", value: `${voiceState.member.user.tag} (<@${voiceState.member.id}>)`, inline: true }, { name: "🎙️ Channel", value: `<#${channel.id}>`, inline: true }, { name: "🏠 Server", value: voiceState.guild.name, inline: true })
            .setFooter({ text: "Ghost Watch • You are watching this member" })
            .setTimestamp();
        if (await sendWatchAlert(client, { guild: voiceState.guild, channelId: channel.id }, w, embed, posted))
            await incrementAlertCount(voiceState.guild.id, voiceState.member.id, w.moderatorId);
    }
}
