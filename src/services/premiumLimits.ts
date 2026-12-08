/**
 * What a server is told when it reaches a cap that Premium raises. Every
 * Premium gate goes through premiumLimit() in ./premium (the one isPremium
 * check); this module only words the reply, so the message is the same on
 * Discord and on the dashboard.
 */
import { PREMIUM_LIMITS, num, type PremiumLimitKey } from "../config/premium";
import { isPremiumAlpha } from "../config/premiumAlpha";
import { premiumOffered } from "../config/stripe";

/** Whether a free server can get Premium right now: by request during the alpha, or by subscribing once it is sold. */
export function premiumAvailable(): boolean {
  return isPremiumAlpha() || premiumOffered();
}

/**
 * " Thalor Premium raises it to 1,000; see /premium." when `max` is below the
 * Premium cap and Premium can be had, else "". Starts with a space so it can
 * follow a sentence.
 */
export function premiumUpsell(key: PremiumLimitKey, max: number, available = premiumAvailable()): string {
  const higher = PREMIUM_LIMITS[key].premium;
  return available && max < higher ? ` Thalor Premium raises it to ${num(higher)}; see /premium.` : "";
}
