"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.activitySummary = activitySummary;
exports.xpToNextLevel = xpToNextLevel;
exports.badgesLeft = badgesLeft;
exports.signed = signed;
exports.gapToNext = gapToNext;
/**
 * Pure helpers for /profile: a week of transactions summed into earned,
 * spent and net, the biggest sources, a gambling record, progress to the
 * next work level and the badges still to earn.
 */
const economyProgress_1 = require("./economyProgress");
/** Moves between a member's own wallet and bank, and item use: no coins in or out. */
const INTERNAL = new Set(["deposit", "withdraw", "use"]);
function activitySummary(rows, topSources = 3) {
    let earned = 0;
    let spent = 0;
    const income = new Map();
    const gamble = { bets: 0, net: 0 };
    for (const t of rows) {
        if (INTERNAL.has(t.type) || !Number.isFinite(t.amount))
            continue;
        if (t.type === "gamble") {
            gamble.bets++;
            gamble.net += t.amount;
        }
        if (t.amount > 0) {
            earned += t.amount;
            if (t.type !== "gamble")
                income.set(t.type, (income.get(t.type) ?? 0) + t.amount);
        }
        else {
            spent -= t.amount;
        }
    }
    const sources = [...income.entries()].map(([type, total]) => ({ type, total }))
        .sort((a, b) => b.total - a.total || a.type.localeCompare(b.type))
        .slice(0, Math.max(0, topSources));
    return { earned, spent, net: earned - spent, sources, gamble };
}
/** XP still needed for the next work level, or null at the top level. */
function xpToNextLevel(level, xp) {
    if (level >= economyProgress_1.WORK_MAX_LEVEL)
        return null;
    const next = level + 1;
    return { needed: Math.max(0, (0, economyProgress_1.xpForLevel)(next) - Math.max(0, Math.floor(xp))), next };
}
/** Badges not earned yet, in the order /balance lists them. */
function badgesLeft(stats) {
    return economyProgress_1.BADGES.filter(b => !b.earned(stats)).map(({ earned: _earned, ...b }) => b);
}
/** "+1,250", "−300" or "0". */
function signed(n) {
    if (n === 0)
        return "0";
    return `${n > 0 ? "+" : "−"}${Math.abs(n).toLocaleString("en-US")}`;
}
/** Text for the leaderboard footer: how far the viewer is from the next place up, or null at #1. */
function gapToNext(rank, myValue, aboveValue) {
    if (rank <= 1 || aboveValue === null)
        return null;
    const gap = Math.max(0, aboveValue - myValue);
    return gap === 0 ? `Tied with #${rank - 1}` : `${gap.toLocaleString("en-US")} behind #${rank - 1}`;
}
