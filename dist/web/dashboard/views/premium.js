"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PREMIUM_LIMIT_WHERE = void 0;
exports.isStripeSubscription = isStripeSubscription;
exports.renderPremiumPage = renderPremiumPage;
/**
 * Premium page (/dashboard/:guildId/premium). Open to every member of the
 * server, not only staff: staff see it inside the usual sidebar layout,
 * members on a plain page.
 *
 * Premium is sold only as a Discord in-app subscription: the page shows a
 * "Subscribe in Discord" link (or "Coming soon on Discord") and never a web
 * checkout, and it loads no Stripe.js. For a subscription bought earlier on
 * the website, the buyer still gets Stripe billing-portal buttons.
 * While Premium is in Alpha the page is always on, carries an Alpha label and
 * a setup checklist, and without the SKU offers alpha access by request in the
 * support server instead of a Subscribe button.
 * No inline scripts or styles.
 */
const pages_1 = require("../../pages");
const premium_1 = require("../../../config/premium");
const billingCopy_1 = require("../../pages/billingCopy");
const premiumState_1 = require("../../../services/premiumState");
const layout_1 = require("./layout");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const premiumAlpha_1 = require("../../../config/premiumAlpha");
const links_1 = require("../../../config/links");
const premiumOnboarding_1 = require("./premiumOnboarding");
function statusPill(v) {
    const e = v.entitlement;
    if (v.premium && e?.status === "past_due")
        return (0, moduleKit_1.pill)("Payment failed: in grace period", "warn");
    if (v.premium && e?.cancelAt)
        return (0, moduleKit_1.pill)("On until it ends", "warn");
    if (v.premium && (0, premiumAlpha_1.isAlphaGrant)(e))
        return (0, moduleKit_1.pill)(`${premium_1.PREMIUM_BADGE} (alpha access)`, "ok");
    if (v.premium)
        return (0, moduleKit_1.pill)(premium_1.PREMIUM_BADGE, "ok");
    if (e?.status === "paused")
        return (0, moduleKit_1.pill)("Paused", "off");
    return (0, moduleKit_1.pill)("Not active", "off");
}
function statusText(v) {
    const e = v.entitlement;
    if (!e)
        return "This server doesn't have Premium yet.";
    if ((0, premiumAlpha_1.isAlphaGrant)(e)) {
        if (v.premium)
            return e.cancelAt ? `Alpha access is on until ${(0, layout_1.fmtDate)(e.cancelAt)}.` : "Alpha access is on.";
        return "Alpha access for this server has ended. Nothing it unlocked was deleted; you just can't add more past the free limits.";
    }
    if (v.premium && e.status === "past_due") {
        const end = (0, premiumState_1.graceEndsAt)(e);
        return `The last renewal payment failed. Premium stays on until ${end ? (0, layout_1.fmtDate)(end) : `${premium_1.PREMIUM_GRACE_DAYS} days after it failed`} while Stripe retries it. The buyer can update the payment method below.`;
    }
    if (v.premium && e.cancelAt)
        return `Cancelled. Premium stays on until ${(0, layout_1.fmtDate)(e.cancelAt)}, then ends.`;
    if (v.premium)
        return e.currentPeriodEnd ? `Active. Renews ${(0, layout_1.fmtDate)(e.currentPeriodEnd)}.` : "Active.";
    if (e.status === "paused")
        return "Premium is paused.";
    return "Premium has ended for this server. Nothing it unlocked was deleted; you just can't add more past the free limits.";
}
/** Where each limit is used: a dashboard page under the server, or a slash command. */
exports.PREMIUM_LIMIT_WHERE = {
    autoresponders: { page: "autoresponders", text: "Autoresponders" },
    shopItems: { page: "economy", text: "Economy" },
    modmailSnippets: { page: "modmail", text: "ModMail" },
    automodWords: { page: "settings/automod#am-words", text: "Automod" },
    automodAllowlist: { page: "settings/automod#am-links", text: "Automod" },
    caseHistory: { text: "/case user" },
    caseExport: { page: "cases", text: "Cases, and /case export" },
    modmailTranscriptDays: { page: "modmail", text: "ModMail" },
};
function benefitsTable(guildId) {
    const where = (key) => {
        const w = exports.PREMIUM_LIMIT_WHERE[key];
        return w.page ? `<a href="/dashboard/${(0, pages_1.escapeHtml)(guildId)}/${(0, pages_1.escapeHtml)(w.page)}">${(0, pages_1.escapeHtml)(w.text)}</a>` : `<code class="inline">${(0, pages_1.escapeHtml)(w.text)}</code>`;
    };
    const rows = Object.keys(premium_1.PREMIUM_LIMITS).map(key => {
        const l = premium_1.PREMIUM_LIMITS[key];
        return `<tr><td data-label="Limit">${(0, pages_1.escapeHtml)(l.label)}</td><td data-label="Free">${(0, premium_1.num)(l.free)}</td><td data-label="Premium"><strong>${(0, premium_1.num)(l.premium)}</strong></td><td data-label="Where">${where(key)}</td></tr>`;
    }).join("");
    return `<div class="table-wrap"><table class="data-table"><thead><tr><th scope="col">Limit</th><th scope="col">Free</th><th scope="col">Premium</th><th scope="col">Where</th></tr></thead>
    <tbody>${rows}<tr><td data-label="Limit">Premium badge in /help and on the dashboard</td><td data-label="Free">—</td><td data-label="Premium"><strong>Yes</strong></td><td data-label="Where">Overview</td></tr></tbody></table></div>`;
}
/** A subscription bought earlier on the website through Stripe (not a Discord entitlement). */
function isStripeSubscription(e) {
    return Boolean(e && !e.subscriptionId.startsWith("discord_") && e.customerId && !e.customerId.startsWith("discord_"));
}
function actions(v) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(v.guild.id)}/premium`;
    const e = v.entitlement;
    if (v.premium) {
        if ((0, premiumAlpha_1.isAlphaGrant)(e)) {
            return `<p class="muted">Alpha access was granted by the Aegis team${v.buyerName ? ` (<strong>${(0, pages_1.escapeHtml)(v.buyerName)}</strong>)` : ""}. Nothing is charged. Ask in the support server if you need it extended.</p>`;
        }
        if (!isStripeSubscription(e)) {
            return `<p class="muted">Subscribed in Discord${v.buyerName ? ` by <strong>${(0, pages_1.escapeHtml)(v.buyerName)}</strong>` : ""}. Whoever subscribed manages or cancels it from the Subscriptions section of their Discord settings.</p>
      <p class="faint">${billingCopy_1.DISCORD_BILLING_HTML}</p>`;
        }
        const isBuyer = Boolean(e && e.userId === v.viewer.userId);
        if (isBuyer && v.stripePortal) {
            const portal = (action, label, cls, confirm) => `<form class="inline-form" method="post" action="${base}/portal"${confirm ? ` data-confirm="${(0, pages_1.escapeHtml)(confirm)}"` : ""}>
        ${(0, layout_1.csrfField)(v.viewer)}<input type="hidden" name="action" value="${action}"><button class="btn ${cls}" type="submit">${(0, pages_1.escapeHtml)(label)}</button></form>`;
            return `<div class="btn-row">${portal("overview", "Manage billing", "")}${e?.status === "past_due" ? portal("payment", "Update payment method", "ghost") : ""}${e?.cancelAt ? "" : portal("cancel", "Cancel subscription", "ghost danger", "Cancel Premium for this server? It stays on until the end of the month already paid for.")}</div>
      <p class="faint">This subscription was bought on the website before Premium moved to Discord. These open Stripe's billing portal, where you can see invoices, change your card or cancel.</p>`;
        }
        return `<p class="muted">Bought by ${v.buyerName ? `<strong>${(0, pages_1.escapeHtml)(v.buyerName)}</strong>` : "another member"}. Only they can manage or cancel the subscription.</p>`;
    }
    if (!v.discord && (0, premiumAlpha_1.isPremiumAlpha)())
        return (0, premiumOnboarding_1.alphaRequestCtaHtml)(v.supportUrl || (0, links_1.supportServerUrl)());
    return (0, billingCopy_1.discordCtaHtml)(v.discord);
}
function renderPremiumPage(cfg, v) {
    const e = v.entitlement;
    const stats = (0, moduleKit_1.summaryStrip)([
        { label: "Status", value: "", html: statusPill(v) },
        { label: "Price", value: `${premium_1.PREMIUM_PRICE_LABEL} per server` },
        ...((0, premiumAlpha_1.isPremiumAlpha)() ? [{ label: "Stage", value: "", html: (0, moduleKit_1.pill)(premiumAlpha_1.PREMIUM_ALPHA_LABEL, "warn") }] : []),
        ...(e?.currentPeriodEnd && v.premium ? [{ label: e.cancelAt ? "Ends" : "Renews", value: (0, layout_1.fmtDate)(e.cancelAt ?? e.currentPeriodEnd) }] : []),
    ], "Premium summary");
    const setup = (0, premiumAlpha_1.isPremiumAlpha)() ? (0, premiumOnboarding_1.premiumSetupCard)({ premium: v.premium, entitlement: e, discord: v.discord, supportUrl: v.supportUrl || (0, links_1.supportServerUrl)() }) : "";
    const body = `${(0, layout_1.notice)(v.noticeCode)}${stats}${setup}
  <section class="panel-card" aria-labelledby="pr-status-h"><h2 id="pr-status-h">This server</h2>
    <p>${(0, pages_1.escapeHtml)(statusText(v))}</p>
    ${actions(v)}
  </section>
  <section class="panel-card" aria-labelledby="pr-adds-h"><h2 id="pr-adds-h">What Premium adds</h2>
    ${benefitsTable(v.guild.id)}
    <p class="faint">Every feature stays free; Premium only raises these limits. If it ends, nothing is deleted. <a href="/premium">More about Premium</a>.</p>
  </section>`;
    const lead = (0, premiumAlpha_1.isPremiumAlpha)()
        ? `Aegis Premium (${premiumAlpha_1.PREMIUM_ALPHA_LABEL}) for this server: higher limits and a badge. It is new, so details may change.`
        : "Aegis Premium for this server: higher limits and a badge. Anyone in the server can subscribe in Discord.";
    const path = `/dashboard/${v.guild.id}/premium`;
    if (v.ctx) {
        return (0, parts_1.modulePage)(cfg, v.ctx, { active: "premium", title: "Premium", lead, path, body });
    }
    return (0, layout_1.shell)(cfg, {
        title: `Premium, ${v.guild.name}`,
        path,
        body: `<div class="wrap m-wrap">${(0, layout_1.head)("Premium", lead)}<main>${body}</main></div>`,
        viewer: v.viewer,
    });
}
