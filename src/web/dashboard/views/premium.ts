/**
 * Premium page (/dashboard/:guildId/premium). Open to every member of the
 * server, not only staff: staff see it inside the usual sidebar layout,
 * members on a plain page.
 *
 * Premium is sold two ways, each shown only when configured: a "Subscribe in
 * Discord" link (the Discord SKU) and a "Pay on the website" button, a plain
 * form POST to .../checkout that answers with a 303 to Stripe's hosted
 * checkout (so the page loads no Stripe.js). For a subscription bought on the
 * website, the buyer gets Stripe billing-portal buttons, even when the server
 * also has a Discord subscription.
 * While Premium is in Alpha the page is always on, carries an Alpha label and
 * a setup checklist, and without the SKU offers alpha access by request in the
 * support server instead of a Subscribe button.
 * No inline scripts or styles.
 */
import { escapeHtml as esc, type SiteConfig } from "../../pages";
import type { GuildSummary } from "../botView";
import { PREMIUM_BADGE, PREMIUM_GRACE_DAYS, PREMIUM_LIMITS, PREMIUM_PRICE_LABEL, num, type PremiumLimitKey } from "../../../config/premium";
import { COMING_SOON, DISCORD_BILLING_HTML, HOW_TO_SUBSCRIBE_HTML, PAY_ON_WEBSITE_LABEL, SUBSCRIBE_IN_DISCORD_LABEL, type DiscordPremiumOffer } from "../../pages/billingCopy";
import { safeUrl } from "../../pages/shared";
import { entitlementActive } from "../../../services/premiumState";
import { graceEndsAt, type Entitlement } from "../../../services/premiumState";
import { type GuildContext, type Viewer, csrfField, fmtDate, head, notice, relTime, shell } from "./layout";
import { modulePage } from "./parts";
import { pill, summaryStrip } from "./moduleKit";
import { PREMIUM_ALPHA_LABEL, isAlphaGrant, isPremiumAlpha } from "../../../config/premiumAlpha";
import { supportServerUrl } from "../../../config/links";
import { alphaRequestCtaHtml, premiumSetupCard } from "./premiumOnboarding";

export interface PremiumView {
  guild: GuildSummary;
  viewer: Viewer;
  /** Present when the viewer manages the server (sidebar layout). */
  ctx?: GuildContext;
  premium: boolean;
  entitlement: Entitlement | null;
  /** Where to subscribe in Discord, or null while the Discord SKU isn't configured (the option is hidden). */
  discord: DiscordPremiumOffer | null;
  /** Whether Stripe web checkout is on (full Stripe config), so "Pay on the website" is shown. */
  webCheckout?: boolean;
  /** The server's website (Stripe) subscription, if any, even when another entitlement is primary. */
  webEntitlement?: Entitlement | null;
  /** Display name of the website subscription's buyer, if the bot knows them. */
  webBuyerName?: string | null;
  /** Whether Stripe is configured, so a website subscriber can open Stripe's billing portal. */
  stripePortal: boolean;
  /** Display name of the buyer, if the bot knows them. */
  buyerName: string | null;
  noticeCode: string | null;
  /** Support server invite for alpha access requests; defaults to SUPPORT_SERVER_URL. */
  supportUrl?: string;
}

function statusPill(v: PremiumView): string {
  const e = v.entitlement;
  if (v.premium && e?.status === "past_due") return pill("Payment failed: in grace period", "warn");
  if (v.premium && e?.cancelAt) return pill("On until it ends", "warn");
  if (v.premium && isAlphaGrant(e)) return pill(`${PREMIUM_BADGE} (alpha access)`, "ok");
  if (v.premium) return pill(PREMIUM_BADGE, "ok");
  if (e?.status === "paused") return pill("Paused", "off");
  if (e?.status === "incomplete") return pill("Payment pending", "off");
  return pill("Not active", "off");
}

