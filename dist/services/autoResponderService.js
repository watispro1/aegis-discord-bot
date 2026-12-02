"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.forgetAutoResponders = forgetAutoResponders;
exports.addAutoResponder = addAutoResponder;
exports.removeAutoResponder = removeAutoResponder;
exports.setAutoResponderEnabled = setAutoResponderEnabled;
exports.autoResponderExists = autoResponderExists;
exports.getAutoResponders = getAutoResponders;
exports.processAutoResponders = processAutoResponders;
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const ttlCache_1 = require("../utils/ttlCache");
const configuration_1 = require("./configuration");
const safeText_1 = require("../utils/safeText");
/** Enabled responders per guild, read on every message. Add/remove invalidate. */
const responderCache = new ttlCache_1.TtlCache(30_000);
/** Drops the cached responders for one server, after its data is deleted. */
function forgetAutoResponders(guildId) {
    responderCache.delete(guildId);
}
async function loadActiveResponders(guildId) {
    const docs = await mongo_1.AutoResponderModel.find({ guildId, enabled: true })
        .select("-_id trigger response matchType")
        .limit(500)
        .lean();
    return docs.map((d) => ({
        trigger: String(d.trigger).toLowerCase(),
        response: String(d.response),
        matchType: d.matchType,
    }));
}
async function addAutoResponder(input) {
    try {
        responderCache.delete(input.guildId);
        const id = `ar-${crypto.randomUUID()}`;
        const doc = await mongo_1.AutoResponderModel.create({
            id,
            guildId: input.guildId,
            trigger: input.trigger.toLowerCase().trim(),
            response: input.response,
            matchType: input.matchType,
            createdBy: input.createdBy,
        });
        return doc.toObject();
    }
    catch (err) {
        logger_1.logger.error("Failed to add autoresponder:", err);
        return null;
    }
}
async function removeAutoResponder(guildId, id) {
    try {
        responderCache.delete(guildId);
        const res = await mongo_1.AutoResponderModel.deleteOne({ guildId, id });
        return res.deletedCount > 0;
    }
    catch {
        return false;
    }
}
/** Turns one responder on or off. False when it does not exist in this server. */
async function setAutoResponderEnabled(guildId, id, enabled) {
    try {
        responderCache.delete(guildId);
        const res = await mongo_1.AutoResponderModel.updateOne({ guildId, id }, { $set: { enabled } });
        return res.matchedCount > 0;
    }
    catch {
        return false;
    }
}
/** Whether the server already has a responder with this trigger and match type (triggers are stored lower-cased). */
async function autoResponderExists(guildId, trigger, matchType) {
    try {
        return (await mongo_1.AutoResponderModel.countDocuments({ guildId, trigger: trigger.toLowerCase().trim(), matchType })) > 0;
    }
    catch {
        return false;
    }
}
async function getAutoResponders(guildId) {
    try {
        const docs = await mongo_1.AutoResponderModel.find({ guildId }).sort({ createdAt: -1 }).limit(500);
        return docs.map(d => d.toObject());
    }
    catch {
        return [];
    }
}
async function processAutoResponders(message) {
    if (!message.guild || message.author.bot || !message.content)
        return false;
    try {
        const guildId = message.guild.id;
        // The server-wide switch (dashboard Autoresponders page); cached with the guild config.
        if ((await (0, configuration_1.getGuildConfig)(guildId)).autorespondersEnabled === false)
            return false;
        const responders = await responderCache.getOrLoad(guildId, () => loadActiveResponders(guildId));
        if (responders.length === 0)
            return false;
        const content = message.content.toLowerCase();
        for (const ar of responders) {
            const trigger = ar.trigger;
            let matched = false;
            if (ar.matchType === "exact" && content === trigger) {
                matched = true;
            }
            else if (ar.matchType === "startsWith" && content.startsWith(trigger)) {
                matched = true;
            }
            else if (ar.matchType === "contains" && content.includes(trigger)) {
                matched = true;
            }
            if (matched) {
                const formattedResponse = ar.response
                    .replace(/{user}/g, `<@${message.author.id}>`)
                    .replace(/{username}/g, message.author.username)
                    .replace(/{tag}/g, message.author.tag)
                    .replace(/{user_id}/g, message.author.id)
                    .replace(/{server}/g, message.guild.name)
                    .replace(/{server_id}/g, message.guild.id)
                    .replace(/{channel}/g, `<#${message.channelId}>`)
                    .replace(/{channel_id}/g, message.channelId)
                    .replace(/{member_count}/g, String(message.guild.memberCount));
                if ("send" in message.channel && typeof message.channel.send === "function") {
                    await message.channel.send({
                        content: (0, safeText_1.truncate)(formattedResponse, safeText_1.DISCORD_LIMITS.content),
                        allowedMentions: { parse: ["users"] },
                    }).catch(() => null);
                }
                return true;
            }
        }
        return false;
    }
    catch (err) {
        logger_1.logger.error("Error processing autoresponder:", err);
        return false;
    }
}
