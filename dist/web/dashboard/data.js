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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.toRecord = toRecord;
exports.mongoDashboardData = mongoDashboardData;
/**
 * Everything the dashboard reads or writes in Mongo, behind one interface so
 * the routes can be tested with a fake. The Mongo implementation goes through
 * the same service functions the slash commands use.
 */
const mongoose_1 = require("mongoose");
const mongo_1 = require("../../database/mongo");
const configuration_1 = require("../../services/configuration");
const automod_1 = require("../../services/automod");
const moderationCases_1 = require("../../services/moderationCases");
const warnings_1 = require("../../services/warnings");
const ticketService_1 = require("../../services/ticketService");
const verificationService_1 = require("../../services/verificationService");
const starboard_1 = require("../../services/starboard");
const starboardTop_1 = require("../../services/starboardTop");
const starboardTopQuery_1 = require("../../services/starboardTopQuery");
const starboardExcerpt_1 = require("../../services/starboardExcerpt");
const logging_1 = require("../../services/logging");
const appeals_1 = require("../../services/appeals");
const unban_1 = require("../../services/unban");
const ticketService_2 = require("../../services/ticketService");
const verificationService_2 = require("../../services/verificationService");
const rolePanelService_1 = require("../../services/rolePanelService");
const discord_js_1 = require("discord.js");
const logger_1 = require("../../utils/logger");
const validation_1 = require("./validation");
const channels_1 = require("../../utils/channels");
__exportStar(require("./dataTypes"), exports);
const DAY_MS = 86_400_000;
function toRecord(doc, kind) {
    const date = (v) => (v ? new Date(v) : null);
    return {
        id: String(doc._id),
        kind,
        userId: String(doc.userId ?? ""),
        moderatorId: String(doc.moderatorId ?? ""),
        action: kind === "warning" ? "warn" : String(doc.action ?? "unknown"),
        reason: String(doc.reason ?? ""),
        details: typeof doc.details === "string" ? doc.details : null,
        proofUrl: typeof doc.proofUrl === "string" ? doc.proofUrl : null,
        revoked: doc.revoked === true,
        revokedBy: typeof doc.revokedBy === "string" ? doc.revokedBy : null,
        revokedAt: date(doc.revokedAt),
        createdAt: date(doc.createdAt) ?? new Date(0),
    };
}
const PROJECT = {
    _id: 1, userId: 1, moderatorId: 1, action: 1, reason: 1, details: 1,
    proofUrl: 1, revoked: 1, revokedBy: 1, revokedAt: 1, createdAt: 1,
};
function plainText(value, max = 300) {
    // Guild log embeds are Markdown; keep dashboard-entered text from forming mentions.
    return value.replace(/@(everyone|here)/g, "@\u200b$1").slice(0, max);
}
function mongoDashboardData(client) {
    const log = (guildId, title, description) => (0, logging_1.sendGuildLog)(client, guildId, { title, color: 0x3498db, description }).catch(() => null);
    /** A text or announcement channel from the bot's cache, or null. */
    const textChannel = (guildId, channelId) => {
        const ch = client.guilds?.cache?.get(guildId)?.channels.cache.get(channelId);
        if (!ch || (0, channels_1.isObfuscatedChannel)(ch) || (ch.type !== discord_js_1.ChannelType.GuildText && ch.type !== discord_js_1.ChannelType.GuildAnnouncement))
            return null;
        return ch;
    };
    async function listCases(guildId, filter, perPage) {
        const people = {};
        if (filter.userId)
            people.userId = filter.userId;
        if (filter.moderatorId)
            people.moderatorId = filter.moderatorId;
        const filterMatch = filter.query
            ? { reason: { $regex: filter.query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } }
            : {};
        const range = (0, validation_1.caseDateRange)(filter);
        if (range)
            filterMatch.createdAt = range;
        const wantCases = filter.type !== "warn";
        const wantWarnings = filter.type === null || filter.type === "warn";
        const skip = (filter.page - 1) * perPage;
        const tail = [
            { $sort: { createdAt: -1, _id: -1 } },
            { $facet: { items: [{ $skip: skip }, { $limit: perPage }], total: [{ $count: "n" }] } },
        ];
        let rows;
        if (wantCases) {
            const pipeline = [
                { $match: { guildId, ...people, ...filterMatch, ...(filter.type ? { action: filter.type } : {}) } },
                { $project: { ...PROJECT, kind: { $literal: "case" } } },
            ];
            if (wantWarnings) {
                pipeline.push({
                    $unionWith: {
                        coll: mongo_1.WarningModel.collection.collectionName,
                        pipeline: [
                            { $match: { guildId, ...people, ...filterMatch } },
                            { $project: { ...PROJECT, action: { $literal: "warn" }, kind: { $literal: "warning" } } },
                        ],
                    },
                });
            }
            rows = await mongo_1.ModerationCaseModel.aggregate(pipeline.concat(tail));
        }
        else {
            rows = await mongo_1.WarningModel.aggregate([
                { $match: { guildId, ...people, ...filterMatch } },
                { $project: { ...PROJECT, action: { $literal: "warn" }, kind: { $literal: "warning" } } },
                ...tail,
            ]);
        }
        const first = rows[0] ?? { items: [], total: [] };
        return {
            items: first.items.map(d => toRecord(d, d.kind === "warning" ? "warning" : "case")),
            total: first.total[0]?.n ?? 0,
        };
    }
    async function getCase(guildId, id) {
        if (!(0, mongoose_1.isValidObjectId)(id))
            return null;
        const c = await mongo_1.ModerationCaseModel.findOne({ guildId, _id: id }).lean();
        if (c)
            return toRecord(c, "case");
        const w = await mongo_1.WarningModel.findOne({ guildId, _id: id }).lean();
        return w ? toRecord(w, "warning") : null;
    }
    return {
        async overview(guildId) {
            const now = Date.now();
            const since7 = new Date(now - 7 * DAY_MS);
            const since30 = new Date(now - 30 * DAY_MS);
            const [cases7, cases30, warnings7, warnings30, recent, openTicketCount, tickets, pendingAppeals] = await Promise.all([
                mongo_1.ModerationCaseModel.countDocuments({ guildId, createdAt: { $gte: since7 } }),
                mongo_1.ModerationCaseModel.countDocuments({ guildId, createdAt: { $gte: since30 } }),
                mongo_1.WarningModel.countDocuments({ guildId, createdAt: { $gte: since7 } }),
                mongo_1.WarningModel.countDocuments({ guildId, createdAt: { $gte: since30 } }),
                listCases(guildId, { type: null, userId: null, moderatorId: null, query: null, page: 1 }, 10),
                mongo_1.TicketModel.countDocuments({ guildId, status: "open" }),
                mongo_1.TicketModel.find({ guildId, status: "open" }).sort({ createdAt: -1 }).limit(10).lean(),
                mongo_1.BanAppealModel.countDocuments({ guildId, status: "pending" }),
            ]);
            return {
                cases7, cases30, warnings7, warnings30,
                recentCases: recent.items,
                openTicketCount,
                openTickets: tickets.map(t => ({
                    id: String(t.id),
                    channelId: String(t.channelId),
                    userId: String(t.userId),
                    category: String(t.category ?? "general"),
                    claimedBy: t.claimedBy ?? null,
                    createdAt: new Date(t.createdAt ?? 0),
                })),
                pendingAppeals,
            };
        },
        listCases,
        getCase,
        async editCaseReason(guildId, id, reason, actor) {
            const edited = await (0, moderationCases_1.editCaseReason)(guildId, id, reason);
            if (!edited)
                return false;
            await log(guildId, "✏️ Case Reason Edited", `**${edited.kind === "warning" ? "Warning" : "Case"}:** \`${id}\`\n**User:** <@${edited.userId}>\n` +
                `**Old reason:** ${plainText(edited.previousReason)}\n**New reason:** ${plainText(reason)}\n` +
                `**Edited by:** <@${actor.userId}> on the web dashboard`);
            return true;
        },
        async revokeCase(guildId, id, actor) {
            const record = await getCase(guildId, id);
            if (!record || record.revoked)
                return false;
            const ok = record.kind === "warning"
                ? await (0, warnings_1.revokeWarning)(guildId, id, actor.userId)
                : await (0, moderationCases_1.revokeModerationCase)(guildId, id, actor.userId);
            if (ok) {
                await log(guildId, record.kind === "warning" ? "↩️ Warning Revoked" : "↩️ Case Revoked", `**${record.kind === "warning" ? "Warning" : "Case"}:** \`${id}\` (${record.action})\n**User:** <@${record.userId}>\n` +
                    `**Revoked by:** <@${actor.userId}> on the web dashboard`);
            }
            return ok;
        },
        async unbanCaseMember(guildId, record, actor) {
            const guild = client.guilds?.cache?.get(guildId);
            if (!guild)
                return "failed";
            const result = await (0, unban_1.unbanMember)(guild, record.userId, { id: actor.userId, tag: actor.username }, plainText(`Ban case ${record.id} revoked on the web dashboard`, 200), { via: "on the web dashboard" });
            return result.ok ? "done" : result.reason === "not_banned" ? "not-banned" : "failed";
        },
        async listAppeals(guildId, status, page, perPage) {
            return (0, appeals_1.listAppeals)(guildId, status, { skip: (page - 1) * perPage, limit: perPage });
        },
        getAppeal: appeals_1.getAppeal,
        async reviewAppeal(guildId, code, decision, note, actor) {
            const result = await (0, appeals_1.reviewBanAppeal)(client, guildId, code, decision, note, { id: actor.userId, tag: actor.username });
            if (!result.ok)
                return { ok: false, reason: result.reason };
            await log(guildId, decision === "approved" ? "✅ Ban Appeal Approved" : "❌ Ban Appeal Denied", `**Appeal:** \`${result.appeal.code}\`\n**User:** <@${result.appeal.userId}>\n` +
                (note ? `**Note:** ${plainText(note)}\n` : "") +
                (result.unban === "done" ? "**Unbanned:** yes\n" : result.unban === "failed" ? "**Unbanned:** failed, unban manually\n" : "") +
                `**Reviewed by:** <@${actor.userId}> on the web dashboard`);
            return { ok: true, unban: result.unban };
        },
        async topStarboard(guildId) {
            const entries = await (0, starboardTopQuery_1.findTopStarboardEntries)(guildId, { period: "all", limit: starboardTop_1.STARBOARD_TOP_LIMIT });
            const guild = client.guilds?.cache?.get(guildId);
            return guild ? (0, starboardTopQuery_1.fillMissingExcerpts)(guildId, entries, (0, starboardExcerpt_1.discordExcerptFetcher)(guild)) : entries;
        },
        async listRolePanels(guildId) {
            const panels = await (0, rolePanelService_1.getRolePanels)(guildId);
            return panels.map(p => ({
                id: p.id,
                title: p.title,
                channelId: p.channelId,
                roleCount: p.roles?.length ?? 0,
                roleIds: (p.roles ?? []).map(r => r.roleId),
                style: p.panelStyle ?? "button",
                createdAt: new Date(p.createdAt ?? 0),
            }));
        },
        async postTicketPanel(guildId, input, actor) {
            const channel = textChannel(guildId, input.channelId);
            if (!channel)
                return "channel-missing";
            try {
                await (0, ticketService_2.postTicketPanel)(channel, input);
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard: ticket panel post failed in guild ${guildId}: ${err?.message ?? err}`);
                return "failed";
            }
            await log(guildId, "🎫 Ticket Panel Posted", `**Channel:** <#${channel.id}>\n**Posted by:** <@${actor.userId}> on the web dashboard`);
            return "posted";
        },
        async setupVerificationPanel(guildId, input, actor) {
            const guild = client.guilds?.cache?.get(guildId);
            const channel = textChannel(guildId, input.channelId);
            if (!guild || !channel)
                return "channel-missing";
            const result = await (0, verificationService_2.setupVerification)(guild, channel, input.verifiedRoleId, input.type, input.title ?? undefined, input.description ?? undefined, input.kickUnverifiedMinutes);
            if (!result)
                return "failed";
            logger_1.logger.info(`Dashboard: verification panel posted in guild ${guildId} by user ${actor.userId}`);
            return "posted";
        },
        async repostRolePanel(guildId, panelId, channelId, actor) {
            const guild = client.guilds?.cache?.get(guildId);
            const channel = textChannel(guildId, channelId);
            if (!guild || !channel)
                return "channel-missing";
            const exists = (await (0, rolePanelService_1.getRolePanels)(guildId)).some(p => p.id === panelId);
            if (!exists)
                return "not-found";
            const created = await (0, rolePanelService_1.repostRolePanel)(guild, panelId, channel);
            if (!created)
                return "failed";
            logger_1.logger.info(`Dashboard: role panel ${panelId} re-posted in guild ${guildId} by user ${actor.userId}`);
            return "posted";
        },
        async loadSettings(guildId) {
            const [guild, automod, tickets, verification, starboard] = await Promise.all([
                (0, configuration_1.getGuildConfig)(guildId),
                (0, automod_1.getAutomodConfig)(guildId),
                (0, ticketService_1.getTicketSettings)(guildId),
                (0, verificationService_1.getVerificationConfig)(guildId),
                (0, starboard_1.getStarboardConfig)(guildId),
            ]);
            return { guild, automod, tickets, verification, starboard };
        },
        async dismissOnboarding(guildId) {
            await (0, configuration_1.updateGuildConfig)(guildId, { onboardingDismissed: true });
        },
        async saveSettings(guildId, input, actor) {
            switch (input.section) {
                case "logging":
                    await (0, configuration_1.updateGuildConfig)(guildId, input.value);
                    break;
                case "escalation":
                    await (0, configuration_1.updateGuildConfig)(guildId, { escalation: input.value });
                    break;
                case "automod": {
                    // The form carries every automod field, the word list and exemptions included.
                    const v = input.value;
                    await (0, automod_1.updateAutomodConfig)(guildId, {
                        words: { ...v.words },
                        links: { ...v.links },
                        invites: { ...v.invites },
                        mentions: { ...v.mentions },
                        spam: { ...v.spam },
                        duplicates: { ...v.duplicates },
                        caps: { ...v.caps },
                        emoji: { ...v.emoji },
                        timeoutMinutes: v.timeoutMinutes,
                        exemptRoleIds: v.exemptRoleIds,
                        exemptChannelIds: v.exemptChannelIds,
                    });
                    break;
                }
                case "automodRule": {
                    // Only this rule's two lists change; mergeAutomodConfig keeps its other fields.
                    const { rule, exemptRoleIds, exemptChannelIds } = input.value;
                    const current = await (0, automod_1.getAutomodConfig)(guildId);
                    await (0, automod_1.updateAutomodConfig)(guildId, { [rule]: { ...current[rule], exemptRoleIds, exemptChannelIds } });
                    break;
                }
                case "welcome":
                case "goodbye":
                    await (0, configuration_1.updateGuildConfig)(guildId, input.value);
                    break;
                case "tickets": {
                    const settings = await (0, ticketService_1.updateTicketSettings)(guildId, input.value);
                    const guild = client.guilds?.cache?.get(guildId);
                    if (settings.autoCloseHours > 0 && guild)
                        void (0, ticketService_1.ensureAutoCloseChecks)(guild).catch(() => 0);
                    break;
                }
                case "verification":
                    if (!(await (0, verificationService_1.updateVerificationSettings)(guildId, input.value)))
                        return false;
                    break;
                case "starboard": {
                    // The flagged-media setting is shown on this page but saved in the guild config.
                    const { mediaSafety, ...starboard } = input.value;
                    await (0, starboard_1.updateStarboardConfig)(guildId, starboard);
                    if (mediaSafety)
                        await (0, configuration_1.updateGuildConfig)(guildId, { mediaSafety });
                    break;
                }
            }
            logger_1.logger.info(`Dashboard: ${input.section} settings saved for guild ${guildId} by user ${actor.userId}`);
            await log(guildId, "⚙️ Settings Changed", `**Section:** ${input.section === "automodRule" ? `Automod exemptions (${input.value.rule})` : validation_1.SECTION_TITLES[input.section]}\n**Changed by:** <@${actor.userId}> on the web dashboard`);
            return true;
        },
    };
}
