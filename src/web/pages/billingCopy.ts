/**
 * Shared public copy about how Thalor Premium is sold and billed, so /premium,
 * /pricing, /refunds, /roadmap, the Terms and the Privacy Policy (and the
 * dashboard's Premium page) say the same thing.
 *
 * Premium is sold two ways, side by side, each shown only when it is configured:
 *   - in Discord, as an in-app subscription (src/config/discordSku.ts,
 *     src/services/discordEntitlements.ts), when DISCORD_PREMIUM_SKU_ID and
 *     DISCORD_APPLICATION_ID are set. Discord handles billing, cancellation and
 *     refunds under Discord's terms.
 *   - on the website, through Stripe web checkout on the dashboard's Premium
 *     page, when all four STRIPE_* settings are valid (webCheckoutEnabled() in
 *     src/config/stripe.ts). The buyer manages or cancels it in Stripe's billing
 *     portal from that page; refunds within 14 days through the support server.
 * Either one grants Premium to the server (isPremium() in src/services/premium.ts).
 */
import type { DiscordPremiumOffer } from "../../config/discordSku";
import { escapeHtml as esc, safeUrl } from "./shared";

export type { DiscordPremiumOffer } from "../../config/discordSku";

export const DISCORD_PAID_SERVICES_TERMS_URL = "https://discord.com/terms/paid-services-terms";
export const DISCORD_REFUND_POLICY_URL =
  "https://support.discord.com/hc/en-us/articles/360012668071-Refund-Policy";

/** The label on every web button that sends people to Discord to subscribe. */
export const SUBSCRIBE_IN_DISCORD_LABEL = "Subscribe in Discord";

/** The label on every web button that starts (or leads to) the Stripe web checkout. */
export const PAY_ON_WEBSITE_LABEL = "Pay on the website";

/** Shown instead of any price call to action while neither route is configured. */
export const COMING_SOON = "Coming soon";

/** Days after a website (Stripe) payment in which a refund can be asked for. */
export const WEB_REFUND_DAYS = 14;

/** Where billing stands, as plain text (no HTML). Accurate to which routes are configured. */
export function billingStatusText(discordOnSale: boolean, webOnSale = false): string {
  if (discordOnSale && webOnSale) {
    return "Thalor Premium can be bought two ways: as a Discord in-app subscription, where Discord handles billing, cancellation and refunds under Discord's terms, or on the Thalor website, where Stripe processes the payment and the buyer manages or cancels it from the server's Premium page on the dashboard.";
  }
  if (discordOnSale) {
    return "Thalor Premium is sold as a Discord in-app subscription. Discord handles billing, cancellation and refunds under Discord's terms. Buying it on the Thalor website isn't available right now.";
  }
  if (webOnSale) {
    return "Thalor Premium is sold on the Thalor website, with payments processed by Stripe; the buyer manages or cancels it from the server's Premium page on the dashboard. Subscribing in Discord isn't available right now.";
  }
  return "Thalor Premium is coming soon and is not on sale yet. It will be sold as a Discord in-app subscription and on the Thalor website (payments by Stripe).";
}

/** billingStatusText as HTML (escaped). */
export function billingStatusHtml(discordOnSale: boolean, webOnSale = false): string {
  return esc(billingStatusText(discordOnSale, webOnSale));
}

/** How to subscribe inside Discord. HTML, fixed text. */
export const HOW_TO_SUBSCRIBE_HTML =
  'In Discord, open Thalor\'s profile (click Thalor in the member list or on one of its messages) and choose <strong>Subscribe</strong>, or run <code class="inline">/premium</code> in your server and press <strong>Subscribe</strong>. Premium applies to the server you subscribe for, and anyone in the server can subscribe.';

/** How to pay on the website. HTML, fixed text. */
export const HOW_TO_PAY_ON_WEBSITE_HTML =
  'On the website, log in to the <a href="/dashboard">dashboard</a>, open the server\'s <strong>Premium</strong> page and choose <strong>Pay on the website</strong>; Stripe\'s secure checkout takes the payment. Anyone in the server can buy it there.';

/** Discord sets the price people see. Plain text. */
export const LOCAL_PRICE_TEXT =
  "Discord shows the price in your local currency and adds any tax where it applies, so the amount you see in Discord may differ slightly from the USD price.";

/**
 * How Discord bills, cancels and refunds Premium bought in Discord. HTML; the
 * links are fixed Discord URLs, nothing user-supplied.
 */
export const DISCORD_BILLING_HTML = `A subscription bought in Discord is billed by Discord as an in-app subscription. Discord's own <a href="${DISCORD_PAID_SERVICES_TERMS_URL}" rel="noopener noreferrer">Paid Services Terms</a> and <a href="${DISCORD_REFUND_POLICY_URL}" rel="noopener noreferrer">Refund Policy</a> apply to it: you cancel it from the Subscriptions section of your Discord settings, and refunds are requested from Discord under Discord's policy. Thalor never sees your payment details.`;

/**
 * How a subscription bought on the website is billed, managed and refunded.
 * HTML. Stripe's webhook and billing portal serve it.
 */
export function webBillingHtml(supportUrl: string): string {
  return `A subscription bought on the Thalor website is processed by Stripe, Inc.; Thalor never sees your card details. Whoever bought it manages it, updates the card or cancels it from the server's Premium page on the <a href="/dashboard">dashboard</a>, which opens Stripe's billing portal. For a refund of a website payment, ask in our <a href="${safeUrl(supportUrl)}" rel="noopener noreferrer">support server</a> within ${WEB_REFUND_DAYS} days of the payment; it goes back to the original payment method through Stripe.`;
}

/** The "Subscribe in Discord" button and how-to. HTML. */
function discordOptionHtml(offer: DiscordPremiumOffer): string {
  return `<div class="btn-row"><a class="btn" data-premium-discord href="${safeUrl(offer.storeUrl)}" rel="noopener noreferrer" target="_blank">${SUBSCRIBE_IN_DISCORD_LABEL}</a></div>
      <p class="faint">${HOW_TO_SUBSCRIBE_HTML} Discord handles billing, cancellation and refunds.</p>`;
}

/**
 * The call to action for /premium and /pricing (public pages, not tied to a
 * server): "Subscribe in Discord" when the Discord SKU is configured and/or
 * "Pay on the website" (to the dashboard, where the server is picked and Stripe
 * checkout starts) when web checkout is on. Each option is hidden when it isn't
 * configured; with neither, "Coming soon" and no price call to action.
 */
export function premiumCtaHtml(offer: DiscordPremiumOffer | null, webCheckout = false): string {
  if (!offer && !webCheckout) {
    return `<p class="notice" data-premium-coming-soon><strong>${COMING_SOON}.</strong> Thalor Premium is not on sale yet. Everything Thalor does is free in the meantime.</p>`;
  }
  const parts: string[] = [];
  if (offer) parts.push(discordOptionHtml(offer));
  if (webCheckout) {
    parts.push(`<div class="btn-row"><a class="btn${offer ? " ghost" : ""}" data-premium-web href="/dashboard">${PAY_ON_WEBSITE_LABEL}</a></div>
      <p class="faint">${HOW_TO_PAY_ON_WEBSITE_HTML}</p>`);
  }
  return parts.join("\n      ");
}

/** Back-compat name: the Discord-only call to action (no web checkout). */
export function discordCtaHtml(offer: DiscordPremiumOffer | null): string {
  return premiumCtaHtml(offer, false);
}