function statusText(v: PremiumView): string {
  const e = v.entitlement;
  if (!e) return "This server doesn't have Premium yet.";
  if (isAlphaGrant(e)) {
    if (v.premium) return e.cancelAt ? `Alpha access is on until ${fmtDate(e.cancelAt)}.` : "Alpha access is on.";
    return "Alpha access for this server has ended. Nothing it unlocked was deleted; you just can't add more past the free limits.";
  }
  if (v.premium && e.status === "past_due") {
    const end = graceEndsAt(e);
    return `The last renewal payment failed. Premium stays on until ${end ? fmtDate(end) : `${PREMIUM_GRACE_DAYS} days after it failed`} while the payment is retried. The buyer can update the payment method${isStripeSubscription(e) ? " below" : " in Discord"}.`;
  }
  if (v.premium && e.cancelAt) return `Cancelled. Premium stays on until ${fmtDate(e.cancelAt)}, then ends.`;
  if (v.premium) return e.currentPeriodEnd ? `Active. Renews ${fmtDate(e.currentPeriodEnd)}.` : "Active.";
  if (e.status === "paused") return "Premium is paused.";
  if (e.status === "incomplete") return "The payment hasn't cleared yet. Premium turns on as soon as Stripe confirms it.";
  return "Premium has ended for this server. Nothing it unlocked was deleted; you just can't add more past the free limits.";
}

/** Where each limit is used: a dashboard page under the server, or a slash command. */
export const PREMIUM_LIMIT_WHERE: Record<PremiumLimitKey, { page?: string; text: string }> = {
  autoresponders: { page: "autoresponders", text: "Autoresponders" },
  shopItems: { page: "economy", text: "Economy" },
  modmailSnippets: { page: "modmail", text: "ModMail" },
  automodWords: { page: "settings/automod#am-words", text: "Automod" },
  automodAllowlist: { page: "settings/automod#am-links", text: "Automod" },
  caseHistory: { text: "/case user" },
  caseExport: { page: "cases", text: "Cases, and /case export" },
  modmailTranscriptDays: { page: "modmail", text: "ModMail" },
  dailyQuests: { text: "/quests" },
  transactionHistory: { text: "/transactions" },
  dailyBonusPercent: { text: "/daily" },
  stickyMessages: { text: "/sticky" },
};

function benefitsTable(guildId: string): string {
  const where = (key: PremiumLimitKey) => {
    const w = PREMIUM_LIMIT_WHERE[key];
    return w.page ? `<a href="/dashboard/${esc(guildId)}/${esc(w.page)}">${esc(w.text)}</a>` : `<code class="inline">${esc(w.text)}</code>`;
  };
  const rows = (Object.keys(PREMIUM_LIMITS) as PremiumLimitKey[]).map(key => {
    const l = PREMIUM_LIMITS[key];
    return `<tr><td data-label="Limit">${esc(l.label)}</td><td data-label="Free">${num(l.free)}</td><td data-label="Premium"><strong>${num(l.premium)}</strong></td><td data-label="Where">${where(key)}</td></tr>`;
  }).join("");
  return `<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">Limit</th><th scope="col">Free</th><th scope="col">Premium</th><th scope="col">Where</th></tr></thead>
    <tbody>${rows}<tr><td data-label="Limit">Premium badge in /help and on the dashboard</td><td data-label="Free">—</td><td data-label="Premium"><strong>Yes</strong></td><td data-label="Where">Overview</td></tr></tbody></table></div>`;
}

/** How the server's Premium was obtained, in words: Discord, the website (Stripe) or an alpha grant. */
export function premiumSource(e: Entitlement): string {
  if (isAlphaGrant(e)) return "Alpha access from the Thalor team";
  if (isStripeSubscription(e)) return "The Thalor website (Stripe)";
  return "Discord";
}

