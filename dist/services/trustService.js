"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TRUST_OVERVIEW_MAX = exports.TRUST_CACHE_MS = void 0;
exports.isGateCase = isGateCase;
exports.factsFromRows = factsFromRows;
exports.clearTrustCache = clearTrustCache;
exports.getTrustConfig = getTrustConfig;
exports.subjectFromMember = subjectFromMember;
exports.getMemberTrust = getMemberTrust;
exports.scoreGuildMembers = scoreGuildMembers;
exports.scoreMembers = scoreMembers;
exports.applyLowTrustRole = applyLowTrustRole;
exports.purgeGuildTrustData = purgeGuildTrustData;
const mongo_1 = require("../database/mongo");
const configuration_1 = require("./configuration");
const verificationService_1 = require("./verificationService");
const memberActivity_1 = require("./memberActivity");
const trustEngine_1 = require("./trustEngine");
const logger_1 = require("../utils/logger");
const DAY = 86_400_000;
exports.TRUST_CACHE_MS = 5 * 60_000;
const MAX_CACHE = 20_000;
/** Most members scored at once for the dashboard overview. */
exports.TRUST_OVERVIEW_MAX = 1000;
/** A case written by Incident Mode's join gate counts as a gate flag, not as a regular case. */
function isGateCase(reason) {
    return typeof reason === "string" && reason.startsWith("Incident join gate");
}
/** Turns stored rows into engine facts. Pure; shared by the single-member and dashboard paths. */
function factsFromRows(input) {
    const cutoff = (0, memberActivity_1.utcDay)(input.now - 30 * DAY);
    const days = Array.isArray(input.activity?.recentDays) ? input.activity.recentDays.filter(d => typeof d === "string" && d >= cutoff) : [];
    const timeoutLive = Boolean(input.timeoutUntil && input.timeoutUntil.getTime() > input.now);
    let latestTimeout = null;
    for (const c of input.cases)
        if (c.action === "timeout" && !c.revoked && !isGateCase(c.reason) && (!latestTimeout || c.createdAt > latestTimeout.createdAt))
            latestTimeout = c;
    const cases = input.cases.filter(c => !isGateCase(c.reason))
        .map(c => ({ action: c.action, createdAt: c.createdAt, revoked: c.revoked, active: timeoutLive && c === latestTimeout }));
    return {
        isBot: input.isBot,
        accountCreatedAt: input.accountCreatedAt,
        joinedAt: input.joinedAt,
        verified: input.verified,
        messageCount: Math.max(0, Number(input.activity?.messageCount) || 0),
        activeDays30: new Set(days).size,
        lastActiveAt: input.activity?.lastMessageAt ? new Date(input.activity.lastMessageAt) : null,
        warnings: input.warnings,
        cases,
        automodHits30: input.automodHits30,
        gateFlags: input.cases.filter(c => isGateCase(c.reason) && !c.revoked).length,
    };
}
const cache = new Map();
function clearTrustCache(guildId) {
    if (!guildId) {
        cache.clear();
        return;
    }
    for (const key of cache.keys())
        if (key.startsWith(`${guildId}:`))
            cache.delete(key);
}
async function getTrustConfig(guildId) {
    const config = await (0, configuration_1.getGuildConfig)(guildId).catch(() => null);
    return (0, trustEngine_1.normalizeTrustConfig)(config?.trust);
}
async function verifiedState(guildId, roleIds) {
    const v = await (0, verificationService_1.getVerificationConfig)(guildId).catch(() => null);
    if (!v || !v.enabled || !v.verifiedRoleId)
        return null;
    return roleIds ? roleIds.has(v.verifiedRoleId) : false;
}
function subjectFromMember(member) {
    return {
        guildId: member.guild.id,
        userId: member.id,
        isBot: member.user.bot,
        accountCreatedAt: member.user.createdAt,
        joinedAt: member.joinedAt ?? null,
        roleIds: new Set(member.roles.cache.keys()),
        timeoutUntil: member.communicationDisabledUntil ?? null,
    };
}
/** Computes (or returns a cached) trust result for one member. `fresh` skips the cache. */
async function getMemberTrust(subject, opts = {}) {
    const key = `${subject.guildId}:${subject.userId}`;
    const now = Date.now();
    const hit = cache.get(key);
    if (!opts.fresh && hit && now - hit.at < exports.TRUST_CACHE_MS && (!opts.preset || hit.result.preset === opts.preset))
        return hit.result;
    const { guildId, userId } = subject;
    const since = new Date(now - 30 * DAY);
    const [config, warnings, cases, activity, hits, verified] = await Promise.all([
        opts.preset ? Promise.resolve(null) : getTrustConfig(guildId),
        mongo_1.WarningModel.find({ guildId, userId }).select("createdAt revoked").sort({ createdAt: -1 }).limit(100).lean(),
        mongo_1.ModerationCaseModel.find({ guildId, userId }).select("action reason createdAt revoked").sort({ createdAt: -1 }).limit(100).lean(),
        mongo_1.UserActivityModel.findOne({ guildId, userId }).select("messageCount lastMessageAt recentDays").lean(),
        mongo_1.AutomodHitModel.countDocuments({ guildId, userId, triggeredAt: { $gte: since } }),
        verifiedState(guildId, subject.roleIds),
    ]);
    const facts = factsFromRows({
        isBot: subject.isBot, accountCreatedAt: subject.accountCreatedAt, joinedAt: subject.joinedAt, verified, timeoutUntil: subject.timeoutUntil,
        warnings: warnings.map(w => ({ createdAt: new Date(w.createdAt), revoked: w.revoked === true })),
        cases: cases.map(c => ({ action: String(c.action), reason: c.reason, createdAt: new Date(c.createdAt), revoked: c.revoked === true })),
        activity: activity, automodHits30: hits, now,
    });
    const result = (0, trustEngine_1.computeTrust)(facts, opts.preset ?? config.preset, now);
    cache.set(key, { at: now, result });
    if (cache.size > MAX_CACHE) {
        const oldest = cache.keys().next().value;
        if (oldest !== undefined)
            cache.delete(oldest);
    }
    return result;
}
/** Scores up to TRUST_OVERVIEW_MAX cached non-bot members in a handful of queries. */
async function scoreGuildMembers(guild, config) {
    return scoreMembers(guild, [...guild.members.cache.values()].filter(m => !m.user.bot).slice(0, exports.TRUST_OVERVIEW_MAX), config);
}
/**
 * Scores the given members (bots are skipped) in a handful of queries. Callers
 * keep batches to about a thousand so each `$in` stays small.
 */
