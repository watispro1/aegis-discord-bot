"use strict";
/**
 * Starboard Service
 *
 * Handles all MongoDB interactions for the starboard:
 *  - Guild configuration (channel, emoji, threshold, ignored lists)
 *  - Tracking which messages have already been posted to the starboard
 *  - Building the Discord embed for a starred message
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.forgetStarboardConfig = forgetStarboardConfig;
exports.getStarboardConfig = getStarboardConfig;
exports.updateStarboardConfig = updateStarboardConfig;
exports.getStarboardEntry = getStarboardEntry;
exports.starboardEntryExists = starboardEntryExists;
exports.createStarboardEntry = createStarboardEntry;
exports.updateStarCount = updateStarCount;
exports.listStarboardEntries = listStarboardEntries;
exports.buildStarboardEmbed = buildStarboardEmbed;
exports.messageExcerpt = messageExcerpt;
exports.handleStarReaction = handleStarReaction;
exports.flaggedSourceUrls = flaggedSourceUrls;
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const communityLogic_1 = require("./communityLogic");
const ttlCache_1 = require("../utils/ttlCache");
const channels_1 = require("../utils/channels");
const softFail_1 = require("../utils/softFail");
const starboardTop_1 = require("./starboardTop");
const mediaSafety_1 = require("./mediaSafety");
const mediaSafetyRepost_1 = require("./mediaSafetyRepost");
// Config helpers
/** Read on every reaction in every channel, so cached; updateStarboardConfig refreshes it. */
const configCache = new ttlCache_1.TtlCache(60_000);
/** Drops the cached starboard settings for one server, after its data is deleted. */
function forgetStarboardConfig(guildId) {
    configCache.delete(guildId);
}
/** Fetch the starboard config for a guild, or the defaults if none is saved yet. */
async function getStarboardConfig(guildId) {
    return structuredClone(await configCache.getOrLoad(guildId, () => loadStarboardConfig(guildId)));
}
async function loadStarboardConfig(guildId) {
    const doc = await mongo_1.StarboardConfigModel.findOne({ guildId })
        .select("-_id guildId channelId emoji threshold selfStar ignoredChannels ignoredRoles enabled")
        .lean();
    if (doc)
        return doc;
    // Not persisted: a record is only saved once /starboard setup runs.
    return {
        guildId,
        channelId: null,
        emoji: "⭐",
        threshold: 3,
        selfStar: false,
        ignoredChannels: [],
        ignoredRoles: [],
        enabled: true,
    };
}
/** Upsert a partial update to a guild's starboard configuration. */
async function updateStarboardConfig(guildId, patch) {
    configCache.delete(guildId);
    const doc = await mongo_1.StarboardConfigModel.findOneAndUpdate({ guildId }, { ...patch, updatedAt: new Date() }, { upsert: true, returnDocument: "after" }).lean();
    configCache.delete(guildId);
    return doc;
}
// Entry helpers
/** Check if a message has already been posted to the starboard. */
async function getStarboardEntry(guildId, sourceMessageId) {
    return mongo_1.StarboardEntryModel.findOne({ guildId, sourceMessageId }).lean();
}
/** Whether a message has a starboard post, without loading the entry. */
async function starboardEntryExists(guildId, sourceMessageId) {
    return Boolean(await mongo_1.StarboardEntryModel.exists({ guildId, sourceMessageId }));
}
/** Create a new starboard entry after posting the embed. */
async function createStarboardEntry(data) {
    return mongo_1.StarboardEntryModel.create(data);
}
/** Update the star count on an existing entry. */
async function updateStarCount(guildId, sourceMessageId, starCount, excerpt) {
    return mongo_1.StarboardEntryModel.findOneAndUpdate({ guildId, sourceMessageId }, excerpt === undefined ? { starCount } : { starCount, excerpt }, { returnDocument: "after" }).lean();
}
/** Return the most recent N starboard entries for a guild (for /starboard list). */
async function listStarboardEntries(guildId, limit = 10) {
    return mongo_1.StarboardEntryModel.find({ guildId })
        .sort({ createdAt: -1 })
        .limit(limit)
        .lean();
}
// Embed builder
/**
 * Build the Discord embed posted to the starboard channel. With a guard mode,
 * media Discord flagged is left out and listed under "Hidden media" instead.
 */
