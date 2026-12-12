/**
 * Public /pricing page: clear comparison between Free and Premium tiers,
 * limit comparison table, FAQ, and links to the refund policy. Premium is sold
 * as a Discord in-app subscription ("Subscribe in Discord") and through Stripe
 * web checkout ("Pay on the website"), each shown only when configured.
 */
import { PREMIUM_LIMITS, PREMIUM_PRICE_LABEL, num } from "../../config/premium";
import { SUPPORT_SERVER_INVITE } from "../layout";
import { type SiteConfig, breadcrumb, endNote, escapeHtml as esc, faqBlock, page, safeUrl } from "./shared";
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

type Limit = (typeof PREMIUM_LIMITS)[keyof typeof PREMIUM_LIMITS];

/** A limit's value as people read it: "25%" for the percent bonus, "None" for a zero. */
export function limitText(key: string, value: number): string {
  if (key.endsWith("Percent")) return value === 0 ? "None" : `+${num(value)}%`;
  return num(value);
}

/** How much more Premium gives: "2×" or "2.5×" for clean ratios, "+2" otherwise, "new" when the free tier has none. */
export function limitGain(l: Limit): string {
  if (l.free === 0) return "new";
  const ratio = l.premium / l.free;
  if (Number.isInteger(ratio * 2)) return `${ratio}×`;
  return `+${num(l.premium - l.free)}`;
}

/**
 * The free-versus-Premium table rows, read from PREMIUM_LIMITS so the pricing
 * and Premium pages can never drift from the limits the bot enforces.
 */
export function limitRowsHtml(): string {
  const rows = (Object.entries(PREMIUM_LIMITS) as [string, Limit][]).map(([key, l]) =>
    `<tr><td>${esc(l.label)}</td><td>${limitText(key, l.free)}</td><td><strong>${limitText(key, l.premium)}</strong> <span class="limit-x">${limitGain(l)}</span></td></tr>`);
  rows.push(`<tr><td>Extra <code class="inline">/leaderboard</code> categories</td><td>&mdash;</td><td><strong>2</strong> <span class="limit-x">gambling, messages</span></td></tr>`);
  rows.push(`<tr><td>✦ Premium badge in <code class="inline">/help</code> &amp; dashboard</td><td>&mdash;</td><td><strong>Yes</strong></td></tr>`);
  return rows.join("\n          ");
}

