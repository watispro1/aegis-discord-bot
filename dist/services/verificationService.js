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
exports.captchaStore = void 0;
exports.getVerificationConfig = getVerificationConfig;
exports.setKickUnverifiedMinutes = setKickUnverifiedMinutes;
exports.updateVerificationSettings = updateVerificationSettings;
exports.scheduleUnverifiedKick = scheduleUnverifiedKick;
exports.clearUnverifiedKick = clearUnverifiedKick;
exports.runVerifyKick = runVerifyKick;
exports.setupVerification = setupVerification;
exports.processVerification = processVerification;
const deletedMessages_1 = require("./deletedMessages");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const logging_1 = require("./logging");
const scheduler_1 = require("./scheduler");
const verificationLogic_1 = require("./verificationLogic");
/** Issued math captchas, keyed by guild + user. Answers never leave the process. */
exports.captchaStore = new verificationLogic_1.CaptchaStore();
async function getVerificationConfig(guildId) {
    const doc = await mongo_1.VerificationModel.findOne({ guildId });
    if (!doc)
        return null;
    return {
        guildId: doc.guildId,
        enabled: doc.enabled,
        verifiedRoleId: doc.verifiedRoleId,
        type: doc.type,
        channelId: doc.channelId ?? null,
        messageId: doc.messageId ?? null,
        kickUnverifiedMinutes: (0, verificationLogic_1.normalizeKickMinutes)(doc.kickUnverifiedMinutes ?? 0),
    };
}
/** Change the unverified auto-kick delay without re-posting the panel. Returns false if not set up. */
async function setKickUnverifiedMinutes(guildId, minutes) {
    const res = await mongo_1.VerificationModel.updateOne({ guildId }, { $set: { kickUnverifiedMinutes: (0, verificationLogic_1.normalizeKickMinutes)(minutes) } });
    return res.matchedCount > 0;
}
/**
 * Change stored verification settings without re-posting the panel (used by
 * the web dashboard). Returns false when verification was never set up with
 * /verify setup, since there is no panel for members to click yet.
 */
async function updateVerificationSettings(guildId, patch) {
    const update = {};
    if (typeof patch.enabled === "boolean")
        update.enabled = patch.enabled;
    if (typeof patch.verifiedRoleId === "string" && /^\d{17,20}$/.test(patch.verifiedRoleId))
        update.verifiedRoleId = patch.verifiedRoleId;
    if (patch.type === "button" || patch.type === "captcha")
        update.type = patch.type;
    if (patch.kickUnverifiedMinutes !== undefined)
        update.kickUnverifiedMinutes = (0, verificationLogic_1.normalizeKickMinutes)(patch.kickUnverifiedMinutes);
    if (Object.keys(update).length === 0)
        return false;
    const res = await mongo_1.VerificationModel.updateOne({ guildId }, { $set: update });
    return res.matchedCount > 0;
}
/**
 * On join: if verification is on with an auto-kick delay, persist a `verify_kick` task
 * so the check survives restarts. The task re-checks state before kicking.
 */
