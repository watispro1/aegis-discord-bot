/**
 * Public /premium page: the price, what Aegis Premium adds (from
 * src/config/premium.ts), what stays free, and how to subscribe. Premium is
 * sold two ways, each shown only when configured: "Subscribe in Discord" (the
 * Discord SKU) and "Pay on the website" (Stripe web checkout on the dashboard).
 * With neither it says "Coming soon". Billing wording is shared with the other
 * pages through ./billingCopy.
 */
import { PREMIUM_GRACE_DAYS, PREMIUM_LIMITS, PREMIUM_PRICE_LABEL, num } from "../../config/premium";
import { SUPPORT_SERVER_INVITE } from "../layout";
import { type SiteConfig, breadcrumb, escapeHtml as esc, faqBlock, page } from "./shared";
import {
  DISCORD_BILLING_HTML,
  HOW_TO_PAY_ON_WEBSITE_HTML,
  HOW_TO_SUBSCRIBE_HTML,
  LOCAL_PRICE_TEXT,
  billingStatusHtml,
  premiumCtaHtml,
  webBillingHtml,
  type DiscordPremiumOffer,
} from "./billingCopy";

export function renderPremium(cfg: SiteConfig, offer: DiscordPremiumOffer | null, webCheckout = false): string {
  const inDiscord = offer !== null;
  const onSale = inDiscord || webCheckout;
  const rows = Object.values(PREMIUM_LIMITS)
    .map(l => `<tr><td>${esc(l.label)}</td><td>${num(l.free)}</td><td><strong>${num(l.premium)}</strong></td></tr>`)
    .join("\n          ");
  const cta = premiumCtaHtml(offer, webCheckout);
  const supportUrl = cfg.supportUrl || SUPPORT_SERVER_INVITE;
  const howTo = [
    inDiscord || !onSale ? `<strong>In Discord:</strong> ${HOW_TO_SUBSCRIBE_HTML}` : "",
    webCheckout || !onSale ? `<strong>On the website:</strong> ${HOW_TO_PAY_ON_WEBSITE_HTML}` : "",
  ].filter(Boolean).join(" ");
  const routes = inDiscord && webCheckout
    ? "as a Discord in-app subscription or on the website"
    : webCheckout ? "on the website" : "as a Discord in-app subscription";
  const faqs = [
    { q: "Is anything free being moved behind Premium?", a: "<p>No. Every command and feature stays free. Premium only raises a few limits that already exist and adds a badge.</p>" },
    { q: "How do I subscribe?", a: `<p>${onSale ? "" : "Premium isn't on sale yet. When it is: "}${howTo}</p>` },
    { q: "Who handles the payment?", a: `<p>It depends on where you subscribe. In Discord, Discord takes the payment, charges any tax, and handles renewals, cancellation and refunds under Discord's terms. On the website, Stripe processes the payment. Either way Aegis never sees your card; it stores only the subscription's ID (Discord's entitlement ID, or Stripe's subscription and customer IDs) and its status. See the <a href="/terms#premium">terms</a> and <a href="/privacy#sharing">privacy policy</a>.</p>` },
    { q: "How do I cancel?", a: "<p>If you subscribed in Discord, cancel from the Subscriptions section of your Discord settings. If you paid on the website, the buyer cancels from the server's Premium page on the <a href=\"/dashboard\">dashboard</a> (Stripe's billing portal). Premium stays active until the end of the paid period and is not renewed.</p>" },
    { q: "Can I get a refund?", a: `<p>For a Discord subscription, refunds are handled by Discord under Discord's refund policy; request them from Discord. ${webBillingHtml(supportUrl)}</p>` },
    { q: "What if a payment fails?", a: `<p>Discord handles failed payments for an in-app subscription under its own terms. For a subscription bought on the website, Premium stays on for ${PREMIUM_GRACE_DAYS} days while Stripe retries it.</p>` },
    { q: "What happens when Premium ends?", a: "<p>Nothing is deleted or switched off. The server just can't add more autoresponders, shop items or snippets past the free limits until it is back under them.</p>" },
  ];
  const body = `
<div class="wrap">
  ${breadcrumb("Premium")}
  <div class="page-head">
    <h1>Aegis Premium</h1>
    <p class="lead">${onSale ? "A" : "An upcoming"} ${esc(PREMIUM_PRICE_LABEL)} subscription for one server${onSale ? `, sold ${routes}` : " (coming soon, not on sale yet)"}. It raises a few limits and adds a badge. Everything else in Aegis is, and stays, free.</p>
  </div>
  <section class="panel-card premium-price" aria-labelledby="price-h">
    <h2 id="price-h">${esc(PREMIUM_PRICE_LABEL)} per server</h2>
    <p>A monthly subscription. Cancel any time; it runs to the end of the paid month.${inDiscord ? ` ${esc(LOCAL_PRICE_TEXT)}` : ""}</p>
    ${cta}
  </section>
  <section aria-labelledby="refunds-h">
    <h2 id="refunds-h">Billing, cancelling and refunds</h2>
    <p class="billing-status">${billingStatusHtml(inDiscord, webCheckout)}</p>
    <p>${DISCORD_BILLING_HTML}</p>
    <p>${webBillingHtml(supportUrl)}</p>
    <p class="faint">Full details are in our <a href="/refunds">refund policy</a>, <a href="/pricing">pricing overview</a>, and <a href="/terms#premium">terms</a>.</p>
  </section>
  <section aria-labelledby="adds-h">
    <h2 id="adds-h">What Premium adds</h2>
    <div class="table-wrap">
      <table>
        <thead><tr><th>Limit</th><th>Free</th><th>Premium</th></tr></thead>
        <tbody>
          ${rows}
          <tr><td>Premium badge in <code class="inline">/help</code> and on the dashboard</td><td>—</td><td><strong>Yes</strong></td></tr>
        </tbody>
      </table>
    </div>
    <p class="faint">It also helps pay for Aegis's hosting and development.</p>
  </section>
  <section aria-labelledby="faq-h">
    <h2 id="faq-h">Questions</h2>
    ${faqBlock(faqs)}
  </section>
</div>`;
  return page(cfg, {
    title: "Aegis Premium | Aegis",
    description: `Aegis Premium: ${PREMIUM_PRICE_LABEL} per Discord server. Higher limits and a badge; every feature stays free.`,
    path: "/premium",
    body,
  });
}
