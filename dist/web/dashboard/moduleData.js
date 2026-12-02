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
exports.MAX_AUTORESPONDERS = void 0;
exports.dayKeys = dayKeys;
exports.densify = densify;
exports.mongoModuleData = mongoModuleData;
/**
 * Reads and writes for the dashboard's module pages (autoresponders,
 * scheduled messages, giveaways, suggestions, Ghost Watch, announcements and
 * the overview's extra numbers), behind one interface so routes can be tested
 * with the in-memory version. The Mongo version goes through the same service
 * functions the slash commands use.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../database/mongo");
const autoResponderService_1 = require("../../services/autoResponderService");
const scheduler_1 = require("../../services/scheduler");
const schedulerRunner_1 = require("../../services/schedulerRunner");
const watchlistService_1 = require("../../services/watchlistService");
const embedSpec_1 = require("../../services/embedSpec");
const logging_1 = require("../../services/logging");
const scheduledPayload_1 = require("../../services/scheduledPayload");
const configuration_1 = require("../../services/configuration");
const channels_1 = require("../../utils/channels");
const logger_1 = require("../../utils/logger");
const premium_1 = require("../../services/premium");
const premiumLimits_1 = require("../../services/premiumLimits");
const premium_2 = require("../../config/premium");
const communityQuery_1 = require("./communityQuery");
exports.MAX_AUTORESPONDERS = premium_2.PREMIUM_LIMITS.autoresponders.free;
const DAY_MS = 86_400_000;
/** The last `days` UTC day keys (YYYY-MM-DD), oldest first. */
function dayKeys(nowMs, days = 30) {
    const today = Math.floor(nowMs / DAY_MS);
    return Array.from({ length: days }, (_, i) => new Date((today - days + 1 + i) * DAY_MS).toISOString().slice(0, 10));
}
/** Folds { _id: "YYYY-MM-DD", n } rows into a dense per-day series. */
function densify(rows, keys) {
    const map = new Map();
    for (const r of rows)
        map.set(r._id, (map.get(r._id) ?? 0) + r.n);
    return keys.map(k => map.get(k) ?? 0);
}
function mongoModuleData(client) {
    const textChannel = (guildId, channelId) => {
        const ch = client.guilds?.cache?.get(guildId)?.channels.cache.get(channelId);
        if (!ch || (0, channels_1.isObfuscatedChannel)(ch) || (ch.type !== discord_js_1.ChannelType.GuildText && ch.type !== discord_js_1.ChannelType.GuildAnnouncement))
            return null;
        return ch;
    };
    /** Whether Aegis may view, send and embed in the channel (what /automation and /announce check). */
    const canPost = (channel) => {
        const me = channel.guild.members.me;
        return Boolean(me && channel.permissionsFor(me)?.has([discord_js_1.PermissionFlagsBits.ViewChannel, discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks]));
    };
    const log = (guildId, title, description) => (0, logging_1.sendGuildLog)(client, guildId, { title, color: 0x3498db, description }).catch(() => null);
    // Lazily loaded: the command modules pull in the whole interaction stack.
    const giveaways = () => Promise.resolve().then(() => __importStar(require("../../commands/community/giveaway")));
    const suggestions = () => Promise.resolve().then(() => __importStar(require("../../commands/community/suggest")));
    return {
        async overviewExtras(guildId) {
            const now = Date.now();
            const keys = dayKeys(now);
            const since = new Date(`${keys[0]}T00:00:00Z`);
            const perDay = (Model) => Model.aggregate([
                { $match: { guildId, createdAt: { $gte: since } } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } }, n: { $sum: 1 } } },
            ]);
            const [cases, warnings, activeGiveaways, automodHits7, openSuggestions, autoresponders, scheduled] = await Promise.all([
                perDay(mongo_1.ModerationCaseModel),
                perDay(mongo_1.WarningModel),
                mongo_1.GiveawayModel.countDocuments({ guildId, ended: false }),
                mongo_1.AutomodHitModel.countDocuments({ guildId, triggeredAt: { $gte: new Date(now - 7 * DAY_MS) } }),
                mongo_1.SuggestionModel.countDocuments({ guildId, status: { $in: ["pending", "considered"] } }),
                (0, autoResponderService_1.getAutoResponders)(guildId).then(r => r.length),
                mongo_1.TaskModel.countDocuments({ guildId, type: { $in: scheduler_1.AUTOMATION_TASK_TYPES } }),
            ]);
            return { casesPerDay: densify([...cases, ...warnings], keys), activeGiveaways, automodHits7, openSuggestions, autoresponders, scheduled };
        },
        async listAutoResponders(guildId) {
            return (await (0, autoResponderService_1.getAutoResponders)(guildId)).map(r => ({
                id: r.id, trigger: r.trigger, response: r.response, matchType: r.matchType,
                enabled: r.enabled !== false, createdBy: r.createdBy, createdAt: new Date(r.createdAt ?? 0),
            }));
        },
        async addAutoResponder(guildId, input, actor) {
            const existing = await (0, autoResponderService_1.getAutoResponders)(guildId);
            const max = await (0, premium_1.premiumLimit)(guildId, "autoresponders");
            if (existing.length >= max)
                return { ok: false, error: `This server already has ${max} autoresponders, the most Aegis keeps. Delete one first.${(0, premiumLimits_1.premiumUpsell)("autoresponders", max)}` };
            if (await (0, autoResponderService_1.autoResponderExists)(guildId, input.trigger, input.matchType))
                return { ok: false, error: "An autoresponder with that trigger and match type already exists." };
            const created = await (0, autoResponderService_1.addAutoResponder)({ guildId, ...input, createdBy: actor.userId });
            if (!created)
                return { ok: false, error: "The autoresponder could not be saved. Try again in a moment." };
            return { ok: true, detail: created.id };
        },
        setAutoResponderEnabled: autoResponderService_1.setAutoResponderEnabled,
        removeAutoResponder: autoResponderService_1.removeAutoResponder,
        async listAutomations(guildId) {
            return (await (0, scheduler_1.getTasksForGuild)(guildId, undefined, scheduler_1.AUTOMATION_TASK_TYPES)).map(t => ({
                id: String(t.id ?? t._id), channelId: t.channelId, creatorId: t.creatorId, type: t.type,
                payload: (0, scheduledPayload_1.scheduledPayloadPreview)(t.payload), executeAt: t.executeAt, intervalMs: t.intervalMs ?? null,
            }));
        },
        async createAutomation(guildId, input, actor) {
            const channel = textChannel(guildId, input.channelId);
            if (!channel)
                return "channel-missing";
            if (!canPost(channel))
                return "failed";
            try {
                const task = await (0, scheduler_1.createTask)(guildId, channel.id, actor.userId, "scheduled", (0, scheduledPayload_1.encodeScheduledPayload)(input.message, input.embed ?? null), new Date(Date.now() + input.delayMs), input.intervalMs);
                (0, schedulerRunner_1.scheduleTask)(client, task);
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard: scheduled message failed in guild ${guildId}: ${err?.message ?? err}`);
                return "failed";
            }
            await log(guildId, "📅 Message Scheduled", `**Channel:** <#${channel.id}>\n**Scheduled by:** <@${actor.userId}> on the web dashboard`);
            return "posted";
        },
        async cancelAutomation(guildId, id) {
            const ok = await (0, scheduler_1.deleteTask)(guildId, id);
            if (ok)
                (0, schedulerRunner_1.cancelTask)(id);
            return ok;
        },
        async listGiveaways(guildId) {
            const docs = await mongo_1.GiveawayModel.find({ guildId }).sort({ ended: 1, endsAt: -1 }).limit(50).lean();
            return docs.map(g => ({
                messageId: String(g.messageId), channelId: String(g.channelId), prize: String(g.prize),
                winnerCount: Number(g.winnerCount ?? 1), entrants: g.entrants?.length ?? 0, winners: g.winners ?? [],
                hostId: String(g.hostId), endsAt: new Date(g.endsAt), ended: g.ended === true,
                cancelled: g.cancelled === true, bonusRoleId: g.bonusRoleId ?? null, bonusEntries: Number(g.bonusEntries ?? 1),
            }));
        },
        async endGiveaway(guildId, messageId, actor) {
            const result = await (await giveaways()).endGiveaway(client, guildId, messageId);
            if (!result.ok)
                return { ok: false, error: result.error ?? "That giveaway could not be ended." };
            await log(guildId, "🎉 Giveaway Ended Early", `**Message:** \`${messageId}\`\n**Ended by:** <@${actor.userId}> on the web dashboard`);
            return { ok: true, detail: `${result.winners?.length ?? 0}` };
        },
        async rerollGiveaway(guildId, messageId, actor) {
            const result = await (await giveaways()).rerollGiveaway(client, guildId, messageId, null, `<@${actor.userId}> on the web dashboard`);
            return result.ok ? { ok: true, detail: `${result.winners?.length ?? 0}` } : { ok: false, error: result.error ?? "That giveaway could not be rerolled." };
        },
        async cancelGiveaway(guildId, messageId, actor) {
            const result = await (await Promise.resolve().then(() => __importStar(require("../../services/giveawayService")))).cancelGiveaway(client, guildId, messageId, `<@${actor.userId}> on the web dashboard`);
            return result.ok ? { ok: true } : { ok: false, error: result.error ?? "That giveaway could not be cancelled." };
        },
        async listPolls(guildId, limit, channelIds) {
            if (!channelIds.length)
                return [];
            const docs = await mongo_1.PollModel.find({ guildId, channelId: { $in: [...channelIds] } }).sort({ createdAt: -1 }).limit(limit).lean();
            return docs.map(d => (0, communityQuery_1.toPollRow)(d));
        },
        async listSuggestions(guildId, filter, page, perPage, opts = {}) {
            const query = (0, communityQuery_1.suggestionMatch)(guildId, filter, opts.q ?? "");
            const [docs, total] = await Promise.all([
                mongo_1.SuggestionModel.aggregate((0, communityQuery_1.suggestionPipeline)(query, opts.sort ?? "newest", page, perPage)),
                mongo_1.SuggestionModel.countDocuments(query),
            ]);
            return {
                total,
                items: docs.map(d => ({
                    id: String(d.id), authorId: String(d.authorId), content: String(d.content), status: String(d.status),
                    up: d.upvotes?.length ?? 0, down: d.downvotes?.length ?? 0,
                    reviewedBy: d.reviewedBy ?? null, reviewReason: d.reviewReason ?? null, createdAt: new Date(d.createdAt ?? 0),
                })),
            };
        },
        async reviewSuggestion(guildId, id, action, note, actor) {
            const guild = client.guilds?.cache?.get(guildId);
            const moderator = await client.users.fetch(actor.userId).catch(() => null);
            if (!guild || !moderator)
                return { ok: false, error: "Aegis could not reach this server or your Discord account just now." };
            const result = await (await suggestions()).applySuggestionReview(client, guild, id, action, moderator, note);
            return result.ok ? { ok: true } : { ok: false, error: result.error };
        },
        async listWatches(guildId, moderatorId) {
            const docs = await mongo_1.WatchlistEntryModel.find({ guildId, moderatorId }).sort({ createdAt: -1 }).limit(100).lean();
            return docs.map(d => ({
                targetId: String(d.targetId), reason: d.reason ?? null, events: d.events ?? [], alertCount: Number(d.alertCount ?? 0),
                expiresAt: d.expiresAt ? new Date(d.expiresAt) : null, createdAt: new Date(d.createdAt ?? 0),
            }));
        },
        async removeWatch(guildId, targetId, moderatorId) {
            const deleted = await mongo_1.WatchlistEntryModel.findOneAndDelete({ guildId, targetId, moderatorId });
            if (deleted)
                (0, watchlistService_1.removeWatchFromCache)(guildId, targetId, moderatorId);
            return Boolean(deleted);
        },
        async postEmbed(guildId, channelId, content, embed, actor) {
            const channel = textChannel(guildId, channelId);
            if (!channel)
                return "channel-missing";
            if (!canPost(channel))
                return "failed";
            try {
                // Dashboard posts never ping: no @everyone, roles or users.
                await channel.send({ content: content ?? undefined, embeds: [(0, embedSpec_1.buildEmbedFromSpec)(embed)], allowedMentions: { parse: [] } });
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard: announcement failed in guild ${guildId}: ${err?.message ?? err}`);
                return "failed";
            }
            await log(guildId, "📣 Announcement Posted", `**Channel:** <#${channel.id}>\n**Posted by:** <@${actor.userId}> on the web dashboard`);
            return "posted";
        },
        async saveModuleConfig(guildId, patch, actor) {
            await (0, configuration_1.updateGuildConfig)(guildId, patch);
            logger_1.logger.info(`Dashboard: module settings ${Object.keys(patch).join(", ")} saved for guild ${guildId} by user ${actor.userId}`);
            await log(guildId, "⚙️ Settings Changed", `**Changed:** ${Object.keys(patch).join(", ")}\n**Changed by:** <@${actor.userId}> on the web dashboard`);
        },
    };
}