async function scheduleUnverifiedKick(client, member) {
    if (member.user.bot)
        return;
    const config = await getVerificationConfig(member.guild.id);
    if (!config?.enabled || config.kickUnverifiedMinutes <= 0)
        return;
    const at = new Date(Date.now() + config.kickUnverifiedMinutes * 60_000);
    const task = await (0, scheduler_1.createTask)(member.guild.id, config.channelId ?? member.guild.id, member.id, "verify_kick", (0, verificationLogic_1.encodeVerifyKick)({ userId: member.id }), at);
    const { scheduleTask } = await Promise.resolve().then(() => __importStar(require("./schedulerRunner")));
    scheduleTask(client, task);
}
/** Drop a member's pending auto-kick (after they verify or leave). */
async function clearUnverifiedKick(guildId, userId) {
    const ids = await (0, scheduler_1.deleteTasksForCreatorInGuild)(guildId, userId, "verify_kick");
    if (!ids.length)
        return;
    const { cancelTask } = await Promise.resolve().then(() => __importStar(require("./schedulerRunner")));
    for (const id of ids)
        cancelTask(id);
}
/** Scheduler handler for `verify_kick`. Kicks only if verification is still on and the member is unverified. */
async function runVerifyKick(client, task) {
    const payload = (0, verificationLogic_1.decodeVerifyKick)(task.payload);
    if (!payload)
        return;
    const config = await getVerificationConfig(task.guildId);
    if (!config?.enabled || config.kickUnverifiedMinutes <= 0)
        return;
    const guild = client.guilds.cache.get(task.guildId) ?? await client.guilds.fetch(task.guildId).catch(() => null);
    if (!guild)
        return;
    const member = await guild.members.fetch(payload.userId).catch(() => null);
    if (!member || member.roles.cache.has(config.verifiedRoleId))
        return;
    if (!member.kickable) {
        logger_1.logger.warn(`Verification auto-kick: cannot kick ${member.id} in ${guild.id} (role order or permissions).`);
        return;
    }
    await member.kick(`Unverified after ${config.kickUnverifiedMinutes} minutes`);
    await (0, logging_1.sendGuildLog)(client, guild.id, {
        title: "👢 Member Kicked (Verification Timeout)",
        color: 0xE74C3C,
        description: `${member.user.tag} (<@${member.id}>) was kicked for failing to verify within ${config.kickUnverifiedMinutes} minutes.`,
    }, "modActions");
}
async function setupVerification(guild, channel, verifiedRoleId, type = "button", title = "🛡️ Server Verification Required", description = "Click the button below to verify your account and gain access to the rest of the server.", kickUnverifiedMinutes = 0) {
    kickUnverifiedMinutes = (0, verificationLogic_1.normalizeKickMinutes)(kickUnverifiedMinutes);
    try {
        // Purge previous verification panel messages in this channel to prevent duplicates
        const fetchedMsgs = await channel.messages.fetch({ limit: 50 }).catch(() => null);
        if (fetchedMsgs) {
            const oldPanels = fetchedMsgs.filter((m) => m.author.id === guild.client.user?.id &&
                m.components.some((row) => "components" in row && row.components.some((c) => "customId" in c && c.customId === "verify_start")));
            for (const [, msg] of oldPanels) {
                (0, deletedMessages_1.markMessageDeletedByBot)(msg.id);
                await msg.delete().catch(() => null);
            }
        }
        const embed = new discord_js_1.EmbedBuilder()
            .setTitle(title)
            .setColor(0x2ECC71)
            .setDescription(description)
            .setFooter({ text: "Aegis Anti-Raid & Verification System" });
        const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
            .setCustomId("verify_start")
            .setLabel(type === "captcha" ? "Verify with CAPTCHA" : "Verify Account")
            .setStyle(discord_js_1.ButtonStyle.Success)
            .setEmoji("✅"));
        const msg = await channel.send({ embeds: [embed], components: [row] });
        const config = await mongo_1.VerificationModel.findOneAndUpdate({ guildId: guild.id }, {
            $set: {
                enabled: true,
                verifiedRoleId,
                type,
                channelId: channel.id,
                messageId: msg.id,
                kickUnverifiedMinutes,
            },
        }, { upsert: true, returnDocument: "after" });
        await (0, logging_1.sendGuildLog)(guild.client, guild.id, {
            title: "🛡️ Verification System Configured",
            color: 0x2ECC71,
            description: `Verification panel posted in <#${channel.id}>.\n**Verified Role:** <@&${verifiedRoleId}>\n**Type:** ${type}`,
        }, "modActions");
        return {
            guildId: config.guildId,
            enabled: config.enabled,
            verifiedRoleId: config.verifiedRoleId,
            type: config.type,
            channelId: config.channelId ?? null,
            messageId: config.messageId ?? null,
            kickUnverifiedMinutes: config.kickUnverifiedMinutes ?? 0,
        };
    }
    catch (err) {
        logger_1.logger.error("Failed to setup verification:", err);
        return null;
    }
}
async function processVerification(guild, member) {
    try {
        const config = await getVerificationConfig(guild.id);
        if (!config || !config.enabled) {
            return { success: false, message: "Verification system is not enabled on this server." };
        }
        if (member.roles.cache.has(config.verifiedRoleId)) {
            return { success: true, message: "You are already verified!" };
        }
        const role = guild.roles.cache.get(config.verifiedRoleId) ?? await guild.roles.fetch(config.verifiedRoleId).catch(() => null);
        if (!role) {
            return { success: false, message: "Configured verified role no longer exists." };
        }
        await member.roles.add(role, "Completed server verification");
        await clearUnverifiedKick(guild.id, member.id).catch(() => null);
        await (0, logging_1.sendGuildLog)(guild.client, guild.id, {
            title: "✅ Member Verified",
            color: 0x2ECC71,
            description: `${member.user.tag} (<@${member.user.id}>) completed server verification.`,
        }, "modActions");
        return { success: true, message: `Verification successful! You have been granted the **${role.name}** role.` };
    }
    catch (err) {
        logger_1.logger.error("Failed to process verification:", err);
        return { success: false, message: "An error occurred while granting the verified role." };
    }
}
