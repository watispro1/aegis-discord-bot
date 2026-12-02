"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.snapshotChannel = snapshotChannel;
exports.joinActionable = joinActionable;
exports.discordIncidentOps = discordIncidentOps;
exports.incidentService = incidentService;
exports.stopIncidentService = stopIncidentService;
exports.resetIncidentServiceForTests = resetIncidentServiceForTests;
/**
 * Incident Mode's Discord side: reads channel state, edits slowmode and the
 * @everyone overwrite, pauses invites, gates joins, and posts to the mod log.
 * Hidden channels (Discord obfuscated them because Aegis lacks View Channel)
 * are never read, listed, or edited. Also builds the process-wide service.
 */
const trustService_1 = require("./trustService");
const discord_js_1 = require("discord.js");
const lockPermissions_1 = require("../permissions/lockPermissions");
const channels_1 = require("../utils/channels");
const logger_1 = require("../utils/logger");
const logging_1 = require("./logging");
const moderationCases_1 = require("./moderationCases");
const configuration_1 = require("./configuration");
const links_1 = require("../config/links");
const incidentHooks_1 = require("./incidentHooks");
const incidentService_1 = require("./incidentService");
const incidentStore_1 = require("./incidentStore");
const SEND = discord_js_1.PermissionFlagsBits.SendMessages;
function kindOf(c) {
    if (c.type === discord_js_1.ChannelType.GuildText)
        return "text";
    if (c.type === discord_js_1.ChannelType.GuildAnnouncement)
        return "announcement";
    return "other";
}
/** Reads one channel the way Incident Mode needs it. Exported for tests with fake channels. */
function snapshotChannel(guild, c) {
    if (c.isThread() || c.type === discord_js_1.ChannelType.GuildCategory || !("permissionOverwrites" in c))
        return null;
    const hidden = (0, channels_1.isObfuscatedChannel)(c);
    const me = guild.members.me;
    const everyone = guild.roles.everyone;
    const perms = !hidden && me ? c.permissionsFor(me) : null;
    const everyonePerms = !hidden ? c.permissionsFor(everyone) : null;
    const ow = !hidden ? c.permissionOverwrites.cache.get(everyone.id) : undefined;
    const send = ow?.deny.has(SEND) ? "deny" : ow?.allow.has(SEND) ? "allow" : "neutral";
    return {
        id: c.id,
        name: hidden ? "hidden" : c.name,
        kind: kindOf(c),
        hidden,
        isPublic: Boolean(everyonePerms?.has(discord_js_1.PermissionFlagsBits.ViewChannel)),
        canEditChannel: Boolean(perms?.has(discord_js_1.PermissionFlagsBits.ManageChannels)),
        // Locking edits only the @everyone overwrite: Manage Roles, not Manage Channels.
        canEditOverwrites: (0, lockPermissions_1.lockMissing)(perms, me?.permissions).length === 0,
        rateLimitPerUser: "rateLimitPerUser" in c && typeof c.rateLimitPerUser === "number" ? c.rateLimitPerUser : 0,
        everyoneSend: send,
        hasEveryoneOverwrite: Boolean(ow),
        everyoneOverwriteOnlySendDeny: Boolean(ow && ow.allow.bitfield === 0n && ow.deny.bitfield === SEND),
    };
}
/** Whether Aegis may act on a newly joined member (not the owner, and below Aegis's highest role). */
function joinActionable(member, action) {
    if (member.id === member.guild.ownerId)
        return false;
    return action === "kick" ? member.kickable : member.moderatable;
}
function discordIncidentOps(client) {
    const guild = (id) => client.guilds.cache.get(id) ?? null;
    const channel = (guildId, channelId) => {
        const c = guild(guildId)?.channels.cache.get(channelId);
        if (!c || (0, channels_1.isObfuscatedChannel)(c) || !("permissionOverwrites" in c))
            throw new Error("channel unavailable");
        return c;
    };
    return {
        async snapshotChannels(guildId) {
            const g = guild(guildId);
            if (!g)
                return [];
            return [...g.channels.cache.values()].map(c => snapshotChannel(g, c)).filter((c) => c !== null);
        },
        async setSlowmode(guildId, channelId, seconds, reason) {
            const c = channel(guildId, channelId);
            if (!("setRateLimitPerUser" in c))
                throw new Error("no slowmode");
            await c.setRateLimitPerUser(seconds, reason);
        },
        async setEveryoneSend(guildId, channelId, change, reason) {
            const g = guild(guildId);
            if (!g)
                throw new Error("guild unavailable");
            const c = channel(guildId, channelId);
            if (change.kind === "delete")
                await c.permissionOverwrites.delete(g.roles.everyone, reason);
            else
                await c.permissionOverwrites.edit(g.roles.everyone, { SendMessages: change.value }, { reason });
        },
        invitesState(guildId) {
            const g = guild(guildId);
            if (!g)
                return null;
            return {
                disabled: g.features.includes(discord_js_1.GuildFeature.InvitesDisabled),
                canChange: Boolean(g.members.me?.permissions.has(discord_js_1.PermissionFlagsBits.ManageGuild)),
            };
        },
        async setInvitesDisabled(guildId, disabled) {
            const g = guild(guildId);
            if (!g)
                throw new Error("guild unavailable");
            await g.disableInvites(disabled);
        },
        async postModLog(guildId, message) {
            await (0, logging_1.sendGuildLog)(client, guildId, { title: message.title, description: message.description, color: message.color, fields: message.fields }, "modActions");
        },
        async gateMember(guildId, userId, action, minutes, reason) {
            const g = guild(guildId);
            const member = g ? await g.members.fetch(userId) : null;
            if (!member)
                throw new Error("member unavailable");
            if (!joinActionable(member, action))
                throw new Error("member above Aegis");
            if (action === "kick")
                await member.kick(reason);
            else
                await member.timeout(minutes * 60_000, reason);
        },
        async recordCase(guildId, userId, action, reason, details) {
            return (0, moderationCases_1.addModerationCase)({ guildId, userId, moderatorId: client.user?.id ?? "Aegis", action, reason, details });
        },
        botUserId: () => client.user?.id ?? "0",
    };
}
let service = null;
/** The process-wide Incident Mode service; created on first use with the live client. */
function incidentService(client) {
    if (service)
        return service;
    service = (0, incidentService_1.createIncidentService)({
        store: (0, incidentStore_1.mongoIncidentStore)(),
        ops: discordIncidentOps(client),
        getConfig: async (guildId) => (await (0, configuration_1.getGuildConfig)(guildId)).incident,
        reportUrl: (guildId, id) => `${(0, links_1.dashboardUrl)(guildId)}/incident/${id}`,
        log: logger_1.logger,
        trustCheck: async (guildId, userId) => {
            const config = await (0, trustService_1.getTrustConfig)(guildId);
            if (!config.enabled || !config.incidentGate)
                return null;
            const member = await client.guilds.cache.get(guildId)?.members.fetch(userId).catch(() => null);
            if (!member)
                return null;
            const trust = await (0, trustService_1.getMemberTrust)((0, trustService_1.subjectFromMember)(member), { fresh: true, preset: config.preset });
            return { score: trust.score, threshold: config.lowThreshold };
        },
    });
    const svc = service;
    (0, incidentHooks_1.setIncidentSink)((guildId, ev, inc, caseId) => svc.record(guildId, ev, inc, caseId));
    return service;
}
/** Stop any active Incident Mode expiry timers on shutdown. */
function stopIncidentService() {
    service?.stop();
}
/** For tests: forget the singleton. */
function resetIncidentServiceForTests() {
    service = null;
    (0, incidentHooks_1.setIncidentSink)(null);
}
