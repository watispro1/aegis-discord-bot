"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoDashboardExtras = mongoDashboardExtras;
exports.searchCases = searchCases;
const banOnce_1 = require("../../services/banOnce");
const digestData_1 = require("./digestData");
const modmailData_1 = require("./modmailData");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const trustData_1 = require("./trustData");
/**
 * Production DashboardExtras: Discord through the live client, records through
 * the same Mongo models and services the slash commands use.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../database/mongo");
const moderationCases_1 = require("../../services/moderationCases");
const warnings_1 = require("../../services/warnings");
const logging_1 = require("../../services/logging");
const configuration_1 = require("../../services/configuration");
const automod_1 = require("../../services/automod");
const memberFlow_1 = require("../../services/memberFlow");
const incidentDiscord_1 = require("../../services/incidentDiscord");
const logger_1 = require("../../utils/logger");
const mongoSafe_1 = require("../../utils/mongoSafe");
const moduleData_1 = require("./moduleData");
const data_1 = require("./data");
const PROJECT = { _id: 1, userId: 1, moderatorId: 1, action: 1, reason: 1, details: 1, proofUrl: 1, revoked: 1, revokedBy: 1, revokedAt: 1, createdAt: 1 };
const SNOWFLAKE = /^\d{17,20}$/;
function avatar(user) {
    try {
        return user ? user.displayAvatarURL({ size: 128, extension: "png" }) : null;
    }
    catch {
        return null;
    }
}
function profile(g, user, member) {
    const me = g.members.me;
    return {
        id: user.id,
        username: user.username,
        globalName: user.globalName ?? null,
        avatarUrl: avatar(member?.user ?? user),
        bot: user.bot === true,
        inServer: Boolean(member),
        owner: g.ownerId === user.id,
        joinedAt: member?.joinedAt ?? null,
        createdAt: user.createdAt ?? null,
        timeoutUntil: member?.communicationDisabledUntil ?? null,
        topRolePosition: member?.roles.highest.position ?? 0,
        roles: member ? [...member.roles.cache.values()].filter(r => r.id !== g.id).sort((a, b) => b.position - a.position).slice(0, 12).map(r => ({ id: r.id, name: r.name })) : [],
        botCan: member
            ? { timeout: member.moderatable, kick: member.kickable, ban: member.bannable }
            : { timeout: false, kick: false, ban: Boolean(me?.permissions.has(discord_js_1.PermissionFlagsBits.BanMembers)) },
    };
}
function mongoDashboardExtras(client) {
    const guild = (id) => client.guilds.cache.get(id) ?? null;
    const fetchMember = async (g, id) => g.members.cache.get(id) ?? await g.members.fetch(id).catch(() => null);
    // Same Mongo store as the slash commands; adjustments made here are also posted to the mod log.
    const economyService = (0, economyService_1.economyWith)({ onAdjust: (0, economyDiscord_1.dashboardAdjustLogger)(client) });
    return {
        async member(guildId, userId) {
            const g = guild(guildId);
            if (!g || !SNOWFLAKE.test(userId))
                return null;
            const member = await fetchMember(g, userId);
            const user = member?.user ?? await client.users.fetch(userId).catch(() => null);
            return user ? profile(g, user, member) : null;
        },
        async memberRecords(guildId, userId) {
            const [cases, warnings, notes] = await Promise.all([
                mongo_1.ModerationCaseModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(25).select(PROJECT).lean(),
                mongo_1.WarningModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(25).select(PROJECT).lean(),
                mongo_1.StaffNoteModel.find({ guildId, userId }).sort({ createdAt: -1 }).limit(20).lean(),
            ]);
            return {
                cases: cases.map(d => (0, data_1.toRecord)(d, "case")),
                warnings: warnings.map(d => (0, data_1.toRecord)(d, "warning")),
                notes: notes.map(n => ({ id: String(n._id), moderatorId: String(n.moderatorId), note: String(n.note ?? ""), createdAt: new Date(n.createdAt ?? 0) })),
            };
        },
        async memberAction(guildId, userId, input, actor) {
            const g = guild(guildId);
            if (!g)
                return { ok: false, error: "Aegis is not in that server." };
            const member = await fetchMember(g, userId);
            const reason = `${input.reason} (dashboard, by ${actor.username})`.slice(0, 512);
            let caseId = null;
            try {
                switch (input.action) {
                    case "warn": {
                        const w = await (0, warnings_1.addWarning)(guildId, userId, actor.userId, input.reason);
                        caseId = String(w._id ?? w.id ?? "") || null;
                        break;
                    }
                    case "timeout":
                        if (!member)
                            return { ok: false, error: "They are not in the server." };
                        await member.timeout(input.minutes * 60_000, reason);
                        caseId = await (0, moderationCases_1.addModerationCase)({ guildId, userId, moderatorId: actor.userId, action: "timeout", reason: input.reason, details: `Duration: ${input.minutes}m (dashboard)` });
                        break;
                    case "untimeout":
                        if (!member)
                            return { ok: false, error: "They are not in the server." };
                        await member.timeout(null, reason);
                        caseId = await (0, moderationCases_1.addModerationCase)({ guildId, userId, moderatorId: actor.userId, action: "untimeout", reason: input.reason, details: "Dashboard" });
                        break;
                    case "kick":
                        if (!member)
                            return { ok: false, error: "They are not in the server." };
                        await member.kick(reason);
                        caseId = await (0, moderationCases_1.addModerationCase)({ guildId, userId, moderatorId: actor.userId, action: "kick", reason: input.reason, details: "Dashboard" });
                        break;
                    case "ban": {
                        // Already banned (or banned by someone else a moment ago): no second ban case.
                        const banned = await (0, banOnce_1.banOnce)(g, userId, () => g.members.ban(userId, { reason, deleteMessageSeconds: 0 }));
                        if (!banned.ok)
                            return { ok: false, error: "They are already banned." };
                        caseId = await (0, moderationCases_1.addModerationCase)({ guildId, userId, moderatorId: actor.userId, action: "ban", reason: input.reason, details: "Dashboard" });
                        break;
                    }
                }
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard ${input.action} failed in ${guildId}: ${err?.message ?? err}`);
                return { ok: false, error: "Discord refused the action. Check Aegis's permissions and role position." };
            }
            await (0, logging_1.sendGuildLog)(client, guildId, {
                title: `🛡️ ${input.action === "untimeout" ? "Timeout removed" : input.action[0].toUpperCase() + input.action.slice(1)} (dashboard)`,
                color: input.action === "ban" ? 0xed4245 : input.action === "kick" ? 0xe67e22 : 0xfee75c,
                description: `**Member:** <@${userId}> (${userId})\n**Moderator:** <@${actor.userId}>\n**Reason:** ${input.reason.replace(/[@<>]/g, "")}${input.action === "timeout" ? `\n**Duration:** ${input.minutes}m` : ""}${caseId ? `\n**Case:** \`${caseId}\`` : ""}`,
            }, "modActions");
            return { ok: true, caseId };
        },
        async searchMembers(guildId, query, limit) {
            const g = guild(guildId);
            if (!g || !query)
                return [];
            if (SNOWFLAKE.test(query)) {
                const m = await fetchMember(g, query);
                return m ? [{ id: m.id, name: m.displayName, avatarUrl: avatar(m.user) }] : [];
            }
            const found = await g.members.search({ query: query.slice(0, 32), limit }).catch(() => null);
            return found ? [...found.values()].map(m => ({ id: m.id, name: `${m.displayName} (${m.user.username})`, avatarUrl: avatar(m.user) })) : [];
        },
        searchCases: (guildId, q) => searchCases(guildId, q),
        async analytics(guildId, days) {
            const now = Date.now();
            const keys = (0, moduleData_1.dayKeys)(now, days);
            const since = new Date(`${keys[0]}T00:00:00Z`);
            const perDay = (Model, field = "createdAt", match = {}) => Model.aggregate([
                { $match: { guildId, [field]: { $gte: since }, ...match } },
                { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: `$${field}` } }, n: { $sum: 1 } } },
            ]);
            const groupBy = (Model, key, field = "createdAt") => Model.aggregate([
                { $match: { guildId, [field]: { $gte: since } } },
                { $group: { _id: `$${key}`, n: { $sum: 1 } } },
                { $sort: { n: -1 } }, { $limit: 10 },
            ]);
            const [flow, cases, warns, automod, byType, warnCount, byMod, warnByMod, byRule] = await Promise.all([
                (0, memberFlow_1.memberFlowSeries)(guildId, days, now).catch(() => []),
                perDay(mongo_1.ModerationCaseModel), perDay(mongo_1.WarningModel),
                perDay(mongo_1.AutomodHitModel, "triggeredAt"),
                groupBy(mongo_1.ModerationCaseModel, "action"),
                mongo_1.WarningModel.countDocuments({ guildId, createdAt: { $gte: since } }),
                groupBy(mongo_1.ModerationCaseModel, "moderatorId"), groupBy(mongo_1.WarningModel, "moderatorId"),
                groupBy(mongo_1.AutomodHitModel, "rule", "triggeredAt"),
            ]);
            const flowByDay = new Map(flow.map(f => [f.day, f]));
            const mods = new Map();
            for (const r of [...byMod, ...warnByMod])
                mods.set(String(r._id), (mods.get(String(r._id)) ?? 0) + r.n);
            const types = byType.map(r => [String(r._id), r.n]);
            if (warnCount)
                types.push(["warn", warnCount]);
            return {
                days: keys,
                joins: keys.map(k => flowByDay.get(k)?.joins ?? 0),
                leaves: keys.map(k => flowByDay.get(k)?.leaves ?? 0),
                cases: (0, moduleData_1.densify)([...cases, ...warns], keys),
                automod: (0, moduleData_1.densify)(automod, keys),
                casesByType: types.sort((a, b) => b[1] - a[1]),
                casesByModerator: [...mods.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10),
                automodByRule: byRule.map(r => [String(r._id), r.n]),
            };
        },
        incidents: {
            active: (guildId) => (0, incidentDiscord_1.incidentService)(client).getActive(guildId),
            list: (guildId, limit) => (0, incidentDiscord_1.incidentService)(client).list(guildId, limit),
            get: (guildId, id) => (0, incidentDiscord_1.incidentService)(client).get(guildId, id),
            start: (guildId, options, reason, actor) => (0, incidentDiscord_1.incidentService)(client).start(guildId, { options, reason, trigger: "dashboard", actor: { id: actor.userId, tag: actor.username } }),
            end: (guildId, reason, actor) => (0, incidentDiscord_1.incidentService)(client).end(guildId, { actor: { id: actor.userId, tag: actor.username }, reason }),
        },
        trust: (0, trustData_1.mongoTrustDashboard)(client),
        modmail: (0, modmailData_1.mongoModmailDashboard)(),
        economy: economyService,
        digest: (0, digestData_1.liveDigestDashboard)(client),
        async saveIncidentConfig(guildId, config) { await (0, configuration_1.updateGuildConfig)(guildId, { incident: config }); },
        async saveModuleSwitches(guildId, switches) { await (0, configuration_1.updateGuildConfig)(guildId, { modules: switches }); },
        async applySettingsImport(guildId, update, automod, economy) {
            await (0, configuration_1.updateGuildConfig)(guildId, update);
            if (automod)
                await (0, automod_1.updateAutomodConfig)(guildId, automod);
            // The import carries a complete, already-normalised economy config.
            if (economy)
                await economyService.updateConfig(guildId, economy);
        },
    };
}
/** Case lookup for global search: a full case ID, or recent cases whose reason matches. */
async function searchCases(guildId, q) {
    if (/^[0-9a-f]{24}$/i.test(q)) {
        const [c, w] = await Promise.all([
            mongo_1.ModerationCaseModel.findOne({ guildId, _id: q }).select(PROJECT).lean(),
            mongo_1.WarningModel.findOne({ guildId, _id: q }).select(PROJECT).lean(),
        ]);
        return [c && (0, data_1.toRecord)(c, "case"), w && (0, data_1.toRecord)(w, "warning")].filter((x) => Boolean(x));
    }
    const filter = SNOWFLAKE.test(q) ? { guildId, userId: q } : { guildId, reason: { $regex: (0, mongoSafe_1.escapeRegex)(q.slice(0, 64)), $options: "i" } };
    const [c, w] = await Promise.all([
        mongo_1.ModerationCaseModel.find(filter).sort({ createdAt: -1 }).limit(10).select(PROJECT).lean(),
        mongo_1.WarningModel.find(filter).sort({ createdAt: -1 }).limit(10).select(PROJECT).lean(),
    ]);
    return [...c.map(d => (0, data_1.toRecord)(d, "case")), ...w.map(d => (0, data_1.toRecord)(d, "warning"))]
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime()).slice(0, 15);
}
