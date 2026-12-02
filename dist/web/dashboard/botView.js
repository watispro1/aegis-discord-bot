"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GUILD_LOOKUP_TTL_MS = exports.DASHBOARD_PERMISSION_LABELS = void 0;
exports.botPermissionChecks = botPermissionChecks;
exports.discordBotView = discordBotView;
exports.markRolesForViewer = markRolesForViewer;
exports.rolePickable = rolePickable;
exports.cachedBotView = cachedBotView;
/**
 * What the dashboard needs from the live bot client, behind a small interface
 * so the routes can be exercised in tests with a fake.
 */
const discord_js_1 = require("discord.js");
const catalogPermissions_1 = require("../catalogPermissions");
const economyLogic_1 = require("../../services/economyLogic");
const embedStyle_1 = require("../../utils/embedStyle");
const logger_1 = require("../../utils/logger");
const permissions_1 = require("./permissions");
const channels_1 = require("../../utils/channels");
const hierarchy_1 = require("../../permissions/hierarchy");
const cdn_1 = require("./cdn");
const ttlCache_1 = require("../../utils/ttlCache");
exports.DASHBOARD_PERMISSION_LABELS = {
    BanMembers: "Ban Members",
    KickMembers: "Kick Members",
    ManageChannels: "Manage Channels",
    ManageRoles: "Manage Roles",
    ManageMessages: "Manage Messages",
    ModerateMembers: "Moderate Members",
};
/**
 * What /diagnostics checks: every permission the invite asks for, in Discord's
 * bit order, so a server invited with the default permissions shows nothing
 * missing.
 */
