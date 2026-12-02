"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUGGESTION_LIST_MAX = exports.SUGGESTION_LIST_STATUSES = void 0;
exports.suggestionListFilter = suggestionListFilter;
exports.suggestionListLine = suggestionListLine;
exports.findSuggestions = findSuggestions;
/** /suggest list: the server's suggestions by status, newest first, with votes and jump links. */
const mongo_1 = require("../../database/mongo");
const suggestionReview_1 = require("../../services/suggestionReview");
const inputChecks_1 = require("./inputChecks");
exports.SUGGESTION_LIST_STATUSES = ["open", "pending", "considered", "approved", "rejected", "all"];
exports.SUGGESTION_LIST_MAX = 100;
/** The Mongo filter for a status choice: "open" is pending + under consideration. Pure. */
function suggestionListFilter(guildId, status) {
    const s = exports.SUGGESTION_LIST_STATUSES.includes(status ?? "") ? status : "open";
    if (s === "all")
        return { guildId };
    if (s === "open")
        return { guildId, status: { $in: ["pending", "considered"] } };
    return { guildId, status: s };
}
/** One list line: title (first line), status, votes, author, age and a jump link. Pure. */
function suggestionListLine(s, guildId) {
    const first = s.content.split("\n").find(l => l.trim())?.replace(/\*\*/g, "").trim() ?? "(empty)";
    const title = first.length > 80 ? `${first.slice(0, 79)}…` : first;
    const ts = Math.floor(new Date(s.createdAt).getTime() / 1000);
    const jump = s.channelId && s.messageId ? ` · [Jump](${(0, inputChecks_1.messageLink)(guildId, s.channelId, s.messageId)})` : "";
    return `**${title}**\n${suggestionReview_1.STATUS_LABELS[s.status] ?? s.status} · 👍 ${s.upvotes.length} 👎 ${s.downvotes.length} · <@${s.authorId}> · <t:${ts}:R>${jump} · \`${s.id}\``;
}
async function findSuggestions(guildId, status) {
    const docs = await mongo_1.SuggestionModel.find(suggestionListFilter(guildId, status))
        .sort({ createdAt: -1 }).limit(exports.SUGGESTION_LIST_MAX)
        .select("id authorId content status upvotes downvotes channelId messageId createdAt").lean();
    return docs.map(d => ({
        id: String(d.id), authorId: String(d.authorId), content: String(d.content), status: String(d.status),
        upvotes: d.upvotes ?? [], downvotes: d.downvotes ?? [], channelId: d.channelId ?? null, messageId: d.messageId ?? null, createdAt: d.createdAt,
    }));
}
