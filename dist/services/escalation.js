"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.findEscalationThreshold = findEscalationThreshold;
exports.warningExpiryCutoff = warningExpiryCutoff;
exports.checkEscalation = checkEscalation;
const safeText_1 = require("../utils/safeText");
const configuration_1 = require("./configuration");
const warnings_1 = require("./warnings");
const moderationCases_1 = require("./moderationCases");
const logging_1 = require("./logging");
const logger_1 = require("../utils/logger");
/**
 * Pick the threshold that fires at exactly `totalWarnings` warnings, if any.
 * Thresholds only trigger on an exact match, so a user who jumps past a
 * threshold (e.g. bulk warnings) does not re-trigger lower ones.
 */
function findEscalationThreshold(thresholds, totalWarnings) {
    return thresholds
        .filter(t => t.atWarnings === totalWarnings)
        .sort((a, b) => b.atWarnings - a.atWarnings)[0];
}
/**
 * Earliest creation time a warning may have and still count toward
 * escalation, or null when warnings never expire.
 */
function warningExpiryCutoff(warnExpiryDays, nowMs = Date.now()) {
    if (!warnExpiryDays || warnExpiryDays < 1)
        return null;
    return new Date(nowMs - warnExpiryDays * 86_400_000);
}
/**
 * After a warning is issued, check if any escalation thresholds are hit and
 * automatically apply the configured action (timeout / kick / ban).
 */
async function checkEscalation(client, guildId, userId, moderatorId) {
    try {
        const config = await (0, configuration_1.getGuildConfig)(guildId);
        if (!config.escalation.enabled || config.escalation.thresholds.length === 0) {
            return { triggered: false };
        }
        // Only active warnings count: revoked ones never do, expired ones not once an expiry is set.
        const totalWarnings = await (0, warnings_1.getTotalWarningCount)(guildId, userId, warningExpiryCutoff(config.escalation.warnExpiryDays));
        const threshold = findEscalationThreshold(config.escalation.thresholds, totalWarnings);
        if (!threshold)
            return { triggered: false };
        const guild = client.guilds.cache.get(guildId);
        if (!guild)
            return { triggered: false };
        let member = null;
        try {
            member = await guild.members.fetch(userId);
        }
        catch {
            // User may have left the guild
        }
        // A timeout or kick needs the member in the server; reporting it as applied
        // when they already left told moderators something that never happened.
        if (!member && threshold.action !== "ban")
            return { triggered: false };
        const expiryNote = config.escalation.warnExpiryDays ? ` in the last ${config.escalation.warnExpiryDays} day(s)` : "";
        const reason = `Automated escalation: reached ${totalWarnings} active warning(s)${expiryNote}.`;
        if (threshold.action === "timeout" && member) {
            const durationMs = (threshold.durationMinutes ?? 60) * 60 * 1000;
            await member.timeout(durationMs, (0, safeText_1.auditReason)(reason));
            await (0, moderationCases_1.createModerationCase)({ guildId, userId, moderatorId, action: "timeout", reason, details: `Auto-escalation at ${totalWarnings} warnings. Duration: ${threshold.durationMinutes ?? 60}m` });
            await (0, logging_1.sendGuildLog)(client, guildId, {
                title: "⚡ Auto-Escalation: Timeout",
                color: 0xFFA500,
                description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Duration:** ${threshold.durationMinutes ?? 60} minutes\n**Triggered at:** ${totalWarnings} warnings`,
            }, "modActions");
        }
        else if (threshold.action === "kick" && member) {
            await member.kick((0, safeText_1.auditReason)(reason));
            await (0, moderationCases_1.createModerationCase)({ guildId, userId, moderatorId, action: "kick", reason, details: `Auto-escalation at ${totalWarnings} warnings` });
            await (0, logging_1.sendGuildLog)(client, guildId, {
                title: "⚡ Auto-Escalation: Kick",
                color: 0xFF6B00,
                description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Triggered at:** ${totalWarnings} warnings`,
            }, "modActions");
        }
        else if (threshold.action === "ban") {
            await guild.bans.create(userId, { reason: (0, safeText_1.auditReason)(reason) });
            await (0, moderationCases_1.createModerationCase)({ guildId, userId, moderatorId, action: "ban", reason, details: `Auto-escalation at ${totalWarnings} warnings` });
            await (0, logging_1.sendGuildLog)(client, guildId, {
                title: "⚡ Auto-Escalation: Ban",
                color: 0xFF0000,
                description: `**User:** <@${userId}>\n**Reason:** ${reason}\n**Triggered at:** ${totalWarnings} warnings`,
            }, "modActions");
        }
        logger_1.logger.info(`Escalation triggered for user ${userId} in guild ${guildId}: ${threshold.action} at ${totalWarnings} warnings`);
        return { triggered: true, action: threshold.action, atWarnings: totalWarnings };
    }
    catch (err) {
        logger_1.logger.error(`Escalation check failed for user ${userId} in guild ${guildId}:`, err);
        return { triggered: false };
    }
}
