"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HISTORY_CHECK = void 0;
exports.announceOnStartup = announceOnStartup;
exports.announceManually = announceManually;
/**
 * Posts one embed per Aegis release to the release-notes channel. On startup
 * it posts when the running version is newer than the last one recorded for
 * that channel; `/developer announce-release` reposts on request. A lease in
 * the database keeps two processes from posting the same release.
 */
const notes_1 = require("./notes");
const store_1 = require("./store");
/** How many of the channel's recent messages by Aegis are checked for an earlier post. */
exports.HISTORY_CHECK = 20;
function payload(deps, bot, dashboard) {
    const embed = (0, notes_1.buildAnnouncement)({ bot, dashboard, changelogUrl: deps.changelogUrl, dashboardChangelogUrl: deps.dashboardChangelogUrl });
    embed.timestamp = deps.now().toISOString();
    if (!deps.pingRoleId)
        return { embeds: [embed], allowedMentions: { parse: [] } };
    return { content: `<@&${deps.pingRoleId}>`, embeds: [embed], allowedMentions: { parse: [], roles: [deps.pingRoleId] } };
}
/** Post the embed, publish it in an announcement channel, and record it. Crossposting is best effort. */
async function post(deps, bot, dashboard, record) {
    const sent = await deps.channel.send(payload(deps, bot, dashboard));
    let detail = `Posted Aegis ${bot.version} in <#${deps.channel.id}>.`;
    if (deps.channel.isAnnouncement) {
        await deps.channel.crosspost(sent.id).then(() => { detail += " Published to following servers."; }, (err) => { detail += ` Not published to following servers: ${err instanceof Error ? err.message : String(err)}`; });
    }
    // A manual repost of an older version never moves the record backwards.
    if (!record?.version || (0, notes_1.compareVersions)(bot.version, record.version) >= 0) {
        const saved = { version: bot.version, dashboardVersion: dashboard?.version ?? record?.dashboardVersion ?? deps.dashboardVersion, messageId: sent.id };
        await deps.store.save(deps.channel.id, saved, deps.now()).catch((err) => {
            detail += ` Could not record the post, so the next restart may post it again: ${err instanceof Error ? err.message : String(err)}`;
        });
    }
    return { status: "posted", version: bot.version, messageId: sent.id, detail };
}
/** The dashboard release to mention: only when the dashboard version moved since the last post. */
function dashboardNotes(deps, record) {
    if (record?.dashboardVersion && (0, notes_1.compareVersions)(deps.dashboardVersion, record.dashboardVersion) <= 0)
        return null;
    return (0, notes_1.releaseNotes)(deps.dashboardChangelog, deps.dashboardVersion);
}
async function withLease(deps, version, run) {
    const missing = deps.channel.missingPermissions();
    if (missing.length) {
        return { status: "no-permission", version, messageId: null, detail: `Aegis can't post in <#${deps.channel.id}>: missing ${missing.join(", ")}.` };
    }
    if (!(await deps.store.claim(deps.channel.id, deps.owner, store_1.ANNOUNCE_LEASE_MS, deps.now()))) {
        return { status: "busy", version, messageId: null, detail: "Another Aegis process is posting release notes right now." };
    }
    try {
        return await run();
    }
    catch (err) {
        return { status: "failed", version, messageId: null, detail: `Release post failed: ${err instanceof Error ? err.message : String(err)}` };
    }
    finally {
        await deps.store.release(deps.channel.id, deps.owner).catch(() => undefined);
    }
}
/**
 * Startup check: post the running version once per channel. With no record
 * yet, an existing post titled for this version (one of the last 20 by Aegis)
 * counts as announced, so turning the feature on does not repeat a manual post.
 */
function announceOnStartup(deps) {
    const version = deps.version;
    return withLease(deps, version, async () => {
        const record = await deps.store.get(deps.channel.id);
        if (record && !(0, notes_1.isNewer)(version, record.version)) {
            return { status: "already-posted", version, messageId: record.messageId, detail: `Aegis ${version} was already posted (last: ${record.version}).` };
        }
        if (!record) {
            const title = (0, notes_1.announcementTitle)(version);
            const earlier = (await deps.channel.recentOwnPosts(exports.HISTORY_CHECK)).find(m => m.title === title);
            if (earlier) {
                await deps.store.save(deps.channel.id, { version, dashboardVersion: deps.dashboardVersion, messageId: earlier.id }, deps.now());
                return { status: "already-posted", version, messageId: earlier.id, detail: `Aegis ${version} is already in the channel; recorded it.` };
            }
        }
        const bot = (0, notes_1.releaseNotes)(deps.changelog, version);
        if (!bot)
            return { status: "no-notes", version, messageId: null, detail: `CHANGELOG.md has no section for ${version}.` };
        return post(deps, bot, dashboardNotes(deps, record), record);
    });
}
/**
 * Owner repost of one version (the running one by default), whatever the
 * record says. The dashboard field is added only for the running version.
 */
function announceManually(deps, requested) {
    const version = (requested ?? deps.version).trim();
    if (!(0, notes_1.isVersion)(version)) {
        return Promise.resolve({ status: "no-notes", version, messageId: null, detail: `"${version.slice(0, 20)}" is not a version like 3.16.0.` });
    }
    return withLease(deps, version, async () => {
        const bot = (0, notes_1.releaseNotes)(deps.changelog, version);
        if (!bot)
            return { status: "no-notes", version, messageId: null, detail: `CHANGELOG.md has no section for ${version}.` };
        const record = await deps.store.get(deps.channel.id);
        const dashboard = version === deps.version ? (0, notes_1.releaseNotes)(deps.dashboardChangelog, deps.dashboardVersion) : null;
        return post(deps, bot, dashboard, record);
    });
}
