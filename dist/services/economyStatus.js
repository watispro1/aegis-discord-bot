"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.streakDeadline = streakDeadline;
exports.nextDailyAmount = nextDailyAmount;
exports.streakLine = streakLine;
exports.rankLine = rankLine;
exports.needsBetConfirmation = needsBetConfirmation;
exports.betPrompt = betPrompt;
/**
 * Pure status helpers for /balance, /daily and /gamble: when a daily streak
 * breaks, what the next daily pays, and when a bet is big enough to ask first.
 */
const economyLogic_1 = require("./economyLogic");
/** When the current daily streak is lost if not claimed (two cooldowns after the last claim), or null when there is none to lose. */
function streakDeadline(lastDaily, streak, now, cfg) {
    if (!lastDaily || streak < 1)
        return null;
    const deadline = lastDaily.getTime() + cfg.dailyCooldownHours * 3_600_000 * 2;
    return deadline > now ? deadline : null;
}
/** What the next /daily pays if claimed as soon as it's ready (streak kept). */
function nextDailyAmount(lastDaily, streak, now, cfg) {
    const first = (0, economyLogic_1.dailyClaim)(lastDaily, streak, now, cfg);
    if (first.ok)
        return first.amount;
    const ready = (0, economyLogic_1.dailyClaim)(lastDaily, streak, first.retryAt, cfg);
    return ready.ok ? ready.amount : cfg.dailyAmount;
}
/** "🔥 4 days · keep it by <t:…:R>", "Lost: claim to start again", or "—". */
function streakLine(lastDaily, streak, now, cfg) {
    if (streak < 1)
        return "—";
    const deadline = streakDeadline(lastDaily, streak, now, cfg);
    const days = `${streak} day${streak === 1 ? "" : "s"}`;
    if (deadline === null)
        return `~~${days}~~ ended: your next \`/daily\` starts a new one`;
    return `🔥 ${days} · claim ${(0, economyLogic_1.relativeTimestamp)(deadline)} at the latest to keep it`;
}
/** "#3 of 40 (wallet + bank)", or null when unranked. */
function rankLine(rank) {
    return rank ? `#${rank.rank.toLocaleString("en-US")} of ${rank.total.toLocaleString("en-US")}` : null;
}
/**
 * A bet asks for confirmation when it is at least half the wallet and at
 * least the server's large-amount threshold (the one /pay uses). A
 * threshold of 0 means staff turned confirmations off.
 */
function needsBetConfirmation(bet, wallet, cfg) {
    if (cfg.payConfirmThreshold <= 0 || bet < cfg.payConfirmThreshold)
        return false;
    return bet * 2 >= wallet;
}
function betPrompt(cfg, bet, wallet) {
    const share = wallet > 0 ? Math.min(100, Math.round((bet / wallet) * 100)) : 100;
    return `Bet **${(0, economyLogic_1.formatCoins)(cfg, bet)}**? That's ${share}% of your wallet (${(0, economyLogic_1.formatCoins)(cfg, wallet)}).`;
}
