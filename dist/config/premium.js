"use strict";
/**
 * Aegis Premium: what it costs and what it changes. The one place to edit the
 * offer. Everything Aegis does for free stays free; Premium only raises caps
 * that already exist and adds a badge.
 *
 * A server that lapses keeps everything it already made (nothing is deleted or
 * switched off); it just can't add more past the free cap until it is under it.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PREMIUM_BADGE = exports.PREMIUM_LIMITS = exports.PREMIUM_CACHE_MS = exports.PREMIUM_GRACE_DAYS = exports.PREMIUM_PRICE_LABEL = void 0;
exports.limitValue = limitValue;
exports.maxLimitValue = maxLimitValue;
exports.num = num;
exports.premiumBenefitLines = premiumBenefitLines;
/** Shown on the dashboard, the public /premium page and /premium. Must match the Discord SKU's USD price (USD 5.00/month); Discord shows each buyer their local price. */
exports.PREMIUM_PRICE_LABEL = "$5 / month";
/** Days a server keeps Premium after a renewal payment fails (Stripe status past_due; earlier website subscriptions only). */
exports.PREMIUM_GRACE_DAYS = 3;
/** How long isPremium() trusts a cached answer, in milliseconds. */
exports.PREMIUM_CACHE_MS = 60_000;
/** Caps Premium raises. `free` is today's cap and must never go down. */
exports.PREMIUM_LIMITS = {
    autoresponders: { free: 50, premium: 100, label: "Autoresponders" },
    shopItems: { free: 50, premium: 100, label: "Economy shop items" },
    modmailSnippets: { free: 50, premium: 100, label: "ModMail snippets" },
    automodWords: { free: 500, premium: 1000, label: "Automod blocked words" },
    automodAllowlist: { free: 50, premium: 100, label: "Automod allowed domains or invites, per list" },
    caseHistory: { free: 100, premium: 250, label: "Cases per member in /case user" },
    caseExport: { free: 5_000, premium: 10_000, label: "Cases per CSV export" },
    modmailTranscriptDays: { free: 90, premium: 180, label: "Days a closed ModMail transcript is kept" },
};
/** The cap for one limit, given whether the server has Premium. */
function limitValue(key, premium) {
    const l = exports.PREMIUM_LIMITS[key];
    return premium ? l.premium : l.free;
}
/** The largest cap any server can have, for queries that list existing rows. */
function maxLimitValue(key) {
    const l = exports.PREMIUM_LIMITS[key];
    return Math.max(l.free, l.premium);
}
/** 10000 as "10,000", for every place a limit is shown. */
function num(n) {
    return n.toLocaleString("en-US");
}
/** One line per benefit, for the dashboard, the public page and /premium. */
function premiumBenefitLines() {
    const caps = Object.values(exports.PREMIUM_LIMITS).map(l => `${l.label}: ${num(l.premium)} instead of ${num(l.free)}`);
    return [
        ...caps,
        "A Premium badge for your server in /help and on the dashboard",
        "Manage or cancel any time from the Subscriptions section of your Discord settings",
        "Supports Aegis's hosting and development",
    ];
}
/** Shown wherever the badge appears. */
exports.PREMIUM_BADGE = "✦ Premium";
