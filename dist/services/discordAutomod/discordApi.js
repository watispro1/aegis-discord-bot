"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MANAGE_SERVER_HELP = void 0;
exports.toRuleError = toRuleError;
exports.discordRulesApi = discordRulesApi;
exports.pickStaffRoles = pickStaffRoles;
exports.guildFacts = guildFacts;
exports.botCanManageGuild = botCanManageGuild;
/**
 * The Discord side of native AutoMod: the REST calls behind RulesApi, error
 * classification, and the server facts the planner needs (alert channel,
 * staff roles, the server's own invite codes).
 */
const discord_js_1 = require("discord.js");
const configuration_1 = require("../configuration");
const sync_1 = require("./sync");
exports.MANAGE_SERVER_HELP = "Aegis needs the **Manage Server** permission to create Discord AutoMod rules (Discord's Auto Moderation API requires it). " +
    "Aegis's invite asks for it, so it is missing only if Aegis was added before the invite included it or someone took it away. " +
    "Give Aegis's role Manage Server in Server Settings → Roles (or open the invite again and approve it), then run this again.";
/** Turn a REST failure into a RuleApiError with a sentence a moderator can act on. */
function toRuleError(err) {
    if (err instanceof sync_1.RuleApiError)
        return err;
    if (err instanceof discord_js_1.RateLimitError) {
        return new sync_1.RuleApiError("rate_limited", "Discord is rate limiting AutoMod changes for this server. Try again in a minute.", Math.ceil(err.retryAfter / 1000));
    }
    if (err instanceof discord_js_1.DiscordAPIError) {
        if (err.status === 403 || err.code === 50013 || err.code === 50001)
            return new sync_1.RuleApiError("missing_permission", exports.MANAGE_SERVER_HELP);
        if (err.status === 429)
            return new sync_1.RuleApiError("rate_limited", "Discord is rate limiting AutoMod changes for this server. Try again in a minute.");
        if (err.status === 400)
            return new sync_1.RuleApiError("invalid", `Discord refused the rule (${String(err.message).slice(0, 200)})`);
    }
    return new sync_1.RuleApiError("unknown", err instanceof Error ? err.message.slice(0, 200) : "unknown error");
}
async function call(fn) {
    try {
        return await fn();
    }
    catch (err) {
        throw toRuleError(err);
    }
}
/** RulesApi over the bot's REST client. Every write carries an audit-log reason. */
function discordRulesApi(client, guildId) {
    const all = discord_js_1.Routes.guildAutoModerationRules(guildId);
    const one = (id) => discord_js_1.Routes.guildAutoModerationRule(guildId, id);
    const why = (reason) => reason.slice(0, 512);
    return {
        list: () => call(() => client.rest.get(all)),
        create: (body, reason) => call(() => client.rest.post(all, { body, reason: why(reason) })),
        edit: (id, body, reason) => call(() => client.rest.patch(one(id), { body, reason: why(reason) })),
        remove: (id, reason) => call(() => client.rest.delete(one(id), { reason: why(reason) })),
    };
}
const MOD_BITS = discord_js_1.PermissionFlagsBits.ManageMessages | discord_js_1.PermissionFlagsBits.ModerateMembers | discord_js_1.PermissionFlagsBits.KickMembers | discord_js_1.PermissionFlagsBits.BanMembers;
const ALREADY_EXEMPT = discord_js_1.PermissionFlagsBits.Administrator | discord_js_1.PermissionFlagsBits.ManageGuild;
/**
 * Staff roles to exempt from the native rules: the ModMail staff role, then
 * roles with moderation permissions. Discord already exempts Administrator and
 * Manage Server, so those roles don't use up the 20 exempt-role places. Pure.
 */
function pickStaffRoles(roles, guildId, configured) {
    const out = configured.filter((id) => typeof id === "string" && id !== guildId);
    for (const r of roles) {
        if (r.id === guildId || r.managed)
            continue;
        if ((r.permissions & ALREADY_EXEMPT) !== 0n)
            continue;
        if ((r.permissions & MOD_BITS) !== 0n)
            out.push(r.id);
    }
    return [...new Set(out)];
}
/** The server's own invite codes: its vanity URL first, then up to 20 invites that never expire. */
async function ownInviteCodes(guild) {
    const codes = guild.vanityURLCode ? [guild.vanityURLCode] : [];
    const invites = await guild.invites.fetch().catch(() => null);
    if (invites)
        for (const inv of invites.values())
            if (!inv.maxAge && codes.length < 21)
                codes.push(inv.code);
    return codes;
}
async function guildFacts(guild) {
    const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
    const config = await (0, configuration_1.getGuildConfig)(guild.id);
    const wanted = config.logChannels?.modActions || (config.loggingEnabled ? config.loggingChannelId : null);
    const channel = wanted ? guild.channels.cache.get(wanted) : null;
    const usable = channel && (channel.type === discord_js_1.ChannelType.GuildText || channel.type === discord_js_1.ChannelType.GuildAnnouncement);
    const roles = [...guild.roles.cache.values()].map(r => ({ id: r.id, managed: r.managed, permissions: r.permissions.bitfield }));
    return {
        botCanTimeout: Boolean(me?.permissions.has(discord_js_1.PermissionFlagsBits.ModerateMembers)),
        alertChannelId: usable ? channel.id : null,
        staffRoleIds: pickStaffRoles(roles, guild.id, [config.modmail?.staffRoleId]),
        ownInviteCodes: await ownInviteCodes(guild),
    };
}
/** Whether Aegis holds Manage Server here; false when its member can't be read. */
function botCanManageGuild(guild) {
    return Boolean(guild.members.me?.permissions.has(discord_js_1.PermissionFlagsBits.ManageGuild));
}
