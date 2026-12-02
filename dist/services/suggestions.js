"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createSuggestion = createSuggestion;
exports.getSuggestion = getSuggestion;
exports.updateSuggestion = updateSuggestion;
exports.voteOnSuggestion = voteOnSuggestion;
exports.reviewSuggestion = reviewSuggestion;
exports.deleteSuggestion = deleteSuggestion;
exports.listSuggestionsForPicker = listSuggestionsForPicker;
const mongo_1 = require("../database/mongo");
const mongoSafe_1 = require("../utils/mongoSafe");
async function createSuggestion(guildId, authorId, content) {
    const id = crypto.randomUUID();
    const doc = await mongo_1.SuggestionModel.create({
        id,
        guildId,
        authorId,
        content,
        status: "pending",
    });
    return doc.toObject();
}
async function getSuggestion(guildId, id) {
    const doc = await mongo_1.SuggestionModel.findOne({ guildId, id });
    return doc ? doc.toObject() : null;
}
async function updateSuggestion(guildId, id, partial) {
    await mongo_1.SuggestionModel.updateOne({ guildId, id }, { $set: partial });
}
async function voteOnSuggestion(guildId, id, userId, vote) {
    // Keep a voter in exactly one collection without a read/modify/write race.
    const addField = vote === "up" ? "upvotes" : "downvotes";
    const removeField = vote === "up" ? "downvotes" : "upvotes";
    const updated = await mongo_1.SuggestionModel.findOneAndUpdate({ guildId, id, status: { $in: ["pending", "considered"] } }, { $pull: { [removeField]: userId }, $addToSet: { [addField]: userId } }, { returnDocument: "after" });
    return updated ? updated.toObject() : null;
}
/**
 * Move a suggestion to a reviewed status, but only if it is still open
 * (pending or under consideration), so two moderators can't both finalise it.
 */
async function reviewSuggestion(guildId, id, status, reviewerId, reason) {
    const updated = await mongo_1.SuggestionModel.findOneAndUpdate({ guildId, id, status: { $in: ["pending", "considered"] } }, { $set: { status, reviewedBy: reviewerId, reviewReason: reason, reviewedAt: new Date() } }, { returnDocument: "after" });
    return updated ? updated.toObject() : null;
}
async function deleteSuggestion(guildId, id) {
    await mongo_1.SuggestionModel.deleteOne({ guildId, id });
}
/**
 * Up to 25 recent suggestions for an autocomplete list, newest first,
 * optionally only those still open for review, filtered by typed text
 * (matched literally against the content or the start of the ID).
 */
async function listSuggestionsForPicker(guildId, openOnly, typed) {
    const query = typed.trim().slice(0, 50);
    const filter = { guildId };
    if (openOnly)
        filter.status = { $in: ["pending", "considered"] };
    if (query) {
        const literal = (0, mongoSafe_1.escapeRegex)(query);
        filter.$or = [{ content: { $regex: literal, $options: "i" } }, { id: { $regex: `^${literal}`, $options: "i" } }];
    }
    const docs = await mongo_1.SuggestionModel.find(filter).sort({ createdAt: -1 }).limit(25).select("id content status").lean();
    return docs.map(d => ({ id: String(d.id), content: String(d.content), status: String(d.status) }));
}