function botPermissionChecks() {
    return new discord_js_1.PermissionsBitField((0, catalogPermissions_1.botPermissionBitfield)()).toArray().map(flag => [flag, (0, embedStyle_1.permissionName)(flag)]);
}
function sortChannels(guild) {
    return [...guild.channels.cache.values()]
        .filter(c => !(0, channels_1.isObfuscatedChannel)(c) && (c.type === discord_js_1.ChannelType.GuildText || c.type === discord_js_1.ChannelType.GuildAnnouncement))
        .sort((a, b) => {
        const pa = "parent" in a && a.parent ? a.parent.position : -1;
        const pb = "parent" in b && b.parent ? b.parent.position : -1;
        if (pa !== pb)
            return pa - pb;
        const ra = "rawPosition" in a ? Number(a.rawPosition) : 0;
        const rb = "rawPosition" in b ? Number(b.rawPosition) : 0;
        return ra - rb;
    });
}
function discordBotView(client) {
    const get = (guildId) => client?.guilds?.cache?.get(guildId) ?? null;
    return {
        hasGuild: (guildId) => Boolean(get(guildId)),
        guild(guildId) {
            const g = get(guildId);
            return g ? { id: g.id, name: g.name ?? "Unknown server", memberCount: g.memberCount ?? 0, iconUrl: (0, cdn_1.guildIconUrl)(g.id, g.icon) } : null;
        },
        async memberCanManage(guildId, userId) {
            const g = get(guildId);
            if (!g)
                return false;
            if (g.ownerId === userId)
                return true;
            try {
                // The GuildMembers intent keeps cached members current; uncached members come from the API.
                const member = await g.members.fetch(userId);
                return (0, permissions_1.canManageGuild)(member.permissions.bitfield, g.ownerId === member.id);
            }
            catch (err) {
                logger_1.logger.debug(`Dashboard permission check failed for a member of guild ${guildId}: ${err?.message ?? err}`);
                return false;
            }
        },
        async memberHasPermission(guildId, userId, permission) {
            const g = get(guildId);
            if (!g)
                return false;
            if (g.ownerId === userId)
                return true;
            try {
                const member = await g.members.fetch(userId);
                return member.permissions.has(discord_js_1.PermissionFlagsBits.Administrator) || member.permissions.has(discord_js_1.PermissionFlagsBits[permission]);
            }
            catch (err) {
                logger_1.logger.debug(`Dashboard permission check (${permission}) failed in guild ${guildId}: ${err?.message ?? err}`);
                return false;
            }
        },
        textChannels(guildId) {
            const g = get(guildId);
            if (!g)
                return [];
            return sortChannels(g).map(c => ({
                id: c.id,
                name: c.name,
                parent: "parent" in c && c.parent ? c.parent.name : null,
            }));
        },
        hiddenChannelIds(guildId) {
            const g = get(guildId);
            if (!g)
                return new Set();
            return new Set([...g.channels.cache.values()].filter(c => (0, channels_1.isObfuscatedChannel)(c)).map(c => c.id));
        },
        async viewerChannelIds(guildId, userId) {
            const g = get(guildId);
            if (!g)
                return new Set();
            try {
                const member = await g.members.fetch(userId);
                const ids = [...g.channels.cache.values()]
                    .filter(c => !(0, channels_1.isObfuscatedChannel)(c) && c.permissionsFor(member)?.has(discord_js_1.PermissionFlagsBits.ViewChannel) === true)
                    .map(c => c.id);
                return new Set(ids);
            }
            catch (err) {
                logger_1.logger.debug(`Dashboard channel access check failed in guild ${guildId}: ${err?.message ?? err}`);
                return new Set();
            }
        },
        roles(guildId) {
            const g = get(guildId);
            if (!g)
                return [];
            const me = g.members.me;
            const top = me?.roles.highest.position ?? 0;
            const canManageRoles = me?.permissions.has(discord_js_1.PermissionFlagsBits.ManageRoles) ?? false;
            return [...g.roles.cache.values()]
                .filter(r => r.id !== g.id)
                .sort((a, b) => b.position - a.position)
                .map(r => ({
                id: r.id,
                name: r.name,
                position: r.position,
                assignable: canManageRoles && !r.managed && r.position < top,
                // Fails closed: a role whose permissions can't be read is treated as unsellable.
                dangerous: r.permissions ? (0, economyLogic_1.dangerousPermissionNames)(r.permissions.bitfield).length > 0 : true,
            }));
        },
        async viewerRoleLimit(guildId, userId) {
            const g = get(guildId);
            if (!g)
                return { ownerId: null, topPosition: null };
            try {
                return { ownerId: g.ownerId ?? null, topPosition: await (0, hierarchy_1.memberTopRolePosition)(g, userId) };
            }
            catch (err) {
                logger_1.logger.debug(`Dashboard role position lookup failed in guild ${guildId}: ${err?.message ?? err}`);
                return { ownerId: g.ownerId ?? null, topPosition: null };
            }
        },
        userName(userId) {
            return client?.users?.cache?.get(userId)?.username ?? null;
        },
        botMissingPermissions(guildId) {
            const me = get(guildId)?.members.me;
            if (!me)
                return [];
            if (me.permissions.has(discord_js_1.PermissionFlagsBits.Administrator))
                return [];
            return botPermissionChecks().filter(([flag]) => !me.permissions.has(flag)).map(([, label]) => label);
        },
        pingMs() {
            const p = client?.ws?.ping;
            return typeof p === "number" && !isNaN(p) && p >= 0 ? Math.round(p) : null;
        },
    };
}
/**
 * Marks each role the viewer may not pick (aboveViewer), using the same rule
 * as /rolepanel create and /verify setup (roleAboveActor): the server owner
 * may pick any role; everyone else, Administrators included, only roles
 * strictly below their own highest role. An unresolved viewer gets nothing.
 */
function markRolesForViewer(roles, viewerId, limit) {
    return roles.map(r => ({
        ...r,
        aboveViewer: (0, hierarchy_1.roleAboveActor)({
            ownerId: limit?.ownerId ?? "",
            actorId: viewerId,
            actorTopPosition: limit?.topPosition ?? null,
            roles: [r],
        }) !== null,
    }));
}
/** Whether the viewer can hand out this role through the dashboard: Aegis can assign it and it is below the viewer. */
function rolePickable(role) {
    return role.assignable && !role.aboveViewer;
}
/** How long the per-navigation guild lookups (summary, hidden channels, missing permissions) are reused. */
exports.GUILD_LOOKUP_TTL_MS = 30_000;
/**
 * Wraps a BotView with short-lived TTL caches for channel lists, role lists,
 * viewer role limits, member management/permission checks, and the guild
 * summary / hidden-channel / missing-permission lookups every dashboard
 * navigation repeats. Prevents repeated expensive guild lookups and API
 * fetches across fast tab switches.
 *
 * invalidate(guildId) drops everything cached for that server, the same way
 * the guild config cache deletes its key on save. Keys carry a per-guild
 * generation, so entries keyed by user are dropped too without scanning.
 */