export function renderPricing(cfg: SiteConfig, offer: DiscordPremiumOffer | null, webCheckout = false): string {
  const inDiscord = offer !== null;
  const onSale = inDiscord || webCheckout;
  const supportUrl = cfg.supportUrl || SUPPORT_SERVER_INVITE;
  const inviteUrl = safeUrl(cfg.inviteUrl);

  const L = PREMIUM_LIMITS;

  const premiumCta = premiumCtaHtml(offer, webCheckout);
  const howTo = [
    inDiscord || !onSale ? `<strong>In Discord:</strong> ${HOW_TO_SUBSCRIBE_HTML}` : "",
    webCheckout || !onSale ? `<strong>On the website:</strong> ${HOW_TO_PAY_ON_WEBSITE_HTML}` : "",
  ].filter(Boolean).join(" ");
  const tag = !onSale ? "Coming soon" : inDiscord && webCheckout ? "Discord or website" : inDiscord ? "On Discord" : "On the website";

  const faqs = [
    { q: "Is Thalor really free?", a: "<p>Yes. Every moderation, automod, logging, verification, ticket, economy and utility command is free, with no feature locked behind Premium. Premium only raises a few limits and adds a server badge.</p>" },
    { q: "How much does Premium cost?", a: `<p>Thalor Premium is <strong>${esc(PREMIUM_PRICE_LABEL)}</strong> (USD) per Discord server, billed monthly; cancel anytime.${inDiscord ? ` ${esc(LOCAL_PRICE_TEXT)}` : ""}</p>` },
    { q: "How do I subscribe?", a: `<p>${onSale ? "" : "Premium isn't on sale yet. When it is: "}${howTo}</p>` },
    { q: "Who processes payments?", a: `<p>Discord, for a subscription bought in Discord, under Discord's own terms; Stripe, for a subscription bought on the website. Thalor never sees or stores your payment card details. See our <a href="/terms#premium">Terms of Service</a> and <a href="/privacy">Privacy Policy</a>.</p>` },
    { q: "What is your refund policy?", a: `<p>Refunds for Discord in-app subscriptions are handled by Discord under Discord's refund policy. ${webBillingHtml(supportUrl)} Full details are on our <a href="/refunds">Refund Policy page</a>.</p>` },
    { q: "What happens if I cancel Premium?", a: "<p>Your subscription remains active until the end of the paid month. After that, nothing is deleted or disabled. Existing autoresponders, shop items, or snippets keep working; you just cannot create new ones beyond the free limits until you are below the free caps.</p>" },
    { q: "Which payment methods are supported?", a: "<p>In Discord, whatever Discord accepts for in-app subscriptions in your region, using the payment methods saved in your Discord account. On the website, the cards and wallets Stripe's checkout offers in your region.</p>" },
    { q: "What happens to my data when Premium ends?", a: "<p>Nothing is deleted. Your autoresponders, shop items, snippets and automod lists keep working. You just cannot create new ones beyond the free tier limits until your usage drops below those limits naturally.</p>" },
  ];

  const body = `
<div class="wrap">
  ${breadcrumb("Pricing")}
  <div class="page-head">
    <h1>Pricing</h1>
    <p class="lead">Every feature in Thalor is free. Premium is an optional per-server subscription that raises a few limits and adds a badge.</p>
  </div>

  <div class="pricing-grid">
    <div class="pricing-card">
      <div>
        <span class="pill">Free forever</span>
        <h2 class="pricing-price">$0 <span class="pricing-period">/ month</span></h2>
        <p class="faint">Every feature, for every server.</p>
        <ul class="pricing-features">
          <li>&#10003; <strong>All moderation commands:</strong> warn, timeout, kick, ban, cases</li>
          <li>&#10003; <strong>Complete automod:</strong> links, words, spam, mentions, caps, emoji</li>
          <li>&#10003; <strong>ModMail system:</strong> threads, anonymous replies, attachments</li>
          <li>&#10003; <strong>Ticket system:</strong> private channels, transcripts, auto-close</li>
          <li>&#10003; <strong>Verification:</strong> a button or a quick maths CAPTCHA</li>
          <li>&#10003; <strong>Economy (open beta):</strong> shop, streaks, quests, work levels, leaderboards</li>
          <li>&#10003; <strong>Starboard, giveaways, polls &amp; suggestions</strong></li>
          <li>&#10003; <strong>Web dashboard:</strong> sign in with Discord, cases, members and settings</li>
          <li>&#10003; Up to <strong>${num(L.autoresponders.free)} autoresponders</strong></li>
          <li>&#10003; Up to <strong>${num(L.shopItems.free)} economy shop items</strong></li>
          <li>&#10003; Up to <strong>${num(L.modmailSnippets.free)} ModMail snippets</strong></li>
          <li>&#10003; Up to <strong>${num(L.automodWords.free)} automod blocked words</strong></li>
        </ul>
      </div>
      <div>
        <a class="btn block" href="${inviteUrl}">Add Thalor to Discord</a>
        <p class="faint center">No credit card required</p>
      </div>
    </div>

    <div class="pricing-card recommended">
      <div class="pricing-tag">${tag}</div>
      <div>
        <span class="pill ok">✦ Premium</span>
        <h2 class="pricing-price">${esc(PREMIUM_PRICE_LABEL)}</h2>
        <p class="faint">For larger servers that need doubled limits. ${onSale ? (inDiscord && webCheckout ? "Subscribe in Discord or pay on the website." : inDiscord ? "Sold as a Discord in-app subscription." : "Sold on the website.") : "Not on sale yet."}</p>
        <ul class="pricing-features">
          <li>&#10003; <strong>Everything in Free included</strong></li>
          <li>&#10003; <strong>${num(L.autoresponders.premium)} Autoresponders</strong> (${limitGain(L.autoresponders)} limit)</li>
          <li>&#10003; <strong>${num(L.shopItems.premium)} Economy shop items</strong> (${limitGain(L.shopItems)} limit)</li>
          <li>&#10003; <strong>${num(L.modmailSnippets.premium)} ModMail snippets</strong> (${limitGain(L.modmailSnippets)} limit)</li>
          <li>&#10003; <strong>${num(L.automodWords.premium)} automod blocked words</strong> and ${num(L.automodAllowlist.premium)} allowed links or invites per list</li>
          <li>&#10003; <strong>${num(L.caseHistory.premium)} cases per member</strong> in <code class="inline">/case user</code> and ${num(L.caseExport.premium)}-case CSV exports</li>
          <li>&#10003; <strong>ModMail transcripts kept ${num(L.modmailTranscriptDays.premium)} days</strong> instead of ${num(L.modmailTranscriptDays.free)}</li>
          <li>&#10003; <strong>+${num(L.dailyBonusPercent.premium)}% <code class="inline">/daily</code> coins</strong>, ${num(L.dailyQuests.premium)} daily quests and two extra leaderboards</li>
          <li>&#10003; <strong>✦ Premium badge</strong> in <code class="inline">/help</code> and dashboard</li>
          <li>&#10003; <strong>Cancel anytime:</strong> in your Discord settings, or on the dashboard if you paid on the website</li>
          <li>&#10003; Supports Thalor&#39;s hosting, uptime &amp; development</li>
        </ul>
      </div>
      <div>
        ${premiumCta}
      </div>
    </div>
  </div>

  <section class="panel-card" aria-labelledby="limits-table-h">
    <h2 id="limits-table-h">Free and Premium limits</h2>
    <p>Every feature stays free. Premium only raises these server-wide capacities:</p>
    <div class="table-wrap">
      <table class="limits-table">
        <caption>Numbers come straight from the limits the bot enforces. Going back to free deletes nothing.</caption>
        <thead>
          <tr>
            <th scope="col">Limit</th>
            <th scope="col">Free</th>
            <th scope="col">Premium</th>
          </tr>
        </thead>
        <tbody>
          ${limitRowsHtml()}
        </tbody>
      </table>
    </div>
  </section>

  <section class="panel-card" aria-labelledby="billing-summary-h">
    <h2 id="billing-summary-h">Billing &amp; refund policy</h2>
    <p class="billing-status">${billingStatusHtml(inDiscord, webCheckout)}</p>
    <p>${DISCORD_BILLING_HTML}</p>
    <p>${webBillingHtml(supportUrl)}</p>
    <p class="faint">Full details: <a href="/premium">Thalor Premium</a>, the <a href="/refunds">Refund Policy</a> and the <a href="/terms#premium">Terms of Service</a>.</p>
  </section>

  <section aria-labelledby="faq-h">
    <h2 id="faq-h">Questions</h2>
    ${faqBlock(faqs)}
  </section>
  ${endNote(cfg, "<strong>Start free.</strong> Add Thalor now; Premium is optional and never needed to use a feature.")}
</div>`;

  return page(cfg, {
    title: "Pricing | Thalor",
    description: `Thalor is a free Discord moderation bot with every feature included. Optional Premium is ${PREMIUM_PRICE_LABEL} per server for higher limits and a badge.`,
    path: "/pricing",
    body,
    faqs,
  });
}