function buildStarboardEmbed(message, starCount, emoji, guard = null) {
    const author = message.author;
    const channel = message.channel;
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0xffd700) // gold
        .setAuthor({
        name: author.tag,
        iconURL: author.displayAvatarURL({ size: 64 }),
    })
        .setTimestamp(message.createdAt)
        .setFooter({ text: `#${(0, channels_1.channelDisplayName)(channel)}  ·  ID: ${message.id}` });
    // Pick the image to show (first non-spoiler image attachment, else an embed
    // image/thumbnail), list other files as links, and fall back to the source
    // embed's text when the message itself has none (bot posts, link previews).
    const guarded = (0, mediaSafetyRepost_1.guardStarboardMedia)([...message.attachments.values()].map((a) => ({
        url: a.url,
        name: a.name,
        contentType: a.contentType,
        spoiler: a.spoiler,
        reasons: (0, mediaSafety_1.attachmentFlagReasons)(a),
    })), message.embeds.map((e) => ({
        title: e.title,
        description: e.description,
        url: e.url,
        imageUrl: e.image?.url ?? null,
        thumbnailUrl: e.thumbnail?.url ?? null,
        reasons: (0, mediaSafety_1.embedFlagReasons)(e),
    })), guard);
    const media = (0, communityLogic_1.pickStarboardMedia)(message.content, guarded.attachments, guarded.embeds);
    const text = (message.content || media.fallbackText || "").slice(0, 4096);
    if (text)
        embed.setDescription(text);
    if (media.imageUrl)
        embed.setImage(media.imageUrl);
    if (media.extraFiles.length) {
        const links = [];
        let used = 0;
        for (const f of media.extraFiles) {
            const line = `[${f.name.replace(/[[\]]/g, "")}](${f.url})`;
            if (used + line.length + 1 > 1000) {
                links.push(`…and ${media.extraFiles.length - links.length} more`);
                break;
            }
            links.push(line);
            used += line.length + 1;
        }
        embed.addFields({ name: "📎 Attachments", value: links.join("\n"), inline: false });
    }
    if (guarded.notes.length) {
        embed.addFields({ name: mediaSafetyRepost_1.HIDDEN_MEDIA_FIELD, value: (0, mediaSafetyRepost_1.hiddenMediaFieldValue)(guarded.notes), inline: false });
    }
    const content = `${emoji} **${starCount}** — <#${message.channelId}> [Jump to message](${message.url})`;
    return { content, embeds: [embed] };
}
/** The text /starboard top shows for a message: its content, else its first embed's text. */
function messageExcerpt(message) {
    const embed = message.embeds[0];
    return (0, starboardTop_1.storedExcerpt)(message.content || embed?.description || embed?.title || "");
}
// Reaction logic
/**
 * Runs on every reaction add or remove. `message` must already be fetched
 * (not partial).
 */
async function handleStarReaction(message, guildId, config, starboardChannel, guard = null) {
    if (!config.channelId || !config.enabled)
        return null;
    const reaction = message.reactions.cache.find((r) => r.emoji.name === config.emoji || r.emoji.toString() === config.emoji);
    const rawCount = reaction ? reaction.count : 0;
    // The author's own star never counts (toward the threshold or the shown
    // total) unless self-starring is enabled.
    let authorReacted = false;
    if (!config.selfStar && reaction) {
        const reactors = await reaction.users.fetch().catch(() => null);
        authorReacted = Boolean(reactors?.has(message.author.id));
    }
    const count = (0, communityLogic_1.effectiveStarCount)(rawCount, authorReacted, config.selfStar);
    const existing = await getStarboardEntry(guildId, message.id);
    if (!existing && count < config.threshold)
        return null;
    if (existing) {
        // Keep an already-posted entry's count accurate, even if it drops below the threshold.
        const starboardMsg = await starboardChannel.messages
            .fetch(existing.starboardMessageId)
            .catch(() => null);
        if (starboardMsg) {
            const built = buildStarboardEmbed(message, count, config.emoji, guard);
            // Media flagged since the post was made comes off it with this edit.
            const flagged = guard ? flaggedSourceUrls(message) : [];
            const reEmbed = flagged.length > 0 && (0, mediaSafetyRepost_1.repostShowsMedia)(starboardMsg.embeds.map((e) => e.data), flagged);
            await starboardMsg.edit(reEmbed ? { content: built.content, embeds: built.embeds } : { content: built.content }).catch(() => null);
        }
        await updateStarCount(guildId, message.id, count, existing.excerpt ? undefined : messageExcerpt(message));
        return null;
    }
    else {
        const { content, embeds } = buildStarboardEmbed(message, count, config.emoji, guard);
        const posted = await starboardChannel.send({ content, embeds }).catch((0, softFail_1.softFail)(`Starboard post in guild ${guildId}`));
        if (!posted)
            return null;
        await createStarboardEntry({
            guildId,
            sourceChannelId: message.channelId,
            sourceMessageId: message.id,
            authorId: message.author.id,
            starboardMessageId: posted.id,
            starboardChannelId: starboardChannel.id,
            starCount: count,
            excerpt: messageExcerpt(message),
        });
        return posted;
    }
}
/** URLs of the flagged attachments and embed media on a message. */
function flaggedSourceUrls(message) {
    const urls = [];
    for (const a of message.attachments.values())
        if ((0, mediaSafety_1.attachmentFlagReasons)(a).length)
            urls.push(a.url);
    for (const e of message.embeds)
        if ((0, mediaSafety_1.embedFlagReasons)(e).length)
            urls.push(e.image?.url, e.thumbnail?.url);
    return urls.filter((u) => typeof u === "string" && u.length > 0);
}
