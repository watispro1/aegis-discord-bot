"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.unbanMember = unbanMember;
const logger_1 = require("../utils/logger");
const logging_1 = require("./logging");
const moderationCases_1 = require("./moderationCases");
const tempBan_1 = require("./tempBan");
const safeText_1 = require("../utils/safeText");
async function unbanMember(guild, userId, moderator, reason, opts = {}) {
    const ban = await guild.bans.fetch(userId).catch(() => null);
    if (!ban)
        return { ok: false, reason: "not_banned" };
    const banReason = ban.reason ?? "No reason recorded.";
    try {
        await guild.members.unban(userId, (0, safeText_1.auditReason)(`${reason} | Unbanned by ${moderator.tag}`));
    }
    catch (err) {
        logger_1.logger.error(`Failed to unban user ${userId} in guild ${guild.id}`, err);
        return { ok: false, reason: "failed" };
    }
    // A pending automatic unban from a temporary ban is now moot.
    await (0, tempBan_1.clearTimedUnbans)(guild.id, userId).catch(err => logger_1.logger.warn(`Could not clear timed unban for ${userId} in ${guild.id}`, err));
    const caseId = await (0, moderationCases_1.addModerationCase)({
        guildId: guild.id,
        userId,
        moderatorId: moderator.id,
        action: "unban",
        reason,
        details: `Original ban reason: ${banReason.slice(0, 200)}`,
    });
    await (0, logging_1.sendGuildLog)(guild.client, guild.id, {
        title: "🔓 User Unbanned",
        color: 0x57F287,
        description: `**User:** ${ban.user.tag} (<@${userId}>)\n**Ban Reason:** ${banReason.slice(0, 300)}\n**Unban Reason:** ${reason}\n` +
            `**Moderator:** ${moderator.tag}${opts.via ? ` ${opts.via}` : ""}`,
    }, "modActions").catch(() => null);
    return { ok: true, caseId, banReason, userTag: ban.user.tag };
}
