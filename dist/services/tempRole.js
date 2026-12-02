"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.listTempRoles = listTempRoles;
exports.findTempRole = findTempRole;
exports.clearTempRole = clearTempRole;
exports.scheduleTempRoleRemoval = scheduleTempRoleRemoval;
exports.performTempRoleRemoval = performTempRoleRemoval;
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const tempRoleLogic_1 = require("./tempRoleLogic");
const logging_1 = require("./logging");
const logger_1 = require("../utils/logger");
const safeText_1 = require("../utils/safeText");
const duration_1 = require("../utils/duration");
function toPending(task) {
    const payload = (0, tempRoleLogic_1.decodeTempRole)(task.payload);
    return payload ? { taskId: task.id, userId: task.creatorId, executeAt: task.executeAt, payload } : null;
}
/** Pending temporary roles in a guild, soonest first; only one member's when userId is given. */
async function listTempRoles(guildId, userId) {
    const tasks = await (0, scheduler_1.getTasksForGuild)(guildId, userId, ["temprole_remove"]);
    return tasks.map(toPending).filter((p) => p !== null);
}
/** The latest pending removal of one role from one member, or null. */
async function findTempRole(guildId, userId, roleId) {
    const matches = (await listTempRoles(guildId, userId)).filter(p => p.payload.roleId === roleId);
    return matches.length ? matches[matches.length - 1] : null;
}
/** Cancel every pending removal of one role from one member. Returns how many were cancelled. */
async function clearTempRole(guildId, userId, roleId) {
    const matches = (await listTempRoles(guildId, userId)).filter(p => p.payload.roleId === roleId);
    let cleared = 0;
    for (const m of matches) {
        (0, schedulerRunner_1.cancelTask)(m.taskId);
        if (await (0, scheduler_1.deleteTask)(guildId, m.taskId))
            cleared++;
    }
    return cleared;
}
async function scheduleTempRoleRemoval(client, input) {
    const task = await (0, scheduler_1.createTask)(input.guildId, input.channelId, input.userId, "temprole_remove", (0, tempRoleLogic_1.encodeTempRole)(input.payload), input.executeAt);
    (0, schedulerRunner_1.scheduleTask)(client, task);
}
/**
 * Take an expired temporary role off. Throws only when the guild is not
 * available or Discord refuses the edit, so the scheduler's retry path runs.
 */
async function performTempRoleRemoval(client, task) {
    const payload = (0, tempRoleLogic_1.decodeTempRole)(task.payload);
    if (!payload) {
        logger_1.logger.warn(`Task ${task.id}: unreadable temporary role payload; removing task.`);
        return;
    }
    const guild = client.guilds.cache.get(task.guildId);
    const role = guild ? guild.roles.cache.get(payload.roleId) ?? await guild.roles.fetch(payload.roleId).catch(() => null) : null;
    let member = null;
    if (guild && role) {
        try {
            member = await guild.members.fetch({ user: task.creatorId, force: true });
        }
        catch (err) {
            // Only "Unknown Member" means they left; anything else is retried.
            if (!(0, tempRoleLogic_1.isUnknownMemberError)(err))
                throw err;
        }
    }
    // A cold cache can leave members.me empty; fetch it so the hierarchy check isn't read as 0.
    const me = guild ? guild.members.me ?? await guild.members.fetchMe() : null;
    const botTop = me?.roles.highest.position ?? 0;
    const decision = (0, tempRoleLogic_1.decideTempRoleExpiry)({
        guildAvailable: Boolean(guild),
        roleExists: Boolean(role),
        memberFound: member !== null,
        memberHasRole: Boolean(member?.roles.cache.has(payload.roleId)),
        roleBelowBot: role ? role.position < botTop : false,
    });
    if (decision === "retry")
        throw new Error(`Guild ${task.guildId} is not available for temporary role removal.`);
    if (decision === "skip-role-deleted" || decision === "skip-member-left" || decision === "skip-not-present") {
        logger_1.logger.debug(`Task ${task.id}: temporary role ${payload.roleId} for ${task.creatorId} not removed (${decision}).`);
        return;
    }
    if (decision === "skip-unmanageable") {
        await (0, logging_1.sendGuildLog)(client, task.guildId, {
            title: "⚠️ Temporary Role Not Removed",
            color: 0xFEE75C,
            description: `**User:** <@${task.creatorId}>\n**Role:** <@&${payload.roleId}>\nThe role is now at or above my highest role, so I couldn't take it off. Remove it by hand.`,
        }, "modActions").catch(err => logger_1.logger.warn(`Task ${task.id}: temprole warning log failed`, err));
        return;
    }
    await member.roles.remove(payload.roleId, (0, safeText_1.auditReason)(`Temporary role expired${payload.caseId ? ` (case ${payload.caseId})` : ""} | Given by ${payload.moderatorTag}`));
    await (0, logging_1.sendGuildLog)(client, task.guildId, {
        title: "⏲️ Temporary Role Expired",
        color: 0x57F287,
        description: `**User:** ${member.user.tag} (<@${task.creatorId}>)\n**Role:** <@&${payload.roleId}>\n**Length:** ${(0, duration_1.formatDurationLong)(payload.durationSeconds)}\n**Given by:** ${payload.moderatorTag}${payload.caseId ? `\n**Case:** \`${payload.caseId}\`` : ""}`,
    }, "modActions").catch(err => logger_1.logger.warn(`Task ${task.id}: temprole expiry log failed`, err));
}
