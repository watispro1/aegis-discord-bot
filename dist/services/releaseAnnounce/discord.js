"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.wrapChannel = wrapChannel;
exports.resolveChannel = resolveChannel;
exports.announceDeps = announceDeps;
exports.resultLogLevel = resultLogLevel;
exports.logResult = logResult;
exports.announceReleaseOnReady = announceReleaseOnReady;
/** Connects release announcements to discord.js: finds the channel, wraps it, and runs the startup post. */
const crypto_1 = require("crypto");
const fs_1 = require("fs");
const discord_js_1 = require("discord.js");
const version_1 = require("../../version");
const links_1 = require("../../config/links");
const changelog_1 = require("../../web/changelog");
const logger_1 = require("../../utils/logger");
const config_1 = require("./config");
const service_1 = require("./service");
const store_1 = require("./store");
/** Prefix for lease owners from this process; each attempt adds its own suffix. */
const PROCESS_OWNER = (0, crypto_1.randomUUID)();
const NEEDED = [
    [discord_js_1.PermissionFlagsBits.ViewChannel, "View Channel"],
    [discord_js_1.PermissionFlagsBits.SendMessages, "Send Messages"],
    [discord_js_1.PermissionFlagsBits.EmbedLinks, "Embed Links"],
    [discord_js_1.PermissionFlagsBits.ReadMessageHistory, "Read Message History"],
];
function isPostChannel(c) {
    const type = c?.type;
    return type === discord_js_1.ChannelType.GuildText || type === discord_js_1.ChannelType.GuildAnnouncement;
}
/** The discord.js channel as the announcer sees it. */
function wrapChannel(client, channel) {
    return {
        id: channel.id,
        isAnnouncement: channel.type === discord_js_1.ChannelType.GuildAnnouncement,
        missingPermissions() {
            const me = client.user ? channel.permissionsFor(client.user.id) : null;
            return NEEDED.filter(([flag]) => !me?.has(flag)).map(([, name]) => name);
        },
        async recentOwnPosts(limit) {
            const messages = await channel.messages.fetch({ limit: 50 });
            return [...messages.values()]
                .filter(m => m.author.id === client.user?.id)
                .slice(0, limit)
                .map(m => ({ id: m.id, title: m.embeds[0]?.title ?? null }));
        },
        async send(payload) {
            const sent = await channel.send(payload);
            return { id: sent.id };
        },
        async crosspost(messageId) {
            const message = await channel.messages.fetch(messageId);
            await message.crosspost();
        },
    };
}
/** The configured channel, or why there is none. */
async function resolveChannel(client, config) {
    const target = config.target;
    if (target.kind === "off")
        return { skip: "RELEASE_ANNOUNCE_CHANNEL_ID is off" };
    if (target.kind === "channel") {
        const channel = await client.channels.fetch(target.channelId).catch(() => null);
        return isPostChannel(channel) ? { channel } : { skip: `channel ${target.channelId} is not a text or announcement channel Aegis can see` };
    }
    const guild = client.guilds.cache.get(target.guildId);
    if (!guild)
        return { skip: "RELEASE_ANNOUNCE_CHANNEL_ID is not set and Aegis is not in the support server" };
    const candidates = [...guild.channels.cache.values()].map(c => ({ id: c.id, name: c.name, postable: isPostChannel(c), channel: c }));
    const hit = (0, config_1.pickNamedChannel)(candidates, target.name);
    return hit && isPostChannel(hit.channel) ? { channel: hit.channel } : { skip: `no #${target.name} channel in the support server` };
}
function readRepoFile(name) {
    const path = (0, changelog_1.repoFilePath)(name);
    try {
        return path ? (0, fs_1.readFileSync)(path, "utf8") : "";
    }
    catch {
        return "";
    }
}
/** Everything the announcer needs for one channel. */
function announceDeps(client, channel, config, store = store_1.mongoAnnounceStore) {
    return {
        store,
        channel: wrapChannel(client, channel),
        // Per attempt, not per process: the startup post and /developer announce-release
        // can overlap in one process, and the second must see the lease as busy.
        owner: `${PROCESS_OWNER}:${(0, crypto_1.randomUUID)()}`,
        now: () => new Date(),
        version: version_1.VERSION,
        dashboardVersion: version_1.DASHBOARD_VERSION,
        changelog: readRepoFile(changelog_1.CHANGELOG_FILE),
        dashboardChangelog: readRepoFile(changelog_1.DASHBOARD_CHANGELOG_FILE),
        changelogUrl: (0, links_1.siteUrl)("/changelog"),
        dashboardChangelogUrl: (0, links_1.siteUrl)("/dashboard/changelog"),
        pingRoleId: config.pingRoleId,
    };
}
/**
 * Log level for a startup result. Every outcome logs at info or above, so the
 * console of each boot shows whether the release check ran and what it decided.
 */
function resultLogLevel(status) {
    return status === "posted" || status === "already-posted" || status === "busy" ? "info" : "warn";
}
/** One log line for a startup result. */
function logResult(result) {
    if (resultLogLevel(result.status) === "info")
        logger_1.logger.info(`Release notes: ${result.detail}`);
    else
        logger_1.logger.warn(`Release notes skipped: ${result.detail}`);
}
/** Called once the client is ready. Never throws. */
async function announceReleaseOnReady(client) {
    try {
        const config = (0, config_1.announceConfig)();
        const found = await resolveChannel(client, config);
        if ("skip" in found) {
            logger_1.logger.info(`Release notes not posted: ${found.skip}.`);
            return;
        }
        logResult(await (0, service_1.announceOnStartup)(announceDeps(client, found.channel, config)));
    }
    catch (err) {
        logger_1.logger.warn("Release notes check failed:", err);
    }
}
