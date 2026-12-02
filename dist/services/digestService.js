"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatherDigestStats = gatherDigestStats;
exports.previewDigest = previewDigest;
exports.postWeeklyDigest = postWeeklyDigest;
exports.ensureDigestTask = ensureDigestTask;
exports.runDigestTask = runDigestTask;
exports.reconcileDigestTasks = reconcileDigestTasks;
/**
 * Weekly staff digest: gathers a week of numbers, posts once per guild-week.
 * One `staff_digest` task per guild in the task scheduler, so it survives restarts;
 * the DigestRun unique key (guildId + ISO week) stops duplicate posts.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const extraModels_1 = require("../database/extraModels");
const modmailModels_1 = require("../database/modmailModels");
const memberFlow_1 = require("./memberFlow");
const incidentStore_1 = require("./incidentStore");
const configuration_1 = require("./configuration");
const scheduler_1 = require("./scheduler");
const digestLogic_1 = require("./digestLogic");
const channels_1 = require("../utils/channels");
const logger_1 = require("../utils/logger");
const WEEK_MS = 7 * 86_400_000;
async function gatherDigestStats(client, guildId, until) {
    const since = new Date(until.getTime() - WEEK_MS);
    const range = { $gte: since, $lt: until };
    const days = [];
    for (let t = since.getTime(); t < until.getTime(); t += 86_400_000)
        days.push((0, memberFlow_1.utcDay)(t));
    const { mongoTrustDashboard } = require("../web/dashboard/trustData");
    const [byType, byMod, warnByMod, warnCount, flow, automodHits, incidents, tickets, appeals, modmail, trust, lastRun] = await Promise.all([
        mongo_1.ModerationCaseModel.aggregate([{ $match: { guildId, createdAt: range } }, { $group: { _id: "$action", n: { $sum: 1 } } }]),
        mongo_1.ModerationCaseModel.aggregate([{ $match: { guildId, createdAt: range } }, { $group: { _id: "$moderatorId", n: { $sum: 1 } } }]),
        mongo_1.WarningModel.aggregate([{ $match: { guildId, createdAt: range } }, { $group: { _id: "$moderatorId", n: { $sum: 1 } } }]),
        mongo_1.WarningModel.countDocuments({ guildId, createdAt: range }),
        memberFlow_1.MemberFlowModel.find({ guildId, day: { $in: days } }).lean(),
        extraModels_1.AutomodHitModel.countDocuments({ guildId, triggeredAt: range }),
        incidentStore_1.IncidentModel.countDocuments({ guildId, startedAt: range }),
        mongo_1.TicketModel.countDocuments({ guildId, status: "open" }),
        extraModels_1.BanAppealModel.countDocuments({ guildId, status: "pending" }),
        modmailModels_1.ModmailThreadModel.countDocuments({ guildId, status: "open" }),
        mongoTrustDashboard(client).overview(guildId).catch(() => null),
        modmailModels_1.DigestRunModel.findOne({ guildId }).sort({ postedAt: -1 }).lean(),
    ]);
    const mods = new Map();
    for (const r of [...byMod, ...warnByMod])
        mods.set(String(r._id), (mods.get(String(r._id)) ?? 0) + r.n);
    const types = byType.map(r => [String(r._id), r.n]);
    if (warnCount)
        types.push(["warn", warnCount]);
    return {
        since, until,
        casesByType: types.sort((a, b) => b[1] - a[1]),
        casesByModerator: [...mods.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
        joins: flow.reduce((a, f) => a + (f.joins ?? 0), 0),
        leaves: flow.reduce((a, f) => a + (f.leaves ?? 0), 0),
        automodHits, incidents,
        trust: { scored: trust?.scored ?? 0, average: trust?.average ?? null, low: trust?.lowCount ?? 0, previousLow: typeof lastRun?.lowTrust === "number" ? lastRun.lowTrust : null },
        open: { tickets, appeals, modmail },
        lowest: (trust?.lowest ?? []).slice(0, 5).map(m => ({ userId: m.userId, name: m.name, score: m.score })),
    };
}
async function previewDigest(client, guildId) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild)
        return null;
    return (0, digestLogic_1.buildDigestEmbed)(await gatherDigestStats(client, guildId, new Date()), guild.name, true);
}
async function targetChannel(client, guildId, cfg) {
    const id = cfg.channelId ?? (await (0, configuration_1.getGuildConfig)(guildId)).loggingChannelId;
    if (!id)
        return null;
    const ch = await client.channels.fetch(id).catch(() => null);
    if (!(ch instanceof discord_js_1.TextChannel) || ch.guildId !== guildId || (0, channels_1.isObfuscatedChannel)(ch))
        return null;
    return ch;
}
/** Post this week's digest once. `scheduledFor` fixes the week, so a late or retried run can't post twice. */
async function postWeeklyDigest(client, guildId, scheduledFor) {
    const cfg = (0, digestLogic_1.normalizeDigestConfig)((await (0, configuration_1.getGuildConfig)(guildId)).digest);
    const guild = client.guilds.cache.get(guildId);
    if (!cfg.enabled || !guild)
        return "disabled";
    const channel = await targetChannel(client, guildId, cfg);
    if (!channel)
        return "no-channel";
    const weekKey = (0, digestLogic_1.digestWeekKey)(scheduledFor, cfg.timezone);
    const stats = await gatherDigestStats(client, guildId, new Date());
    try {
        await modmailModels_1.DigestRunModel.create({ guildId, weekKey, lowTrust: stats.trust.scored ? stats.trust.low : null });
    }
    catch (err) {
        if ((0, modmailModels_1.isDuplicateKey)(err))
            return "duplicate";
        throw err;
    }
    try {
        await channel.send({ embeds: [new discord_js_1.EmbedBuilder((0, digestLogic_1.buildDigestEmbed)(stats, guild.name))], allowedMentions: digestLogic_1.DIGEST_MENTIONS });
    }
    catch (err) {
        // Not posted: free the key so the next attempt this week can try again.
        await modmailModels_1.DigestRunModel.deleteOne({ guildId, weekKey }).catch(() => null);
        throw err;
    }
    return "posted";
}
/** Replace the guild's digest task with one at the next run time (or none when off). Returns the next run. */
async function ensureDigestTask(client, guildId, cfg, now = new Date()) {
    const { cancelTask, scheduleTask } = require("./schedulerRunner");
    const existing = await (0, scheduler_1.getTasksForGuild)(guildId, undefined, ["staff_digest"]).catch(() => []);
    for (const t of existing) {
        cancelTask(t.id);
        await (0, scheduler_1.deleteTask)(guildId, t.id).catch(() => null);
    }
    if (!cfg.enabled)
        return null;
    const at = (0, digestLogic_1.nextDigestRun)(cfg, now);
    const task = await (0, scheduler_1.createTask)(guildId, cfg.channelId ?? guildId, client.user?.id ?? "0", "staff_digest", JSON.stringify({ v: 1 }), at);
    scheduleTask(client, task);
    return at;
}
/** Scheduler entry: post (never throws), then always chain the next week's task. */
async function runDigestTask(client, task) {
    try {
        const r = await postWeeklyDigest(client, task.guildId, new Date(task.executeAt));
        logger_1.logger.info(`Staff digest for ${task.guildId}: ${r}.`);
    }
    catch (err) {
        logger_1.logger.warn(`Staff digest for ${task.guildId} failed:`, err);
    }
    const cfg = (0, digestLogic_1.normalizeDigestConfig)((await (0, configuration_1.getGuildConfig)(task.guildId)).digest);
    if (cfg.enabled && client.guilds.cache.has(task.guildId)) {
        // Never schedule before the run that just happened.
        const from = new Date(Math.max(Date.now(), new Date(task.executeAt).getTime()) + 60_000);
        const { scheduleTask } = require("./schedulerRunner");
        const next = await (0, scheduler_1.createTask)(task.guildId, cfg.channelId ?? task.guildId, client.user?.id ?? "0", "staff_digest", JSON.stringify({ v: 1 }), (0, digestLogic_1.nextDigestRun)(cfg, from));
        scheduleTask(client, next);
    }
}
/** Boot safety net: a guild with the digest on but no pending task (lost to a crash) gets one. */
async function reconcileDigestTasks(client) {
    const { GuildConfigModel, TaskModel } = await Promise.resolve().then(() => __importStar(require("../database/mongo")));
    const [enabled, scheduled] = await Promise.all([
        GuildConfigModel.find({ "digest.enabled": true }).select("guildId").limit(10_000).lean(),
        TaskModel.distinct("guildId", { type: "staff_digest" }),
    ]);
    const have = new Set(scheduled);
    let fixed = 0;
    for (const { guildId } of enabled) {
        if (have.has(guildId) || !client.guilds.cache.has(guildId))
            continue;
        await ensureDigestTask(client, guildId, (0, digestLogic_1.normalizeDigestConfig)((await (0, configuration_1.getGuildConfig)(guildId)).digest)).catch(err => logger_1.logger.warn(`Digest reconcile ${guildId}:`, err));
        fixed++;
    }
    return fixed;
}
