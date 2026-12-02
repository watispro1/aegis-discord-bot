"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLogCategoryOn = void 0;
exports.sendGuildLog = sendGuildLog;
const discord_js_1 = require("discord.js");
const configuration_1 = require("./configuration");
const logger_1 = require("../utils/logger");
const channels_1 = require("../utils/channels");
const logCategories_1 = require("./logCategories");
Object.defineProperty(exports, "isLogCategoryOn", { enumerable: true, get: function () { return logCategories_1.isLogCategoryOn; } });
const logFormat_1 = require("./logFormat");
/** Posts an entry to the guild log. Resolves true when it was sent, false when logging is off, the channel is missing/hidden, or sending failed. */
async function sendGuildLog(client, guildId, embed, category, components, files) {
    try {
        const config = await (0, configuration_1.getGuildConfig)(guildId);
        if (!config.loggingEnabled || !config.loggingChannelId)
            return false;
        if (category && !(0, logCategories_1.isLogCategoryOn)(config.logCategories, category))
            return false;
        // A category may have its own channel (set on the dashboard); otherwise the main log channel.
        const channelId = (category && config.logChannels?.[category]) || config.loggingChannelId;
        const channel = await client.channels.fetch(channelId).catch(() => null);
        // Text, announcement and thread channels all take log entries.
        if (!channel || !(0, channels_1.isGuildPostChannel)(channel))
            return false;
        if ((0, channels_1.isObfuscatedChannel)(channel)) {
            logger_1.logger.warn(`Log channel ${channelId} in guild ${guildId} is hidden from Aegis (no View Channel); log entry skipped.`);
            return false;
        }
        const me = channel.guild.members.me;
        const plan = (0, logFormat_1.logAttachmentPlan)(embed.description ?? "", files?.length ?? 0, Boolean(me && channel.permissionsFor(me)?.has(discord_js_1.PermissionFlagsBits.AttachFiles)));
        const built = new discord_js_1.EmbedBuilder({
            ...embed,
            ...(files?.length ? { description: plan.description } : {}),
            timestamp: new Date().toISOString(),
        });
        await channel.send({
            embeds: [built],
            allowedMentions: { parse: [] },
            ...(components?.length ? { components } : {}),
            ...(plan.attach ? { files } : {}),
        });
        return true;
    }
    catch (error) {
        logger_1.logger.error(`Failed to send log to guild ${guildId}:`, error);
        return false;
    }
}
