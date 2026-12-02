"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.topFilter = topFilter;
exports.findTopStarboardEntries = findTopStarboardEntries;
exports.findTopStarboardAuthors = findTopStarboardAuthors;
exports.excerptToStore = excerptToStore;
exports.fillMissingExcerpts = fillMissingExcerpts;
const mongo_1 = require("../database/mongo");
const starboardTop_1 = require("./starboardTop");
/** The Mongo filter for a guild, period and optional author. */
function topFilter(guildId, q) {
    const filter = { guildId: String(guildId) };
    if (q.authorId)
        filter.authorId = String(q.authorId);
    const start = (0, starboardTop_1.periodStart)(q.period, q.now);
    if (start)
        filter.createdAt = { $gte: start };
    return filter;
}
function toEntry(doc) {
    return {
        sourceChannelId: String(doc.sourceChannelId ?? ""),
        sourceMessageId: String(doc.sourceMessageId ?? ""),
        authorId: String(doc.authorId ?? ""),
        starboardMessageId: String(doc.starboardMessageId ?? ""),
        starboardChannelId: typeof doc.starboardChannelId === "string" ? doc.starboardChannelId : null,
        starCount: Number(doc.starCount ?? 0),
        excerpt: typeof doc.excerpt === "string" ? doc.excerpt : null,
        createdAt: doc.createdAt ? new Date(doc.createdAt) : new Date(0),
    };
}
/**
 * Top entries by star count. Served by the { guildId, starCount, createdAt }
 * index (or the author variant), so Mongo reads at most `limit` matches in order.
 */
async function findTopStarboardEntries(guildId, q) {
    const limit = Math.max(1, Math.min(q.limit ?? starboardTop_1.STARBOARD_TOP_LIMIT, 25));
    const docs = await mongo_1.StarboardEntryModel.find(topFilter(guildId, q))
        .select("-_id sourceChannelId sourceMessageId authorId starboardMessageId starboardChannelId starCount excerpt createdAt")
        .sort({ starCount: -1, createdAt: 1 })
        .limit(limit)
        .lean();
    return docs.map(toEntry).sort(starboardTop_1.compareTopEntries);
}
/** Members with the most total stars in the period. */
async function findTopStarboardAuthors(guildId, q, limit = starboardTop_1.STARBOARD_TOP_AUTHORS) {
    const pipeline = [
        { $match: topFilter(guildId, q) },
        { $group: { _id: "$authorId", stars: { $sum: "$starCount" }, posts: { $sum: 1 } } },
        { $sort: { stars: -1, posts: -1, _id: 1 } },
        { $limit: limit },
    ];
    const rows = await mongo_1.StarboardEntryModel.aggregate(pipeline);
    return rows.map(r => ({ authorId: String(r._id), stars: Number(r.stars) || 0, posts: Number(r.posts) || 0 })).sort(starboardTop_1.compareAuthors);
}
/**
 * The excerpt to save for a look-up, or null to leave the entry alone. A
 * deleted message is saved as "" so later loads stop asking Discord for it.
 */
function excerptToStore(found) {
    if (found.kind === "text")
        return (0, starboardTop_1.storedExcerpt)(found.text);
    if (found.kind === "gone")
        return "";
    return null;
}
const saveExcerpt = (guildId, sourceMessageId, excerpt) => mongo_1.StarboardEntryModel.updateOne({ guildId: String(guildId), sourceMessageId }, { excerpt });
/**
 * Fills in excerpts for entries saved before excerpts were stored, using
 * `fetchText`. Found text, or "" for a deleted message, is saved so the next
 * look-up skips Discord; a hidden channel or failed request is left for later.
 */
async function fillMissingExcerpts(guildId, entries, fetchText, save = saveExcerpt) {
    await Promise.all(entries.map(async (e) => {
        if (e.excerpt !== null && e.excerpt !== undefined)
            return;
        const found = await fetchText(e.sourceChannelId, e.sourceMessageId).catch(() => ({ kind: "unknown" }));
        const excerpt = excerptToStore(found);
        if (excerpt === null)
            return;
        e.excerpt = excerpt;
        await save(guildId, e.sourceMessageId, excerpt).catch(() => null);
    }));
    return entries;
}
