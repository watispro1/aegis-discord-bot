"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.POLLS_SHOWN = exports.SUGGESTION_SEARCH_MAX = exports.SUGGESTION_SORT_LABELS = exports.SUGGESTION_SORTS = void 0;
exports.suggestionSearchText = suggestionSearchText;
exports.parseSuggestionSort = parseSuggestionSort;
exports.parseSuggestionQuery = parseSuggestionQuery;
exports.suggestionQueryString = suggestionQueryString;
exports.suggestionMatch = suggestionMatch;
exports.suggestionSortStage = suggestionSortStage;
exports.suggestionPipeline = suggestionPipeline;
exports.filterAndSortSuggestions = filterAndSortSuggestions;
exports.pollPercent = pollPercent;
exports.formatPollPercent = formatPollPercent;
exports.pollOptionViews = pollOptionViews;
exports.toPollRow = toPollRow;
exports.pollChannelIds = pollChannelIds;
exports.visiblePolls = visiblePolls;
exports.messageJumpUrl = messageJumpUrl;
exports.cancelConfirmed = cancelConfirmed;
/**
 * Pure helpers behind the Giveaways, Polls and Suggestions pages: query-string
 * parsing, the Mongo match and pipeline for the suggestion list, the matching
 * in-memory sort, and poll tallies with percentages. Kept free of Discord and
 * Mongo so they can be unit tested.
 */
const mongoSafe_1 = require("../../utils/mongoSafe");
const communityLogic_1 = require("../../services/communityLogic");
const moduleValidation_1 = require("./moduleValidation");
exports.SUGGESTION_SORTS = ["newest", "oldest", "up", "down"];
exports.SUGGESTION_SORT_LABELS = {
    newest: "Newest first", oldest: "Oldest first", up: "Most upvoted", down: "Most downvoted",
};
exports.SUGGESTION_SEARCH_MAX = 100;
/**
 * The search box value. Only a single string counts (a repeated `q` or a
 * bracketed object is ignored); control characters are dropped and the
 * result is trimmed and capped.
 */
function suggestionSearchText(raw) {
    if (typeof raw !== "string")
        return "";
    return raw.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, exports.SUGGESTION_SEARCH_MAX);
}
function parseSuggestionSort(raw) {
    return typeof raw === "string" && exports.SUGGESTION_SORTS.includes(raw) ? raw : "newest";
}
/** Everything the Suggestions page reads from its query string, validated. */
function parseSuggestionQuery(query) {
    const { filter, page } = (0, moduleValidation_1.parseSuggestionFilter)(query);
    return { filter, page, q: suggestionSearchText(query.q), sort: parseSuggestionSort(query.sort) };
}
/**
 * The query string for a link on the Suggestions page. Defaults are left out
 * so the plain page keeps its short URL.
 */
function suggestionQueryString(q, page = 1) {
    const params = new URLSearchParams();
    params.set("status", q.filter);
    if (q.q)
        params.set("q", q.q);
    if (q.sort !== "newest")
        params.set("sort", q.sort);
    if (page > 1)
        params.set("page", String(page));
    return `?${params.toString()}`;
}
const OPEN_STATUSES = ["pending", "considered"];
/**
 * The Mongo filter for one server's suggestions. The status comes from a fixed
 * list and the search text is regex-escaped, so nothing the visitor typed can
 * become an operator or a pattern.
 */