/** A subscription bought on the website through Stripe (not a Discord entitlement or an alpha grant). */
export function isStripeSubscription(e: Entitlement | null): boolean {
  return Boolean(e && !e.subscriptionId.startsWith("discord_") && !isAlphaGrant(e) && e.customerId && !e.customerId.startsWith("discord_"));
}

/** Stripe billing-portal buttons for the buyer of a website subscription, or who bought it for everyone else. */
function webSubscriptionControls(v: PremiumView, e: Entitlement): string {
  const base = `/dashboard/${esc(v.guild.id)}/premium`;
  const isBuyer = e.userId === v.viewer.userId;
  if (isBuyer && v.stripePortal) {
    const portal = (action: string, label: string, cls: string, confirm?: string) => `<form class="inline-form" method="post" action="${base}/portal"${confirm ? ` data-confirm="${esc(confirm)}"` : ""}>
        ${csrfField(v.viewer)}<input type="hidden" name="action" value="${action}"><button class="btn ${cls}" type="submit">${esc(label)}</button></form>`;
    return `<div class="btn-row" data-premium-portal>${portal("overview", "Manage billing", "")}${e.status === "past_due" ? portal("payment", "Update payment method", "ghost") : ""}${e.cancelAt ? "" : portal("cancel", "Cancel subscription", "ghost danger", "Cancel Premium for this server? It stays on until the end of the month already paid for.")}</div>
      <p class="faint">Bought on the website. These open Stripe's billing portal, where you can see invoices, change your card or cancel.</p>`;
  }
  const name = v.webBuyerName ?? (e === v.entitlement ? v.buyerName : null);
  return `<p class="muted">Bought on the website by ${name ? `<strong>${esc(name)}</strong>` : "another member"}. Only they can manage or cancel that subscription.</p>`;
}

/** "Subscribe in Discord" and/or "Pay on the website" (a form POST to Stripe checkout), each only when configured. */
export function dashboardPremiumCtaHtml(v: Pick<PremiumView, "guild" | "viewer" | "discord" | "webCheckout">): string {
  const parts: string[] = [];
  if (v.discord) {
    parts.push(`<div class="btn-row"><a class="btn" data-premium-discord href="${safeUrl(v.discord.storeUrl)}" rel="noopener noreferrer" target="_blank">${SUBSCRIBE_IN_DISCORD_LABEL}</a></div>
      <p class="faint">${HOW_TO_SUBSCRIBE_HTML} Discord handles billing, cancellation and refunds.</p>`);
  }
  if (v.webCheckout) {
    parts.push(`<form class="inline-form" method="post" action="/dashboard/${esc(v.guild.id)}/premium/checkout" data-premium-web>
        ${csrfField(v.viewer)}<button class="btn${v.discord ? " ghost" : ""}" type="submit">${PAY_ON_WEBSITE_LABEL} (${esc(PREMIUM_PRICE_LABEL)})</button></form>
      <p class="faint">Opens Stripe's secure checkout for this server; Thalor never sees your card details. You manage or cancel it here afterwards. By subscribing you agree to the <a href="/terms#premium">terms</a>.</p>`);
  }
  if (!parts.length) {
    return `<p class="notice" data-premium-coming-soon><strong>${COMING_SOON}.</strong> Thalor Premium is not on sale yet. Everything Thalor does is free in the meantime.</p>`;
  }
  return parts.join("\n      ");
}

