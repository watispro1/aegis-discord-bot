"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.logMemberJoin = logMemberJoin;
const mongo_1 = require("../../database/mongo");
const configuration_1 = require("../../services/configuration");
const logging_1 = require("../../services/logging");
const joinRisk_1 = require("../../services/joinRisk");
const warnings_1 = require("../../services/warnings");
const logger_1 = require("../../utils/logger");
/** This user's earlier, non-revoked cases here by action, plus live warnings. Two indexed queries. */
async function priorRecord(guildId, userId) {
    const [groups, warnings] = await Promise.all([
        mongo_1.ModerationCaseModel.aggregate([
            { $match: { guildId, userId, ...warnings_1.NOT_REVOKED } },
            { $group: { _id: "$action", n: { $sum: 1 } } },
        ]),
        mongo_1.WarningModel.countDocuments({ guildId, userId, ...warnings_1.NOT_REVOKED }),
    ]);
    const cases = {};
    for (const g of groups)
        cases[String(g._id)] = g.n;
    return { cases, warnings };
}
async function logMemberJoin(client, member) {
    const guildId = member.guild.id;
    // Skip the record lookup entirely when nobody would read the entry.
    const config = await (0, configuration_1.getGuildConfig)(guildId).catch(() => null);
    if (!config?.loggingEnabled || !config.loggingChannelId || !(0, logging_1.isLogCategoryOn)(config.logCategories, "memberJoins"))
        return;
    const user = member.user;
    const prior = user.bot
        ? { cases: {}, warnings: 0 }
        : await priorRecord(guildId, user.id).catch((err) => {
            logger_1.logger.debug(`Join log: prior record lookup failed in ${guildId}:`, err);
            return { cases: {}, warnings: 0 };
        });
    const risk = user.bot
        ? { level: "none", hints: [] }
        : (0, joinRisk_1.assessJoinRisk)({
            accountCreatedAt: user.createdTimestamp,
            now: Date.now(),
            defaultAvatar: !user.avatar,
            username: user.username,
            priorCases: prior.cases,
            priorWarnings: prior.warnings,
        });
    const avatarUrl = user.displayAvatarURL?.();
    const created = Math.floor(user.createdTimestamp / 1000);
    await (0, logging_1.sendGuildLog)(client, guildId, {
        title: user.bot ? "🤖 Bot Added" : "📥 Member Joined",
        color: (0, joinRisk_1.joinLogColor)(risk.level),
        description: `${user.tag ?? "Unknown User"} (<@${user.id}>) joined the server.`,
        thumbnail: avatarUrl ? { url: avatarUrl } : undefined,
        fields: [
            { name: "Account Created", value: `<t:${created}:D> (<t:${created}:R>)`, inline: true },
            { name: "Member Count", value: String(member.guild.memberCount), inline: true },
            { name: "User ID", value: user.id, inline: true },
            ...(risk.hints.length
                ? [{ name: risk.level === "high" ? "🚩 Worth a look" : "Heads-up", value: `${risk.hints.join("\n")}\n-# Hints only; nothing was done automatically. \`/infractions\` shows the full record.`.slice(0, 1024), inline: false }]
                : []),
        ],
    }, "memberJoins");
}