function cachedBotView(inner, ttlMs = 15_000, lookupTtlMs = exports.GUILD_LOOKUP_TTL_MS) {
    const manageCache = new ttlCache_1.TtlCache(ttlMs);
    const permCache = new ttlCache_1.TtlCache(ttlMs);
    const channelCache = new ttlCache_1.TtlCache(ttlMs);
    const roleCache = new ttlCache_1.TtlCache(ttlMs);
    const viewerRolesCache = new ttlCache_1.TtlCache(ttlMs);
    const viewerChannelsCache = new ttlCache_1.TtlCache(ttlMs);
    const summaryCache = new ttlCache_1.TtlCache(lookupTtlMs);
    const hiddenCache = new ttlCache_1.TtlCache(lookupTtlMs);
    const missingCache = new ttlCache_1.TtlCache(lookupTtlMs);
    const generations = new Map();
    const k = (guildId, rest = "") => `${guildId}#${generations.get(guildId) ?? 0}${rest ? `:${rest}` : ""}`;
    return {
        ...inner,
        guild(guildId) {
            const key = k(guildId);
            const cached = summaryCache.get(key);
            if (cached)
                return cached.value;
            const value = inner.guild(guildId);
            // A miss (bot not in the server) is not cached, so adding Aegis shows up at once.
            if (value)
                summaryCache.set(key, { value });
            return value;
        },
        hiddenChannelIds(guildId) {
            const key = k(guildId);
            const cached = hiddenCache.get(key);
            if (cached)
                return cached;
            const res = inner.hiddenChannelIds(guildId);
            hiddenCache.set(key, res);
            return res;
        },
        ...(inner.botMissingPermissions ? {
            botMissingPermissions(guildId) {
                const key = k(guildId);
                const cached = missingCache.get(key);
                if (cached)
                    return cached;
                const res = inner.botMissingPermissions(guildId);
                missingCache.set(key, res);
                return res;
            },
        } : {}),
        async memberCanManage(guildId, userId) {
            return manageCache.getOrLoad(k(guildId, userId), () => inner.memberCanManage(guildId, userId));
        },
        async memberHasPermission(guildId, userId, permission) {
            return permCache.getOrLoad(k(guildId, `${userId}:${permission}`), () => inner.memberHasPermission(guildId, userId, permission));
        },
        textChannels(guildId) {
            const key = k(guildId);
            const cached = channelCache.get(key);
            if (cached)
                return cached;
            const res = inner.textChannels(guildId);
            channelCache.set(key, res);
            return res;
        },
        roles(guildId) {
            const key = k(guildId);
            const cached = roleCache.get(key);
            if (cached)
                return cached;
            const res = inner.roles(guildId);
            roleCache.set(key, res);
            return res;
        },
        async viewerRoleLimit(guildId, userId) {
            return viewerRolesCache.getOrLoad(k(guildId, userId), () => inner.viewerRoleLimit(guildId, userId));
        },
        async viewerChannelIds(guildId, userId) {
            if (!inner.viewerChannelIds)
                return new Set();
            return viewerChannelsCache.getOrLoad(k(guildId, userId), () => inner.viewerChannelIds(guildId, userId));
        },
        invalidate(guildId) {
            // Drop the unkeyed-by-user entries outright, then move the guild to a
            // new generation so user-keyed entries (and loads in flight) are orphaned.
            const key = k(guildId);
            for (const cache of [summaryCache, hiddenCache, missingCache, channelCache, roleCache])
                cache.delete(key);
            generations.set(guildId, (generations.get(guildId) ?? 0) + 1);
            inner.invalidate?.(guildId);
        },
    };
}
