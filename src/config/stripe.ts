/**
 * Stripe Billing settings, read from the environment. Every value is optional.
 *
 * Aegis Premium is sold two ways, side by side: as a Discord in-app
 * subscription (see ./discordSku) and through Stripe web checkout on the
 * dashboard. Web checkout turns itself on when all four values below are
 * present and valid (readStripeConfig() != null), and stays off otherwise, so a
 * missing or malformed key never half-enables it. The Stripe webhook keeps every
 * web subscription in sync and the buyer manages or cancels it in Stripe's
 * billing portal.
 *
 *   STRIPE_SECRET_KEY       server-side secret key (sk_test_… or sk_live_…)
 *   STRIPE_PUBLISHABLE_KEY  publishable key for Stripe.js (pk_test_… or pk_live_…)
 *   STRIPE_PRICE_ID         the $4.99/month recurring price ID (price_…)
 *   STRIPE_WEBHOOK_SECRET   the webhook signing secret (whsec_…)
 */

export interface StripeConfig {
  secretKey: string;
  publishableKey: string;
  priceId: string;
  webhookSecret: string;
  isLive: boolean;
}

type Env = Record<string, string | undefined>;

const SECRET_KEY = /^sk_(test|live)_[A-Za-z0-9]+$/;
const PUBLISHABLE_KEY = /^pk_(test|live)_[A-Za-z0-9]+$/;
const PRICE_ID = /^price_[A-Za-z0-9]+$/;
const WEBHOOK_SECRET = /^whsec_[A-Za-z0-9]+$/;

function clean(v: string | undefined): string {
  return (v ?? "").trim();
}

/** The webhook secret alone: enough to accept webhooks even before checkout is set up. */
export function stripeWebhookSecret(env: Env = process.env): string | null {
  return clean(env.STRIPE_WEBHOOK_SECRET) || null;
}

/**
 * The full config when checkout can be offered, else null.
 */
export function readStripeConfig(env: Env = process.env): StripeConfig | null {
  const secretKey = clean(env.STRIPE_SECRET_KEY);
  const publishableKey = clean(env.STRIPE_PUBLISHABLE_KEY);
  const priceId = clean(env.STRIPE_PRICE_ID);
  const webhookSecret = clean(env.STRIPE_WEBHOOK_SECRET);

  if (!secretKey || !publishableKey || !priceId || !webhookSecret) return null;
  if (!SECRET_KEY.test(secretKey) || !PUBLISHABLE_KEY.test(publishableKey) || !PRICE_ID.test(priceId) || !WEBHOOK_SECRET.test(webhookSecret)) {
    return null;
  }
  const isLive = secretKey.startsWith("sk_live_");
  // Don't mix live secret key with test publishable key or vice versa
  if (publishableKey.startsWith("pk_live_") !== isLive) return null;

  return { secretKey, publishableKey, priceId, webhookSecret, isLive };
}

/** Which Stripe settings are missing or malformed, for the startup log. Never includes values. */
export function missingStripeSettings(env: Env = process.env): string[] {
  const out: string[] = [];
  const secretKey = clean(env.STRIPE_SECRET_KEY);
  const publishableKey = clean(env.STRIPE_PUBLISHABLE_KEY);
  const priceId = clean(env.STRIPE_PRICE_ID);
  const webhookSecret = clean(env.STRIPE_WEBHOOK_SECRET);

  if (!secretKey) out.push("STRIPE_SECRET_KEY (missing)");
  else if (!SECRET_KEY.test(secretKey)) out.push("STRIPE_SECRET_KEY (must start with sk_test_ or sk_live_)");

  if (!publishableKey) out.push("STRIPE_PUBLISHABLE_KEY (missing)");
  else if (!PUBLISHABLE_KEY.test(publishableKey)) out.push("STRIPE_PUBLISHABLE_KEY (must start with pk_test_ or pk_live_)");

  if (!priceId) out.push("STRIPE_PRICE_ID (missing)");
  else if (!PRICE_ID.test(priceId)) out.push("STRIPE_PRICE_ID (must start with price_)");

  if (!webhookSecret) out.push("STRIPE_WEBHOOK_SECRET (missing)");
  else if (!WEBHOOK_SECRET.test(webhookSecret)) out.push("STRIPE_WEBHOOK_SECRET (must start with whsec_)");

  return out;
}

import { discordPremiumOffer, type DiscordPremiumOffer } from "./discordSku";

/**
 * Non-fatal notes about a partial Stripe setup, for the startup log: when some
 * STRIPE_* setting is set but the config is incomplete or inconsistent, so web
 * checkout stays off. Never includes values. Empty when Stripe is fully
 * configured or not configured at all. Never a reason to stop the bot.
 */
export function stripeEnvWarnings(env: Env = process.env): string[] {
  if (readStripeConfig(env)) return [];
  const any = ["STRIPE_SECRET_KEY", "STRIPE_PUBLISHABLE_KEY", "STRIPE_PRICE_ID", "STRIPE_WEBHOOK_SECRET"].some(k => clean(env[k]));
  if (!any) return [];
  const out = missingStripeSettings(env);
  const sk = clean(env.STRIPE_SECRET_KEY);
  const pk = clean(env.STRIPE_PUBLISHABLE_KEY);
  if (sk && pk && sk.startsWith("sk_live_") !== pk.startsWith("pk_live_")) {
    out.push("STRIPE_PUBLISHABLE_KEY (live/test mode does not match STRIPE_SECRET_KEY)");
  }
  return out;
}

/**
 * Whether the website may start a Stripe checkout: true exactly when the full
 * Stripe config is present and valid (readStripeConfig() != null). Any missing
 * or malformed STRIPE_* value keeps web checkout off, and the dashboard then
 * shows no "Pay on the website" button and POST
 * /dashboard/:guildId/premium/checkout answers 403 {"error":"web_checkout_disabled"}.
 */
export function webCheckoutEnabled(env: Env = process.env): boolean {
  return readStripeConfig(env) !== null;
}

/**
 * Whether Premium can be bought at all: through Discord (the SKU and app ID are
 * set) or on the website (Stripe is fully configured).
 */
export function premiumOffered(env: Env = process.env): boolean {
  return discordPremiumOffer(env) !== null || webCheckoutEnabled(env);
}

/** Where Premium can be bought right now. Each route is null/false when it isn't configured. */
export interface PremiumPurchaseOptions {
  /** The Discord in-app subscription, or null without the SKU and application ID. */
  discord: DiscordPremiumOffer | null;
  /** Whether Stripe web checkout is on. */
  web: boolean;
}

export function premiumPurchaseOptions(env: Env = process.env): PremiumPurchaseOptions {
  return { discord: discordPremiumOffer(env), web: webCheckoutEnabled(env) };
}

/**
 * Whether the dashboard's Premium page exists: when Premium is sold on Discord
 * or on the website (Stripe configured, which also lets a web buyer manage or
 * cancel through Stripe's billing portal).
 */
export function premiumPageAvailable(env: Env = process.env): boolean {
  return premiumOffered(env) || readStripeConfig(env) !== null;
}
