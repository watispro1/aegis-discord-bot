"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isHistoryPeriod = exports.HISTORY_PERIODS = exports.isHistoryGroup = exports.HISTORY_GROUPS = exports.HISTORY_PAGE_SIZE = void 0;
exports.periodSince = periodSince;
exports.summarizeHistory = summarizeHistory;
exports.HISTORY_PAGE_SIZE = 10;
exports.HISTORY_GROUPS = {
    all: { label: "Everything", types: null },
    earnings: { label: "Daily, weekly, work and interest", types: ["daily", "weekly", "work", "interest"] },
    transfers: { label: "Payments sent and received", types: ["pay_in", "pay_out"] },
    gambling: { label: "Gambling", types: ["gamble"] },
    shop: { label: "Shop: bought, sold, used, refunds", types: ["buy", "sell", "use", "refund"] },
    bank: { label: "Bank deposits and withdrawals", types: ["deposit", "withdraw"] },
    crime: { label: "Crime and robbery", types: ["crime", "crime_fine", "rob", "robbed", "rob_fine"] },
    staff: { label: "Staff changes", types: ["admin_give", "admin_take", "admin_reset"] },
};
const isHistoryGroup = (v) => typeof v === "string" && Object.hasOwn(exports.HISTORY_GROUPS, v);
exports.isHistoryGroup = isHistoryGroup;
exports.HISTORY_PERIODS = {
    day: { label: "Last 24 hours", days: 1 },
    week: { label: "Last 7 days", days: 7 },
    month: { label: "Last 30 days", days: 30 },
    all: { label: "Everything kept (90 days)", days: null },
};
const isHistoryPeriod = (v) => typeof v === "string" && Object.hasOwn(exports.HISTORY_PERIODS, v);
exports.isHistoryPeriod = isHistoryPeriod;
/** When a period starts, or undefined for everything kept. */
function periodSince(period, now) {
    const days = exports.HISTORY_PERIODS[period].days;
    return days === null ? undefined : new Date(now - days * 86_400_000);
}
/** Moves between wallet and bank don't change what a member owns, so they stay out of earned/spent. */
const BANK_MOVES = new Set(["deposit", "withdraw"]);
function summarizeHistory(rows) {
    let earned = 0;
    let spent = 0;
    for (const t of rows) {
        if (BANK_MOVES.has(t.type))
            continue;
        if (t.amount > 0)
            earned += t.amount;
        else
            spent += -t.amount;
    }
    return { earned, spent, net: earned - spent, count: rows.length };
}