function suggestionMatch(guildId, filter, q) {
    const match = { guildId };
    if (filter === "open")
        match.status = { $in: OPEN_STATUSES };
    else if (filter !== "all")
        match.status = filter;
    const text = suggestionSearchText(q);
    if (text)
        match.content = { $regex: (0, mongoSafe_1.escapeRegex)(text), $options: "i" };
    return match;
}
/** Sort stage for each order. Ties fall back to newest first, then _id, so paging is stable. */
function suggestionSortStage(sort) {
    switch (sort) {
        case "oldest": return { createdAt: 1, _id: 1 };
        case "up": return { upCount: -1, createdAt: -1, _id: -1 };
        case "down": return { downCount: -1, createdAt: -1, _id: -1 };
        default: return { createdAt: -1, _id: -1 };
    }
}
/** Aggregation pipeline for one page of suggestions. Vote counts are the lengths of the voter arrays. */
function suggestionPipeline(match, sort, page, perPage) {
    const stages = [{ $match: match }];
    if (sort === "up" || sort === "down") {
        stages.push({ $addFields: {
                upCount: { $size: { $ifNull: ["$upvotes", []] } },
                downCount: { $size: { $ifNull: ["$downvotes", []] } },
            } });
    }
    stages.push({ $sort: suggestionSortStage(sort) }, { $skip: (Math.max(1, page) - 1) * perPage }, { $limit: perPage });
    return stages;
}
/** The in-memory equivalent of suggestionMatch + suggestionSortStage (tests and previews). */
function filterAndSortSuggestions(rows, q) {
    const text = suggestionSearchText(q.q).toLowerCase();
    const kept = rows.filter(s => (q.filter === "all" ? true : q.filter === "open" ? OPEN_STATUSES.includes(s.status) : s.status === q.filter)
        && (!text || s.content.toLowerCase().includes(text)));
    const newest = (a, b) => b.createdAt.getTime() - a.createdAt.getTime();
    const order = {
        newest,
        oldest: (a, b) => -newest(a, b),
        up: (a, b) => b.up - a.up || newest(a, b),
        down: (a, b) => b.down - a.down || newest(a, b),
    };
    return [...kept].sort(order[q.sort]);
}
/* Polls */
exports.POLLS_SHOWN = 25;
/** Share of all votes, rounded to a whole percent the same way the poll embed's bars are. */
function pollPercent(votes, total) {
    if (!Number.isFinite(votes) || !Number.isFinite(total) || total <= 0 || votes <= 0)
        return 0;
    return Math.min(100, Math.round((votes / total) * 100));
}
function formatPollPercent(percent) {
    return `${Math.max(0, Math.min(100, Math.round(percent)))}%`;
}
/** Vote counts and percentages per option from a stored poll's `votes` map. */
function pollOptionViews(options, votes) {
    const { counts, totalVotes, voters } = (0, communityLogic_1.tallyPoll)(votes ?? {}, options.length);
    return {
        options: options.map((label, i) => ({ label, votes: counts[i], percent: pollPercent(counts[i], totalVotes) })),
        totalVotes,
        voters,
    };
}
/** A stored poll document (as read with .lean()) shaped for the page. */
function toPollRow(d) {
    const options = Array.isArray(d.options) ? d.options.map(o => String(o)) : [];
    const tally = pollOptionViews(options, (d.votes && typeof d.votes === "object" ? d.votes : {}));
    return {
        messageId: String(d.messageId ?? ""),
        channelId: String(d.channelId ?? ""),
        creatorId: String(d.creatorId ?? ""),
        question: String(d.question ?? ""),
        ...tally,
        multiselect: d.multiselect === true,
        anonymous: d.anonymous === true,
        ended: d.ended === true,
        createdAt: new Date(d.createdAt ?? 0),
        endsAt: d.endsAt ? new Date(d.endsAt) : null,
    };
}
/**
 * Channels whose polls the viewer may see: ones Aegis can see and, when the
 * viewer's own access is known, ones the viewer can open too.
 */
function pollChannelIds(aegisChannelIds, hidden, viewerChannelIds) {
    return [...new Set(aegisChannelIds)].filter(id => !hidden.has(id) && (viewerChannelIds === null || viewerChannelIds.has(id)));
}
/** Drops polls posted outside the allowed channels. */
function visiblePolls(rows, allowedChannelIds) {
    const allowed = new Set(allowedChannelIds);
    return rows.filter(p => allowed.has(p.channelId));
}
/** Link to a message in Discord, or null when any ID is not a snowflake. */
function messageJumpUrl(guildId, channelId, messageId) {
    const ok = (id) => /^\d{17,20}$/.test(id);
    return ok(guildId) && ok(channelId) && ok(messageId) ? `https://discord.com/channels/${guildId}/${channelId}/${messageId}` : null;
}
/* Giveaways */
/** The Cancel form must carry its confirm tick; anything else is refused. */
function cancelConfirmed(body) {
    return body.confirm === "yes";
}
