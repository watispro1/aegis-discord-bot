/**
 * Thalor Premium release stage. Premium is in Alpha: the dashboard always shows
 * its Premium page (with an Alpha label and a setup checklist), whether or not
 * the Discord SKU is configured. Premium can be bought in Discord (when
 * DISCORD_PREMIUM_SKU_ID and DISCORD_APPLICATION_ID are set) and on the website
 * (when Stripe is fully configured); with neither, every surface says purchases
 * open soon and points to the support server, where bot owners can grant alpha
 * access by hand (/developer premium-grant).
 *
 * The stage is a code constant, not an environment
 * variable, so a deployment can't drop the Alpha label by accident.
 */
import type { Entitlement } from "../services/premiumState";
import { PREMIUM_GRACE_DAYS } from "./premium";
import { premiumPageAvailable } from "./stripe";

export type PremiumStage = "alpha" | "general";

export const PREMIUM_STAGE: PremiumStage = "alpha";

/** The short label shown next to Premium everywhere while it is in Alpha. */
export const PREMIUM_ALPHA_LABEL = "Alpha";

/** Subscription IDs of hand-granted alpha access start with this. */
export const ALPHA_GRANT_PREFIX = "alpha_";

/** Longest alpha grant, in days. Owners can grant again to extend it. */
export const MAX_ALPHA_GRANT_DAYS = 90;

/** Default alpha grant length, in days. */
export const DEFAULT_ALPHA_GRANT_DAYS = 30;

type Env = Record<string, string | undefined>;

export function isPremiumAlpha(stage: PremiumStage = PREMIUM_STAGE): boolean {
  return stage === "alpha";
}

/**
 * Whether the dashboard shows the Premium page and its sidebar entry. Always
 * true in Alpha; after Alpha, only when Premium is sold or earlier Stripe
 * subscribers need the billing portal.
 */
export function premiumDashboardEnabled(env: Env = process.env, stage: PremiumStage = PREMIUM_STAGE): boolean {
  return isPremiumAlpha(stage) || premiumPageAvailable(env);
}

/** " (Alpha)" while in Alpha, else "". For plain-text titles. */
export function alphaSuffix(stage: PremiumStage = PREMIUM_STAGE): string {
  return isPremiumAlpha(stage) ? ` (${PREMIUM_ALPHA_LABEL})` : "";
}

/** What people see instead of a Subscribe button while the Discord SKU isn't set. Plain text. */
export const PURCHASES_OPEN_SOON_TEXT = "Purchases open soon. During the alpha, access is by request in the support server.";

/** Whether an entitlement is hand-granted alpha access rather than a paid subscription. */
export function isAlphaGrant(e: Pick<Entitlement, "subscriptionId"> | null | undefined): boolean {
  return Boolean(e && e.subscriptionId.startsWith(ALPHA_GRANT_PREFIX));
}

/** Clamp a requested grant length to 1..MAX_ALPHA_GRANT_DAYS whole days. */
export function alphaGrantDays(days: number | null | undefined): number {
  const n = Math.floor(Number(days ?? DEFAULT_ALPHA_GRANT_DAYS));
  if (!Number.isFinite(n) || n < 1) return DEFAULT_ALPHA_GRANT_DAYS;
  return Math.min(n, MAX_ALPHA_GRANT_DAYS);
}

/**
 * The entitlement row for an alpha grant. One row per server (the subscription
 * ID is derived from the guild ID), so granting again replaces it. No customer
 * ID: there is nothing to bill and no Stripe portal to open. The period end
 * sits PREMIUM_GRACE_DAYS before the real end because entitlementActive adds
 * that grace to every active row; cancelAt holds the date people see.
 */
export function alphaGrantEntitlement(guildId: string, grantedBy: string, days: number, now: Date, existing?: Entitlement | null): Entitlement {
  const end = new Date(now.getTime() + alphaGrantDays(days) * 86_400_000);
  return {
    guildId,
    userId: grantedBy,
    subscriptionId: `${ALPHA_GRANT_PREFIX}${guildId}`,
    customerId: null,
    status: "active",
    currentPeriodEnd: new Date(end.getTime() - PREMIUM_GRACE_DAYS * 86_400_000),
    pastDueSince: null,
    cancelAt: end,
    lastEventAt: now,
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  };
}

/** The same row, ended now. Nothing the server made is deleted. */
export function alphaRevokedEntitlement(existing: Entitlement, now: Date): Entitlement {
  return { ...existing, status: "canceled", cancelAt: now, currentPeriodEnd: now, lastEventAt: now, updatedAt: now };
}
