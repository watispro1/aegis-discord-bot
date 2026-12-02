"use strict";
/**
 * Stripe Billing settings, read from the environment. Every value is optional.
 *
 * Aegis Premium is NOT sold on the website: it is sold only through Discord's
 * in-app subscriptions (see ./discordSku). Stripe stays wired up only so any
 * existing Stripe subscriber keeps working: the webhook keeps their status in
 * sync and the buyer can still open Stripe's billing portal to manage or cancel.
 * Web checkout is switched off by WEB_CHECKOUT_ENABLED below, whatever the env.
 *
 *   STRIPE_SECRET_KEY       server-side secret key (sk_test_… or sk_live_…)
 *   STRIPE_PUBLISHABLE_KEY  publishable key for Stripe.js (pk_test_… or pk_live_…)
 *   STRIPE_PRICE_ID         the $5/month recurring price ID (price_…)
 *   STRIPE_WEBHOOK_SECRET   the webhook signing secret (whsec_…)
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.WEB_CHECKOUT_ENABLED = void 0;
exports.stripeWebhookSecret = stripeWebhookSecret;
exports.readStripeConfig = readStripeConfig;
exports.missingStripeSettings = missingStripeSettings;
exports.webCheckoutEnabled = webCheckoutEnabled;
exports.premiumOffered = premiumOffered;
exports.premiumPageAvailable = premiumPageAvailable;
const SECRET_KEY = /^sk_(test|live)_[A-Za-z0-9]+$/;
const PUBLISHABLE_KEY = /^pk_(test|live)_[A-Za-z0-9]+$/;
const PRICE_ID = /^price_[A-Za-z0-9]+$/;
const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9]+$/;
function clean(v) {
    return (v ?? "").trim();
}
/** The webhook secret alone: enough to accept webhooks even before checkout is set up. */
function stripeWebhookSecret(env = process.env) {
    return clean(env.STRIPE_WEBHOOK_SECRET) || null;
}
/**
 * The full config when checkout can be offered, else null.
 */
function readStripeConfig(env = process.env) {
    const secretKey = clean(env.STRIPE_SECRET_KEY);
    const publishableKey = clean(env.STRIPE_PUBLISHABLE_KEY);
    const priceId = clean(env.STRIPE_PRICE_ID);
    const webhookSecret = clean(env.STRIPE_WEBHOOK_SECRET);
    if (!secretKey || !publishableKey || !priceId || !webhookSecret)
        return null;
    if (!SECRET_KEY.test(secretKey) || !PUBLISHABLE_KEY.test(publishableKey) || !PRICE_ID.test(priceId) || !WEBHOOK_SECRET.test(webhookSecret)) {
        return null;
    }
    const isLive = secretKey.startsWith("sk_live_");
    // Don't mix live secret key with test publishable key or vice versa
    if (publishableKey.startsWith("pk_live_") !== isLive)
        return null;
    return { secretKey, publishableKey, priceId, webhookSecret, isLive };
}
/** Which Stripe settings are missing or malformed, for the startup log. Never includes values. */
function missingStripeSettings(env = process.env) {
    const out = [];
    const secretKey = clean(env.STRIPE_SECRET_KEY);
    const publishableKey = clean(env.STRIPE_PUBLISHABLE_KEY);
    const priceId = clean(env.STRIPE_PRICE_ID);
    const webhookSecret = clean(env.STRIPE_WEBHOOK_SECRET);
    if (!secretKey)
        out.push("STRIPE_SECRET_KEY (missing)");
    else if (!SECRET_KEY.test(secretKey))
        out.push("STRIPE_SECRET_KEY (must start with sk_test_ or sk_live_)");
    if (!publishableKey)
        out.push("STRIPE_PUBLISHABLE_KEY (missing)");
    else if (!PUBLISHABLE_KEY.test(publishableKey))
        out.push("STRIPE_PUBLISHABLE_KEY (must start with pk_test_ or pk_live_)");
    if (!priceId)
        out.push("STRIPE_PRICE_ID (missing)");
    else if (!PRICE_ID.test(priceId))
        out.push("STRIPE_PRICE_ID (must start with price_)");
    if (!webhookSecret)
        out.push("STRIPE_WEBHOOK_SECRET (missing)");
    else if (!WEBHOOK_SECRET.test(webhookSecret))
        out.push("STRIPE_WEBHOOK_SECRET (must start with whsec_)");
    return out;
}
const discordSku_1 = require("./discordSku");
/**
 * Web (Stripe) checkout for Aegis Premium. Off by the owner's decision: Premium
 * is sold only as a Discord in-app subscription. This is a code constant, not
 * an environment variable, so setting every STRIPE_* secret cannot turn web
 * checkout back on: the dashboard shows no Subscribe button and loads no
 * Stripe.js, and POST /dashboard/:guildId/premium/checkout answers
 * 403 {"error":"web_checkout_disabled"}. The Stripe webhook and billing portal
 * keep working for existing Stripe subscribers.
 */
exports.WEB_CHECKOUT_ENABLED = false;
/** Whether the website may start a Stripe checkout. Always false today; see WEB_CHECKOUT_ENABLED. */
function webCheckoutEnabled() {
    return exports.WEB_CHECKOUT_ENABLED;
}
/** Whether Premium can be bought: only through Discord, so only when the Discord SKU (and app ID) are set. */
function premiumOffered(env = process.env) {
    return (0, discordSku_1.discordPremiumOffer)(env) !== null;
}
/**
 * Whether the dashboard's Premium page exists: when Premium is sold on Discord,
 * or when Stripe is configured so an existing Stripe subscriber can still manage
 * or cancel through Stripe's billing portal.
 */
function premiumPageAvailable(env = process.env) {
    return premiumOffered(env) || readStripeConfig(env) !== null;
}
