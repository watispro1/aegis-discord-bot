"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerServerLogs = registerServerLogs;
/**
 * Server activity logs: message edits, bulk deletes, role and nickname
 * changes, voice moves and channel changes. Each handler gathers what the
 * event carries and hands it to the pure builders in services/logFormat.ts.
 * Entries in channels Aegis cannot see are skipped.
 */
const discord_js_1 = require("discord.js");
const logging_1 = require("../../services/logging");
const logFormat_1 = require("../../services/logFormat");
const eventFilters_1 = require("../eventFilters");
const channels_1 = require("../../utils/channels");
const logger_1 = require("../../utils/logger");
const deletedMessages_1 = require("../../services/deletedMessages");
function snapshot(channel) {
    const c = channel;
    return {
        id: c.id,
        name: c.name,
        type: discord_js_1.ChannelType[c.type] ?? String(c.type),
        topic: c.topic ?? null,
        nsfw: c.nsfw,
        rateLimitPerUser: c.rateLimitPerUser,
        parentId: c.parentId ?? null,
    };
}
const warn = (what) => (err) => logger_1.logger.warn(`Server log (${what}) failed:`, err);
function registerServerLogs(client) {
    client.on(discord_js_1.Events.MessageUpdate, async (oldMessage, newMessage) => {
        if (!newMessage.guildId || !(0, eventFilters_1.isContentEdit)(oldMessage, newMessage))
            return;
        const msg = newMessage.partial ? await newMessage.fetch().catch(() => null) : newMessage;
        if (!msg || msg.author?.bot || !msg.author)
            return;
        if (newMessage.partial && !(0, eventFilters_1.isContentEdit)(oldMessage, msg))
            return;
        if (msg.channel && (0, channels_1.isObfuscatedChannel)(msg.channel))
            return;
        const editKey = `${msg.id}:${msg.editedTimestamp ?? ""}:${msg.content ?? ""}`;
        if ((0, deletedMessages_1.isDuplicateEvent)("log_edit", editKey))
            return;
        await (0, logging_1.sendGuildLog)(client, msg.guildId, (0, logFormat_1.editLogEmbed)({
            authorTag: msg.author.tag,
            authorId: msg.author.id,
            channelId: msg.channelId,
            url: msg.url,
            before: oldMessage.partial ? null : (oldMessage.content ?? ""),
            after: msg.content ?? "",
        }), "messageEdits").catch(warn("edit"));
    });
    client.on(discord_js_1.Events.MessageBulkDelete, async (messages, channel) => {
        if (!("guildId" in channel) || !channel.guildId || (0, channels_1.isObfuscatedChannel)(channel))
            return;
        const lines = [];
        const authors = new Set();
        for (const m of messages.values()) {
            if (m.partial)
                continue;
            if (m.author)
                authors.add(m.author.id);
            lines.push({
                createdAt: m.createdTimestamp,
                authorTag: m.author?.tag ?? null,
                authorId: m.author?.id ?? null,
                content: m.content ?? "",
                attachments: m.attachments?.size ?? 0,
            });
        }
        const files = lines.length
            ? [new discord_js_1.AttachmentBuilder(Buffer.from((0, logFormat_1.bulkDeleteTranscript)(channel.name, lines), "utf8"), { name: `bulk-delete-${channel.id}.txt` })]
            : undefined;
        await (0, logging_1.sendGuildLog)(client, channel.guildId, (0, logFormat_1.bulkDeleteEmbed)({
            channelId: channel.id,
            total: messages.size,
            cached: lines.length,
            authors: authors.size,
        }), "messageDeletes", undefined, files).catch(warn("bulk delete"));
    });
    client.on(discord_js_1.Events.GuildMemberUpdate, async (oldMember, newMember) => {
        const before = oldMember.partial ? null : { roleIds: [...oldMember.roles.cache.keys()], nickname: oldMember.nickname };
        const change = (0, logFormat_1.memberChanges)(before, { roleIds: [...newMember.roles.cache.keys()], nickname: newMember.nickname });
        if (!change)
            return;
        const guildId = newMember.guild.id;
        const roles = (0, logFormat_1.roleChangeEmbed)(newMember.user.tag, newMember.id, {
            ...change,
            added: change.added.filter(id => id !== guildId),
            removed: change.removed.filter(id => id !== guildId),
        });
        if (roles)
            await (0, logging_1.sendGuildLog)(client, guildId, roles, "roleChanges").catch(warn("roles"));
        const nick = (0, logFormat_1.nicknameChangeEmbed)(newMember.user.tag, newMember.id, change);
        if (nick)
            await (0, logging_1.sendGuildLog)(client, guildId, nick, "roleChanges").catch(warn("nickname"));
    });
    client.on(discord_js_1.Events.VoiceStateUpdate, async (oldState, newState) => {
        const member = newState.member ?? oldState.member;
        if (!member || member.user.bot)
            return;
        const hidden = (id) => (0, channels_1.isObfuscatedChannel)(id === oldState.channelId ? oldState.channel : newState.channel);
        const move = (0, logFormat_1.voiceMove)(oldState.channelId, newState.channelId, hidden);
        if (!move)
            return;
        await (0, logging_1.sendGuildLog)(client, newState.guild.id, (0, logFormat_1.voiceEmbed)(member.user.tag, member.id, move), "voiceEvents").catch(warn("voice"));
    });
    client.on(discord_js_1.Events.ChannelCreate, async (channel) => {
        if ((0, channels_1.isObfuscatedChannel)(channel))
            return;
        await (0, logging_1.sendGuildLog)(client, channel.guild.id, (0, logFormat_1.channelEmbed)("create", snapshot(channel)), "channelEvents").catch(warn("channel create"));
    });
    client.on(discord_js_1.Events.ChannelDelete, async (channel) => {
        if (channel.isDMBased() || (0, channels_1.isObfuscatedChannel)(channel))
            return;
        await (0, logging_1.sendGuildLog)(client, channel.guild.id, (0, logFormat_1.channelEmbed)("delete", snapshot(channel)), "channelEvents").catch(warn("channel delete"));
    });
    client.on(discord_js_1.Events.ChannelUpdate, async (oldChannel, newChannel) => {
        if (oldChannel.isDMBased() || newChannel.isDMBased() || (0, channels_1.isObfuscatedChannel)(newChannel))
            return;
        const changes = (0, logFormat_1.channelChanges)(snapshot(oldChannel), snapshot(newChannel));
        if (!changes.length)
            return;
        await (0, logging_1.sendGuildLog)(client, newChannel.guild.id, (0, logFormat_1.channelEmbed)("update", snapshot(newChannel), changes), "channelEvents").catch(warn("channel update"));
    });
}