async function scoreMembers(guild, list, config) {
    const members = list.filter(m => !m.user.bot);
    if (!members.length)
        return [];
    const ids = members.map(m => m.id);
    const now = Date.now();
    const since = new Date(now - 30 * DAY);
    const [warnings, cases, activity, hits, verify] = await Promise.all([
        mongo_1.WarningModel.find({ guildId: guild.id, userId: { $in: ids } }).select("userId createdAt revoked").limit(10_000).lean(),
        mongo_1.ModerationCaseModel.find({ guildId: guild.id, userId: { $in: ids } }).select("userId action reason createdAt revoked").limit(10_000).lean(),
        mongo_1.UserActivityModel.find({ guildId: guild.id, userId: { $in: ids } }).select("userId messageCount lastMessageAt recentDays").limit(ids.length).lean(),
        mongo_1.AutomodHitModel.aggregate([
            { $match: { guildId: guild.id, userId: { $in: ids }, triggeredAt: { $gte: since } } },
            { $group: { _id: "$userId", n: { $sum: 1 } } },
        ]),
        (0, verificationService_1.getVerificationConfig)(guild.id).catch(() => null),
    ]);
    const group = (rows) => rows.reduce((m, r) => { (m.get(r.userId) ?? m.set(r.userId, []).get(r.userId)).push(r); return m; }, new Map());
    const w = group(warnings);
    const c = group(cases);
    const a = new Map(activity.map(x => [x.userId, x]));
    const h = new Map(hits.map(x => [x._id, x.n]));
    const vRole = verify?.enabled ? verify.verifiedRoleId : null;
    return members.map(m => {
        const facts = factsFromRows({
            isBot: false, accountCreatedAt: m.user.createdAt, joinedAt: m.joinedAt ?? null,
            verified: vRole ? m.roles.cache.has(vRole) : null, timeoutUntil: m.communicationDisabledUntil ?? null,
            warnings: (w.get(m.id) ?? []).map(x => ({ createdAt: new Date(x.createdAt), revoked: x.revoked === true })),
            cases: (c.get(m.id) ?? []).map(x => ({ action: String(x.action), reason: x.reason, createdAt: new Date(x.createdAt), revoked: x.revoked === true })),
            activity: a.get(m.id) ?? null, automodHits30: h.get(m.id) ?? 0, now,
        });
        return { userId: m.id, name: m.displayName, avatarUrl: m.displayAvatarURL({ size: 64 }), result: (0, trustEngine_1.computeTrust)(facts, config.preset, now) };
    });
}
/** Opt-in: gives a low-trust role on join. Never touches roles above Aegis or managed roles. */
async function applyLowTrustRole(member) {
    if (member.user.bot)
        return;
    const config = await getTrustConfig(member.guild.id);
    if (!config.enabled || !config.lowTrustRoleId)
        return;
    const trust = await getMemberTrust(subjectFromMember(member), { preset: config.preset });
    const role = member.guild.roles.cache.get(config.lowTrustRoleId) ?? null;
    const decision = (0, trustEngine_1.lowTrustRoleDecision)(config, trust.score, role ? { editable: role.editable, managed: role.managed } : null);
    if (!decision.assign) {
        if (decision.why === "role is above Aegis or managed" || decision.why === "role missing")
            logger_1.logger.warn(`Low-trust role ${config.lowTrustRoleId} in ${member.guild.id}: ${decision.why}; skipped.`);
        return;
    }
    if (member.roles.cache.has(config.lowTrustRoleId))
        return;
    await member.roles.add(config.lowTrustRoleId, `Trust Score ${trust.score} below ${config.lowThreshold}`).catch(err => logger_1.logger.warn(`Could not give low-trust role in ${member.guild.id}:`, err));
}
/** Removes the per-member activity counters Aegis keeps for a server it left. */
async function purgeGuildTrustData(guildId) {
    clearTrustCache(guildId);
    const res = await mongo_1.UserActivityModel.deleteMany({ guildId });
    return res.deletedCount ?? 0;
}
