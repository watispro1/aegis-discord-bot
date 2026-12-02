"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PURCHASES_OPEN_SOON_TEXT = exports.DEFAULT_ALPHA_GRANT_DAYS = exports.MAX_ALPHA_GRANT_DAYS = exports.ALPHA_GRANT_PREFIX = exports.PREMIUM_ALPHA_LABEL = exports.PREMIUM_STAGE = void 0;
exports.isPremiumAlpha = isPremiumAlpha;
exports.premiumDashboardEnabled = premiumDashboardEnabled;
exports.alphaSuffix = alphaSuffix;
exports.isAlphaGrant = isAlphaGrant;
exports.alphaGrantDays = alphaGrantDays;
exports.alphaGrantEntitlement = alphaGrantEntitlement;
exports.alphaRevokedEntitlement = alphaRevokedEntitlement;
const premium_1 = require("./premium");
const stripe_1 = require("./stripe");
exports.PREMIUM_STAGE = "alpha";
/** The short label shown next to Premium everywhere while it is in Alpha. */
exports.PREMIUM_ALPHA_LABEL = "Alpha";
/** Subscription IDs of hand-granted alpha access start with this. */
exports.ALPHA_GRANT_PREFIX = "alpha_";
/** Longest alpha grant, in days. Owners can grant again to extend it. */
exports.MAX_ALPHA_GRANT_DAYS = 90;
/** Default alpha grant length, in days. */
exports.DEFAULT_ALPHA_GRANT_DAYS = 30;
function isPremiumAlpha(stage = exports.PREMIUM_STAGE) {
    return stage === "alpha";
}
/**
 * Whether the dashboard shows the Premium page and its sidebar entry. Always
 * true in Alpha; after Alpha, only when Premium is sold or earlier Stripe
 * subscribers need the billing portal.
 */
function premiumDashboardEnabled(env = process.env, stage = exports.PREMIUM_STAGE) {
    return isPremiumAlpha(stage) || (0, stripe_1.premiumPageAvailable)(env);
}
/** " (Alpha)" while in Alpha, else "". For plain-text titles. */
function alphaSuffix(stage = exports.PREMIUM_STAGE) {
    return isPremiumAlpha(stage) ? ` (${exports.PREMIUM_ALPHA_LABEL})` : "";
}
/** What people see instead of a Subscribe button while the Discord SKU isn't set. Plain text. */
exports.PURCHASES_OPEN_SOON_TEXT = "Purchases open soon. During the alpha, access is by request in the support server.";
/** Whether an entitlement is hand-granted alpha access rather than a paid subscription. */
function isAlphaGrant(e) {
    return Boolean(e && e.subscriptionId.startsWith(exports.ALPHA_GRANT_PREFIX));
}
/** Clamp a requested grant length to 1..MAX_ALPHA_GRANT_DAYS whole days. */
function alphaGrantDays(days) {
    const n = Math.floor(Number(days ?? exports.DEFAULT_ALPHA_GRANT_DAYS));
    if (!Number.isFinite(n) || n < 1)
        return exports.DEFAULT_ALPHA_GRANT_DAYS;
    return Math.min(n, exports.MAX_ALPHA_GRANT_DAYS);
}
/**
 * The entitlement row for an alpha grant. One row per server (the subscription
 * ID is derived from the guild ID), so granting again replaces it. No customer
 * ID: there is nothing to bill and no Stripe portal to open. The period end
 * sits PREMIUM_GRACE_DAYS before the real end because entitlementActive adds
 * that grace to every active row; cancelAt holds the date people see.
 */
function alphaGrantEntitlement(guildId, grantedBy, days, now, existing) {
    const end = new Date(now.getTime() + alphaGrantDays(days) * 86_400_000);
    return {
        guildId,
        userId: grantedBy,
        subscriptionId: `${exports.ALPHA_GRANT_PREFIX}${guildId}`,
        customerId: null,
        status: "active",
        currentPeriodEnd: new Date(end.getTime() - premium_1.PREMIUM_GRACE_DAYS * 86_400_000),
        pastDueSince: null,
        cancelAt: end,
        lastEventAt: now,
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
    };
}
/** The same row, ended now. Nothing the server made is deleted. */
function alphaRevokedEntitlement(existing, now) {
    return { ...existing, status: "canceled", cancelAt: now, currentPeriodEnd: now, lastEventAt: now, updatedAt: now };
}
