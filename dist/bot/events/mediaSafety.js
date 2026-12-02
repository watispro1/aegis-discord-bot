"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.onMediaUpdate = onMediaUpdate;
exports.registerMediaSafetyEvents = registerMediaSafetyEvents;
/**
 * Late content-scanning flags. Discord can flag media after a message is
 * sent, in a MessageUpdate. When that happens to a message Aegis already put
 * on the starboard, or to a starboard post itself, the media comes off the
 * post. This is not an edit log: uncached updates are never logged here, and
 * an uncached message is only fetched when it has a starboard post.
 */
const discord_js_1 = require("discord.js");
const starboard_1 = require("../../services/starboard");
const mediaSafety_1 = require("../../services/mediaSafety");
const starboardMediaGuard_1 = require("../../services/starboardMediaGuard");
const channels_1 = require("../../utils/channels");
const logger_1 = require("../../utils/logger");
const keyedQueue_1 = require("../../utils/keyedQueue");
/** A post Aegis made in the starboard channel that Discord has now flagged. */
async function onOwnPost(message) {
    if (!message.guildId || !(0, mediaSafety_1.summarizeFlaggedMedia)(message).flagged)
        return;
    const config = await (0, starboard_1.getStarboardConfig)(message.guildId);
    if (!config.channelId || message.channelId !== config.channelId)
        return;
    if (!(await (0, starboardMediaGuard_1.starboardGuardMode)(message.guildId, message.channel)))
        return;
    const result = await (0, starboardMediaGuard_1.cleanFlaggedOwnPost)(message);
    if (result !== "unchanged")
        logger_1.logger.info(`Media safety: starboard post ${message.id} in ${message.guildId} was flagged by Discord (${result}).`);
}
async function onMediaUpdate(client, newMessage) {
    const guildId = newMessage.guildId;
    if (!guildId)
        return;
    if (!newMessage.partial && newMessage.author?.id && newMessage.author.id === client.user?.id) {
        await onOwnPost(newMessage);
        return;
    }
    let message;
    if (newMessage.partial) {
        // Only worth a fetch when this message has a starboard post to clean.
        if (!(await (0, starboard_1.starboardEntryExists)(guildId, newMessage.id)))
            return;
        const fetched = await newMessage.fetch().catch(() => null);
        if (!fetched)
            return;
        message = fetched;
    }
    else {
        message = newMessage;
    }
    if (!(0, mediaSafety_1.summarizeFlaggedMedia)(message).flagged)
        return;
    const entry = await (0, starboard_1.getStarboardEntry)(guildId, message.id);
    if (!entry?.starboardMessageId)
        return;
    const config = await (0, starboard_1.getStarboardConfig)(guildId);
    const channelId = entry.starboardChannelId ?? config.channelId;
    const guild = client.guilds.cache.get(guildId);
    const channel = channelId ? guild?.channels.cache.get(channelId) : null;
    if (!channel || !channel.isTextBased() || (0, channels_1.isObfuscatedChannel)(channel))
        return;
    const mode = await (0, starboardMediaGuard_1.starboardGuardMode)(guildId, channel);
    if (!mode)
        return;
    const post = await channel.messages.fetch(entry.starboardMessageId).catch(() => null);
    if (!post)
        return;
    const result = await (0, starboardMediaGuard_1.cleanStarboardRepost)(message, post, entry.starCount ?? 0, config.emoji, mode);
    if (result !== "unchanged")
        logger_1.logger.info(`Media safety: starboard post for ${message.id} in ${guildId} cleaned after a late flag (${result}).`);
}
function registerMediaSafetyEvents(client) {
    client.on(discord_js_1.Events.MessageUpdate, (_old, newMessage) => {
        // Same queue as star reactions, so a reaction and a flag never edit the post at once.
        (0, keyedQueue_1.serializeByKey)(newMessage.id, () => onMediaUpdate(client, newMessage)).catch((err) => logger_1.logger.warn("Media safety update handler failed:", err));
    });
}
