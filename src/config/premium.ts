/**
 * Thalor Premium: what it costs and what it changes. The one place to edit the
 * offer. Everything Thalor does for free stays free; Premium only raises caps
 * that already exist and adds a badge.
 *
 * A server that lapses keeps everything it already made (nothing is deleted or
 * switched off); it just can't add more past the free cap until it is under it.
 */

/**
 * Shown on the dashboard, the public /premium page and /premium. Must match both
 * the Discord SKU's USD price and the Stripe price (USD 4.99/month); Discord
 * shows each buyer their local price.
 */
export const PREMIUM_PRICE_LABEL = "$4.99 / month";

/** Days a server keeps Premium after a renewal payment fails (Stripe status past_due; website subscriptions only). */
export const PREMIUM_GRACE_DAYS = 3;

/** How long isPremium() trusts a cached answer, in milliseconds. */
export const PREMIUM_CACHE_MS = 60_000;

/** Caps Premium raises. `free` is today's cap and must never go down. */
export const PREMIUM_LIMITS = {
  autoresponders: { free: 50, premium: 100, label: "Autoresponders" },
  shopItems: { free: 50, premium: 100, label: "Economy shop items" },
  modmailSnippets: { free: 50, premium: 100, label: "ModMail snippets" },
  automodWords: { free: 500, premium: 1000, label: "Automod blocked words" },
  automodAllowlist: { free: 50, premium: 100, label: "Automod allowed domains or invites, per list" },
  caseHistory: { free: 100, premium: 250, label: "Cases per member in /case user" },
  caseExport: { free: 5_000, premium: 10_000, label: "Cases per CSV export" },
  modmailTranscriptDays: { free: 90, premium: 180, label: "Days a closed ModMail transcript is kept" },
  dailyQuests: { free: 3, premium: 5, label: "Daily economy quests in /quests" },
  transactionHistory: { free: 250, premium: 1_000, label: "Transactions loaded in /transactions" },
  dailyBonusPercent: { free: 0, premium: 25, label: "Extra /daily coins bonus (%)" },
  stickyMessages: { free: 3, premium: 10, label: "Channels with a sticky message" },
} as const;

export type PremiumLimitKey = keyof typeof PREMIUM_LIMITS;

/** The cap for one limit, given whether the server has Premium. */
export function limitValue(key: PremiumLimitKey, premium: boolean): number {
  const l = PREMIUM_LIMITS[key];
  return premium ? l.premium : l.free;
}

/** The largest cap any server can have, for queries that list existing rows. */
export function maxLimitValue(key: PremiumLimitKey): number {
  const l = PREMIUM_LIMITS[key];
  return Math.max(l.free, l.premium);
}

/** 10000 as "10,000", for every place a limit is shown. */
export function num(n: number): string {
  return n.toLocaleString("en-US");
}

/** One line per benefit, for the dashboard, the public page and /premium. */
export function premiumBenefitLines(): string[] {
  const caps = Object.values(PREMIUM_LIMITS).map(l => `${l.label}: ${num(l.premium)} instead of ${num(l.free)}`);
  return [
    ...caps,
    "Two extra /leaderboard categories (gambling and messages)",
    "A Premium badge for your server in /help and on the dashboard",
    "Manage or cancel any time: in your Discord settings (Subscriptions) if you subscribed in Discord, or from the server's Premium page on the dashboard if you paid on the website",
    "Supports Thalor's hosting and development",
  ];
}

/** Shown wherever the badge appears. */
export const PREMIUM_BADGE = "✦ Premium";
