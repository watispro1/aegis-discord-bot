/**
 * Dedicated /refunds page: Refund and Cancellation Policy for Aegis Premium.
 * Premium is sold two ways: as a Discord in-app subscription (Discord handles
 * billing, cancellation and refunds under Discord's terms) and on the website
 * through Stripe (cancel in Stripe's billing portal from the dashboard; refunds
 * within 14 days through the support server). Both are described whichever
 * route is configured, since earlier buyers of either may read this page.
 */
import { SUPPORT_SERVER_INVITE } from "../layout";
import { type SiteConfig, breadcrumb, escapeHtml as esc, page, safeUrl } from "./shared";
import { LEGAL_LAST_UPDATED } from "./legal";
import {
  DISCORD_BILLING_HTML,
  DISCORD_REFUND_POLICY_URL,
  DISCORD_PAID_SERVICES_TERMS_URL,
  WEB_REFUND_DAYS,
  billingStatusHtml,
  webBillingHtml,
  type DiscordPremiumOffer,
} from "./billingCopy";

export function renderRefunds(cfg: SiteConfig, offer: DiscordPremiumOffer | null = null, webCheckout = false): string {
  const inDiscord = offer !== null;
  const onSale = inDiscord || webCheckout;
  const supportUrl = safeUrl(cfg.supportUrl || SUPPORT_SERVER_INVITE);
  const email = cfg.contactEmail ? `<a href="mailto:${esc(cfg.contactEmail)}">${esc(cfg.contactEmail)}</a>` : "";

  const body = `
<div class="wrap">
  ${breadcrumb("Refund Policy")}
  <div class="page-head">
    <h1>Refund and Cancellation Policy</h1>
    <p class="lead">How refunds, cancelling and billing work for Aegis Premium, whether you subscribed in Discord or on the website.</p>
    <p class="faint">Last updated: ${esc(LEGAL_LAST_UPDATED)}</p>
  </div>

  <section class="panel-card" aria-labelledby="policy-summary-h">
    <h2 id="policy-summary-h">Policy summary</h2>
    <p class="billing-status">${billingStatusHtml(inDiscord, webCheckout)}</p>
    <p>${DISCORD_BILLING_HTML}</p>
    <p>${webBillingHtml(cfg.supportUrl || SUPPORT_SERVER_INVITE)}</p>
    ${onSale ? "" : `<p class="notice"><strong>Coming soon.</strong> Aegis Premium is not on sale yet. This policy applies once it is.</p>`}
  </section>

  <section class="panel-card" aria-labelledby="refund-guarantee-h">
    <h2 id="refund-guarantee-h">1. Refunds</h2>
    <h3>Subscribed in Discord</h3>
    <p>A Discord in-app subscription is paid to Discord, which decides refunds under its own <a href="${DISCORD_REFUND_POLICY_URL}" rel="noopener noreferrer">Refund Policy</a> and <a href="${DISCORD_PAID_SERVICES_TERMS_URL}" rel="noopener noreferrer">Paid Services Terms</a>. Request a refund from Discord (Discord's support site or the Subscriptions section of your Discord settings). Aegis cannot issue or reverse refunds for Discord purchases.</p>
    <h3>Paid on the website</h3>
    <p>For a payment made on the Aegis website (processed by Stripe), you can ask for a full refund within <strong>${WEB_REFUND_DAYS} days</strong> of that payment, the first one or any renewal, in our <a href="${supportUrl}" rel="noopener noreferrer">support server</a>${email ? ` or by email at ${email}` : ""}. Give your Discord user ID, the server ID and the payment date. The refund goes back to the original payment method through Stripe. After ${WEB_REFUND_DAYS} days a payment is not refundable, except where the law requires it.</p>
    <p>Your rights under consumer protection laws where you live (such as EU/UK statutory rights) are not affected.</p>
  </section>

  <section class="panel-card" aria-labelledby="cancel-policy-h">
    <h2 id="cancel-policy-h">2. Cancellation Policy</h2>
    <p>You may cancel your Aegis Premium subscription at any time without penalty or cancellation fees.</p>
    <h3>Subscribed in Discord:</h3>
    <ol>
      <li>In Discord, open <strong>User Settings</strong>.</li>
      <li>Go to <strong>Subscriptions</strong> and find Aegis Premium for your server.</li>
      <li>Cancel it there. It will not renew at the end of the current billing period.</li>
    </ol>
    <h3>Paid on the website:</h3>
    <ol>
      <li>Log in to the <a href="/dashboard">dashboard</a> with the Discord account that bought Premium.</li>
      <li>Open the server's <strong>Premium</strong> page (or run <code class="inline">/premium</code> in the server and follow the link).</li>
      <li>Choose <strong>Cancel subscription</strong> (or <strong>Manage billing</strong>) to open Stripe's billing portal, and confirm there.</li>
    </ol>
    <p><strong>Access remains active:</strong> When you cancel, Premium stays on for your server until the end of the paid billing period. You will not be billed again.</p>
  </section>

  <section class="panel-card" aria-labelledby="what-happens-h">
    <h2 id="what-happens-h">3. What Happens When Premium Ends (No Data Loss)</h2>
    <p>We believe in treating your server and its members with respect. When Premium ends or lapses:</p>
    <ul>
      <li><strong>Nothing is deleted:</strong> We never delete or deactivate any autoresponders, economy shop items, modmail snippets, or custom configurations you set up during your subscription.</li>
      <li><strong>Everything created keeps working:</strong> All existing items remain operational.</li>
      <li><strong>Free caps apply to new additions:</strong> You simply cannot add new items beyond the free tier limits until your server&#39;s total count is under the free limit.</li>
    </ul>
  </section>

  <section class="panel-card" aria-labelledby="merchant-record-h">
    <h2 id="merchant-record-h">4. Payment Processing</h2>
    <p>A subscription bought in Discord is processed and billed by Discord under Discord&#39;s own terms, including any sales tax or VAT, receipts and renewal notices. A subscription bought on the Aegis website is processed by Stripe, Inc., which sends the receipts and renewal charges.</p>
    <p class="faint">Aegis never stores, transmits, or has access to your card number, security code, or banking details.</p>
  </section>

  <section class="panel-card" aria-labelledby="contact-h">
    <h2 id="contact-h">5. Need Help or Have Billing Questions?</h2>
    <p>For a charge or refund on a Discord subscription, contact Discord. For a website payment, or anything about Aegis itself, contact us:</p>
    <ul>
      <li><strong>Discord Support Server:</strong> <a href="${supportUrl}" rel="noopener noreferrer">${supportUrl}</a></li>
      ${email ? `<li><strong>Direct Email:</strong> ${email}</li>` : ""}
      <li><strong>Terms of Service:</strong> <a href="/terms#premium">Aegis Terms of Service</a></li>
      <li><strong>Pricing Overview:</strong> <a href="/pricing">Aegis Pricing &amp; Plans</a></li>
    </ul>
  </section>
</div>`;

  return page(cfg, {
    title: "Refund and Cancellation Policy | Aegis",
    description: "Aegis Premium refund and cancellation policy: Discord handles subscriptions bought in Discord; website payments (Stripe) can be refunded within 14 days and cancelled from the dashboard.",
    path: "/refunds",
    body,
  });
}
