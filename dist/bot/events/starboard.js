"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.serializeByKey = void 0;
exports.registerStarboardEvents = registerStarboardEvents;
/**
 * Starboard reaction listener.
 *
 * Needs the GuildMessageReactions intent, plus the Message, Channel and
 * Reaction partials so reactions on messages sent before the bot started (not
 * in the cache) are still delivered.
 */
const discord_js_1 = require("discord.js");
const starboard_1 = require("../../services/starboard");
const communityLogic_1 = require("../../services/communityLogic");
const logger_1 = require("../../utils/logger");
const channels_1 = require("../../utils/channels");
const keyedQueue_1 = require("../../utils/keyedQueue");
Object.defineProperty(exports, "serializeByKey", { enumerable: true, get: function () { return keyedQueue_1.serializeByKey; } });
const starboardMediaGuard_1 = require("../../services/starboardMediaGuard");
const mediaSafety_1 = require("./mediaSafety");
async function onStarReaction(reaction) {
    // A removed reaction whose count reached zero can no longer be fetched; the
    // message still can, and its count must still be updated on the starboard.
    if (reaction.partial)
        await reaction.fetch().catch(() => null);
    const message = reaction.message.partial
        ? await reaction.message.fetch().catch(() => null)
        : reaction.message;
    if (!message || !message.guild)
        return;
    const guildId = message.guild.id;
    const config = await (0, starboard_1.getStarboardConfig)(guildId);
    if (!config.enabled || !config.channelId)
        return;
    if (!(0, communityLogic_1.starEmojiMatches)(config.emoji, reaction.emoji.name, reaction.emoji.toString()))
        return;
    if (!message.author || message.author.bot)
        return;
    if (config.ignoredChannels.includes(message.channelId))
        return;
    if (config.ignoredRoles.length) {
        const member = await message.guild.members.fetch(message.author.id).catch(() => null);
        if (member?.roles.cache.some((r) => config.ignoredRoles.includes(r.id)))
            return;
    }
    const starboardChannel = message.guild.channels.cache.get(config.channelId);
    if (!starboardChannel || !starboardChannel.isTextBased() || (0, channels_1.isObfuscatedChannel)(starboardChannel))
        return;
    const guard = await (0, starboardMediaGuard_1.starboardGuardMode)(guildId, starboardChannel);
    const posted = await (0, starboard_1.handleStarReaction)(message, guildId, config, starboardChannel, guard);
    // Discord may already have flagged the image on the post Aegis just made.
    if (posted && guard)
        await (0, starboardMediaGuard_1.cleanFlaggedOwnPost)(posted);
}
function listener(reaction) {
    (0, keyedQueue_1.serializeByKey)(reaction.message.id, () => onStarReaction(reaction)).catch((err) => logger_1.logger.error("Starboard reaction handler failed:", err));
}
function registerStarboardEvents(client) {
    client.on(discord_js_1.Events.MessageReactionAdd, listener);
    client.on(discord_js_1.Events.MessageReactionRemove, listener);
    (0, mediaSafety_1.registerMediaSafetyEvents)(client);
}
