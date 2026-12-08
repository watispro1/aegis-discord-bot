/**
 * The Premium page's "Set up Premium" checklist, shown while Premium is in
 * Alpha. Three steps, each with its done state read from the server's
 * entitlement: see what Premium adds, get it (subscribe in Discord or pay on
 * the website, or ask for alpha access in the support server while purchases
 * aren't open), and check
 * it is on. Reuses the overview's checklist styles; no inline scripts or styles.
 */
import { escapeHtml as esc, safeUrl } from "../../pages/shared";
import { PREMIUM_ALPHA_LABEL, isAlphaGrant } from "../../../config/premiumAlpha";
import type { DiscordPremiumOffer } from "../../../config/discordSku";
import type { Entitlement } from "../../../services/premiumState";
import { pill } from "./moduleKit";

export interface PremiumSetupInput {
  premium: boolean;
  entitlement: Entitlement | null;
  discord: DiscordPremiumOffer | null;
  /** Whether Stripe web checkout is on ("Pay on the website"). */
  web?: boolean;
  supportUrl: string;
}

export interface PremiumSetupStep {
  key: "learn" | "get" | "verify";
  label: string;
  /** HTML: fixed copy plus escaped or safeUrl'd values only. */
  detailHtml: string;
  done: boolean;
}

/** The three setup steps for a server. Pure. */
export function premiumSetupSteps(v: PremiumSetupInput): PremiumSetupStep[] {
  // Only an active entitlement counts. A canceled or expired one is kept on
  // record, but the server has to renew or ask again.
  const has = v.premium && Boolean(v.entitlement);
  const lapsed = !v.premium && Boolean(v.entitlement);
  const support = `<a class="text-link" href="${safeUrl(v.supportUrl)}" rel="noopener noreferrer" target="_blank">support server</a>`;
  const canBuy = Boolean(v.discord || v.web);
  const buttons = v.discord && v.web ? "Subscribe in Discord or Pay on the website buttons" : v.discord ? "Subscribe button" : "Pay on the website button";
  const getDetail = has
    ? isAlphaGrant(v.entitlement) ? "This server was given alpha access by the Thalor team." : "This server has a Premium subscription."
    : lapsed
    ? (canBuy
      ? `Premium for this server has ended. Use the ${buttons} below${v.discord ? `, or run <code class="inline">/premium</code> in the server,` : ""} to turn it back on.`
      : `Premium for this server has ended. Ask in the ${support} with your server ID if you need access again.`)
    : canBuy
    ? `Anyone in the server can use the ${buttons} below${v.discord ? `, or run <code class="inline">/premium</code> in the server` : ""}. ${v.discord && v.web ? "Discord or Stripe takes the payment." : v.discord ? "Discord takes the payment." : "Stripe takes the payment."}`
    : `Purchases open soon. During the alpha, ask in the ${support} with your server ID and a bot owner turns it on.`;
  const verifyDetail = v.premium
    ? isAlphaGrant(v.entitlement)
      ? "Alpha access is on. The higher limits apply now and the badge shows in the sidebar and in /help."
      : "Premium is on. The higher limits apply now and the badge shows in the sidebar and in /help."
    : "Once it is on, this page says Active, the sidebar shows the Premium badge and <code class=\"inline\">/premium</code> in the server shows the status.";
  return [
    { key: "learn", label: "See what Premium adds", done: true, detailHtml: "Higher caps on autoresponders, shop items, snippets, automod lists, case history and exports, and ModMail transcript storage, plus a badge. Every feature stays free." },
    { key: "get", label: canBuy ? "Subscribe" : "Request alpha access", done: has, detailHtml: getDetail },
    { key: "verify", label: "Check it is on for this server", done: v.premium, detailHtml: verifyDetail },
  ];
}

/** The checklist card. */
export function premiumSetupCard(v: PremiumSetupInput): string {
  const steps = premiumSetupSteps(v);
  const done = steps.filter(s => s.done).length;
  const items = steps.map((s, i) => `<li class="${s.done ? "info" : "warn"}" data-premium-step="${s.key}" data-done="${s.done ? "true" : "false"}">
        <span class="check-icon" aria-hidden="true">${s.done ? "✓" : i + 1}</span>
        <span><strong>${esc(s.label)}</strong> ${s.done ? pill("Done", "ok") : pill("To do", "warn")}<br><span class="muted">${s.detailHtml}</span></span>
      </li>`).join("");
  return `<section class="panel-card" aria-labelledby="pr-setup-h" data-premium-setup>
    <h2 id="pr-setup-h">Set up Premium <span class="theme-beta">${PREMIUM_ALPHA_LABEL}</span></h2>
    <p class="muted">${done} of ${steps.length} done. Premium is in alpha: limits and wording may change, and nothing is charged until purchases open.</p>
    <ul class="checklist">${items}</ul>
  </section>`;
}

/** Shown instead of a Subscribe button while purchases aren't open. HTML. */
export function alphaRequestCtaHtml(supportUrl: string): string {
  return `<p class="notice" data-premium-alpha-request><strong>Purchases open soon.</strong> During the alpha, access is by request in the <a href="${safeUrl(supportUrl)}" rel="noopener noreferrer" target="_blank">support server</a>. Everything Thalor does stays free in the meantime.</p>
      <div class="btn-row"><a class="btn ghost" href="${safeUrl(supportUrl)}" rel="noopener noreferrer" target="_blank">Request alpha access</a></div>`;
}
