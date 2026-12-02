"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.getGuildActivitySummary = getGuildActivitySummary;
const mongo_1 = require("../database/mongo");
async function getGuildActivitySummary(guildId, timeframeDays = 7) {
    const since = new Date(Date.now() - timeframeDays * 24 * 60 * 60 * 1000);
    const [totalWarnings, totalCases, openTickets, closedTickets, totalSuggestions, approvedSuggestions, totalAutoResponders, casesAggregate,] = await Promise.all([
        mongo_1.WarningModel.countDocuments({ guildId, createdAt: { $gte: since } }),
        mongo_1.ModerationCaseModel.countDocuments({ guildId, createdAt: { $gte: since } }),
        mongo_1.TicketModel.countDocuments({ guildId, status: "open" }),
        mongo_1.TicketModel.countDocuments({ guildId, status: "closed", closedAt: { $gte: since } }),
        mongo_1.SuggestionModel.countDocuments({ guildId, createdAt: { $gte: since } }),
        mongo_1.SuggestionModel.countDocuments({ guildId, status: "approved", createdAt: { $gte: since } }),
        mongo_1.AutoResponderModel.countDocuments({ guildId, enabled: true }),
        mongo_1.ModerationCaseModel.aggregate([
            { $match: { guildId, createdAt: { $gte: since } } },
            { $group: { _id: "$action", count: { $sum: 1 } } },
        ]),
    ]);
    const recentCases = casesAggregate.map(item => ({
        action: String(item._id),
        count: Number(item.count),
    }));
    return {
        guildId,
        totalWarnings,
        totalCases,
        openTickets,
        closedTickets,
        totalSuggestions,
        approvedSuggestions,
        totalAutoResponders,
        recentCases,
    };
}