function actions(v: PremiumView): string {
  const e = v.entitlement;
  const at = new Date();
  const web = v.webEntitlement !== undefined ? v.webEntitlement : (isStripeSubscription(e) ? e : null);
  if (v.premium) {
    if (isAlphaGrant(e)) {
      return `<p class="muted">Alpha access was granted by the Thalor team${v.buyerName ? ` (<strong>${esc(v.buyerName)}</strong>)` : ""}. Nothing is charged. Ask in the support server if you need it extended.</p>`;
    }
    const out: string[] = [];
    if (e && !isStripeSubscription(e)) {
      out.push(`<p class="muted">Subscribed in Discord${v.buyerName ? ` by <strong>${esc(v.buyerName)}</strong>` : ""}. Whoever subscribed manages or cancels it from the Subscriptions section of their Discord settings.</p>
      <p class="faint">${DISCORD_BILLING_HTML}</p>`);
    }
    // The website subscription: shown when it is the primary one, or when it is still running next to a Discord one.
    if (web && (web === e || entitlementActive(web, at) || web.status === "past_due")) out.push(webSubscriptionControls(v, web));
    return out.join("\n      ");
  }
  if (!v.discord && !v.webCheckout && isPremiumAlpha()) return alphaRequestCtaHtml(v.supportUrl || supportServerUrl());
  return dashboardPremiumCtaHtml(v);
}

export function renderPremiumPage(cfg: SiteConfig, v: PremiumView): string {
  const e = v.entitlement;
  const stats = summaryStrip([
    { label: "Status", value: "", html: statusPill(v) },
    { label: "Price", value: `${PREMIUM_PRICE_LABEL} per server` },
    ...(isPremiumAlpha() ? [{ label: "Stage", value: "", html: pill(PREMIUM_ALPHA_LABEL, "warn") }] : []),
    ...(e?.currentPeriodEnd && v.premium && !(e.status === "past_due") ? [{ label: e.cancelAt ? "Ends" : "Renews", value: "", html: `${relTime(e.cancelAt ?? e.currentPeriodEnd)}<span class="visually-hidden"> (${esc(fmtDate(e.cancelAt ?? e.currentPeriodEnd))})</span>`, hint: fmtDate(e.cancelAt ?? e.currentPeriodEnd) }] : []),
    ...(e && v.premium && e.status === "past_due" && graceEndsAt(e) ? [{ label: "Grace period ends", value: "", html: relTime(graceEndsAt(e)!), hint: fmtDate(graceEndsAt(e)!), tone: "warn" as const }] : []),
    ...(e ? [{ label: "Bought through", value: premiumSource(e), hint: e.createdAt instanceof Date && !Number.isNaN(e.createdAt.getTime()) ? `Since ${fmtDate(e.createdAt).slice(0, 10)}` : undefined }] : []),
  ], "Premium summary");
  const setup = isPremiumAlpha() ? premiumSetupCard({ premium: v.premium, entitlement: e, discord: v.discord, web: Boolean(v.webCheckout), supportUrl: v.supportUrl || supportServerUrl() }) : "";
  const body = `${notice(v.noticeCode)}${stats}${setup}
  <section class="panel-card" aria-labelledby="pr-status-h"><h2 id="pr-status-h">This server</h2>
    <p>${esc(statusText(v))}</p>
    ${actions(v)}
  </section>
  <section class="panel-card" aria-labelledby="pr-adds-h"><h2 id="pr-adds-h">What Premium adds</h2>
    ${benefitsTable(v.guild.id)}
    <p class="faint">Every feature stays free; Premium only raises these limits. If it ends, nothing is deleted. <a href="/premium">More about Premium</a>.</p>
  </section>`;
  const lead = isPremiumAlpha()
    ? `Thalor Premium (${PREMIUM_ALPHA_LABEL}) for this server: higher limits and a badge. It is new, so details may change.`
    : `Thalor Premium for this server: higher limits and a badge. Anyone in the server can ${v.discord && v.webCheckout ? "subscribe in Discord or pay on the website" : v.webCheckout ? "buy it on the website" : "subscribe in Discord"}.`;
  const path = `/dashboard/${v.guild.id}/premium`;
  if (v.ctx) {
    return modulePage(cfg, v.ctx, { active: "premium", title: "Premium", lead, path, body });
  }
  return shell(cfg, {
    title: `Premium, ${v.guild.name}`,
    path,
    body: `<div class="wrap m-wrap">${head("Premium", lead)}<main>${body}</main></div>`,
    viewer: v.viewer,
  });
}
