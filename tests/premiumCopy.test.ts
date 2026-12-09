import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import {
  renderDocs,
  renderFeatures,
  renderPremium,
  renderPricing,
  renderPrivacy,
  renderRefunds,
  renderRoadmap,
  renderSecurity,
  renderTerms,
  renderTroubleshooting,
  renderWhy,
  type SiteConfig,
} from "../src/web/pages";
import {
  COMING_SOON,
  PAY_ON_WEBSITE_LABEL,
  SUBSCRIBE_IN_DISCORD_LABEL,
  billingStatusText,
  premiumCtaHtml,
} from "../src/web/pages/billingCopy";
import type { DiscordPremiumOffer } from "../src/config/discordSku";

const root = join(__dirname, "..");
const site: SiteConfig = {
  inviteUrl: "#",
  supportUrl: "",
  version: "test",
  contactEmail: "",
  assetVersion: "t",
};
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ");
const SKU = "123456789012345678";
const APP_ID = "223456789012345678";
const STORE_URL = `https://discord.com/application-directory/${APP_ID}/store/${SKU}`;
const offer: DiscordPremiumOffer = { storeUrl: STORE_URL, skuId: SKU };

// Billing moved from Paddle to Stripe and Discord in-app subscriptions (bot 3.15.0),
// then to Discord in-app subscriptions only (3.15.0, PR #77), and from 4.1.0 is sold
// both ways again (Discord SKU and Stripe web checkout). The changelog pages are a
// historical record and may still name Paddle, so they are not checked here.
// "(offered)" = Discord only, "(web)" = Stripe only, "(both)" = both routes.
const rendered: Record<string, string> = {
  "/premium (offered)": renderPremium(site, offer),
  "/premium (web)": renderPremium(site, null, true),
  "/premium (both)": renderPremium(site, offer, true),
  "/premium (not offered)": renderPremium(site, null),
  "/pricing (offered)": renderPricing(site, offer),
  "/pricing (web)": renderPricing(site, null, true),
  "/pricing (both)": renderPricing(site, offer, true),
  "/pricing (not offered)": renderPricing(site, null),
  "/refunds (offered)": renderRefunds(site, offer),
  "/refunds (both)": renderRefunds(site, offer, true),
  "/refunds": renderRefunds(site),
  "/terms (offered)": renderTerms(site, offer),
  "/terms (both)": renderTerms(site, offer, true),
  "/terms": renderTerms(site),
  "/privacy (offered)": renderPrivacy(site, offer),
  "/privacy (both)": renderPrivacy(site, offer, true),
  "/privacy": renderPrivacy(site),
  "/security": renderSecurity(site),
  "/roadmap": renderRoadmap(site),
  "/roadmap (offered)": renderRoadmap(site, true),
  "/docs": renderDocs(site),
  "/features": renderFeatures(site),
  "/why": renderWhy(site),
  "/troubleshooting": renderTroubleshooting(site),
};

test("no public page mentions Paddle", () => {
  for (const [path, html] of Object.entries(rendered)) {
    assert.doesNotMatch(html, /paddle/i, `${path} mentions Paddle`);
  }
});

test("no page source, README, DEPLOYMENT.md or .env.example mentions Paddle", () => {
  const pagesDir = join(root, "src", "web", "pages");
  const files = readdirSync(pagesDir)
    .filter((f) => f.endsWith(".ts"))
    .map((f) => join("src", "web", "pages", f));
  for (const f of [...files, "src/web/content.ts", "README.md", "DEPLOYMENT.md", ".env.example"]) {
    let body: string;
    try {
      body = readFileSync(join(root, f), "utf8");
    } catch {
      continue; // optional file (content.ts) not present
    }
    assert.doesNotMatch(body, /paddle/i, `${f} mentions Paddle`);
  }
});

const BILLING_PAGES = [
  "/premium (offered)",
  "/premium (web)",
  "/premium (both)",
  "/premium (not offered)",
  "/pricing (offered)",
  "/pricing (web)",
  "/pricing (both)",
  "/pricing (not offered)",
  "/refunds (offered)",
  "/refunds (both)",
  "/refunds",
  "/terms (offered)",
  "/terms (both)",
  "/terms",
];

test("billing pages describe both routes: Discord bills its subscriptions, Stripe bills website ones", () => {
  for (const path of BILLING_PAGES) {
    const t = text(rendered[path]);
    assert.ok(/in-app subscriptions?/.test(t), `${path} names Discord in-app subscriptions`);
    assert.ok(t.includes("billed by Discord"), `${path} says Discord bills a Discord subscription`);
    assert.ok(t.includes("processed by Stripe"), `${path} says Stripe processes a website subscription`);
    assert.ok(t.includes("within 14 days"), `${path} gives the website refund window`);
    assert.doesNotMatch(t, /sold only through Discord|can't be bought on the Thalor website|before Premium moved to Discord/, `${path} has no Discord-only copy`);
  }
  for (const path of ["/refunds", "/terms"]) {
    assert.ok(
      rendered[path].includes("https://discord.com/terms/paid-services-terms"),
      `${path} links Discord's Paid Services Terms`,
    );
  }
});

test("no public page loads Stripe.js or posts to a checkout itself; Pay on the website goes to the dashboard", () => {
  for (const [path, html] of Object.entries(rendered)) {
    assert.doesNotMatch(html, /\/premium\/checkout|js\.stripe\.com|checkout\.stripe\.com/, `${path} has no direct checkout`);
  }
  for (const path of ["/premium (web)", "/premium (both)", "/pricing (web)", "/pricing (both)"]) {
    assert.ok(rendered[path].includes(`data-premium-web href="/dashboard"`), `${path} links Pay on the website to the dashboard`);
  }
});

test("each purchase option shows only when configured; Coming soon with no price CTA when neither is", () => {
  for (const path of ["/premium (offered)", "/pricing (offered)", "/premium (both)", "/pricing (both)"]) {
    const html = rendered[path];
    assert.ok(html.includes(`href="${STORE_URL}"`), `${path} links the SKU's Discord store page`);
    assert.ok(html.includes(SUBSCRIBE_IN_DISCORD_LABEL), `${path} says Subscribe in Discord`);
    assert.ok(text(html).includes("open Thalor's profile"), `${path} has the how-to copy`);
    assert.ok(!html.includes("data-premium-coming-soon"), `${path} is not coming soon`);
  }
  for (const path of ["/premium (offered)", "/pricing (offered)"]) {
    assert.ok(!rendered[path].includes(PAY_ON_WEBSITE_LABEL), `${path} hides Pay on the website without Stripe`);
    assert.ok(text(rendered[path]).includes(billingStatusText(true, false)), `${path} carries the Discord-only status`);
  }
  for (const path of ["/premium (web)", "/pricing (web)"]) {
    const html = rendered[path];
    assert.ok(html.includes(PAY_ON_WEBSITE_LABEL), `${path} says Pay on the website`);
    assert.ok(!html.includes("application-directory") && !html.includes(SUBSCRIBE_IN_DISCORD_LABEL), `${path} hides the Discord option without the SKU`);
    assert.ok(text(html).includes(billingStatusText(false, true)), `${path} carries the web-only status`);
  }
  for (const path of ["/premium (both)", "/pricing (both)"]) {
    assert.ok(rendered[path].includes(PAY_ON_WEBSITE_LABEL), `${path} offers both`);
    assert.ok(text(rendered[path]).includes(billingStatusText(true, true)), `${path} carries the both-routes status`);
  }
  for (const path of ["/premium (not offered)", "/pricing (not offered)"]) {
    const html = rendered[path];
    assert.ok(text(html).includes(COMING_SOON), `${path} says Coming soon`);
    assert.ok(!html.includes("application-directory"), `${path} has no store link`);
    assert.ok(!html.includes("data-premium-discord") && !html.includes("data-premium-web"), `${path} has no purchase button`);
    assert.ok(text(html).includes(billingStatusText(false, false)), `${path} carries the not-on-sale status`);
  }
});

test("premiumCtaHtml renders both buttons, one, or neither", () => {
  const both = premiumCtaHtml(offer, true);
  assert.ok(both.includes("data-premium-discord") && both.includes("data-premium-web"));
  assert.ok(both.indexOf("data-premium-discord") < both.indexOf("data-premium-web"), "Discord first");
  assert.ok(premiumCtaHtml(offer, false).includes("data-premium-discord") && !premiumCtaHtml(offer, false).includes("data-premium-web"));
  assert.ok(!premiumCtaHtml(null, true).includes("data-premium-discord") && premiumCtaHtml(null, true).includes("data-premium-web"));
  assert.ok(premiumCtaHtml(null, false).includes("data-premium-coming-soon"));
});

test("'in development / not for sale' wording is gone where it would be false", () => {
  for (const [path, html] of Object.entries(rendered)) {
    assert.doesNotMatch(text(html), /in development and not for sale|In Development · Not for Sale|Stripe \(checkout/, path);
  }
  for (const path of ["/premium (offered)", "/premium (web)", "/premium (both)", "/pricing (offered)", "/pricing (web)", "/pricing (both)", "/refunds (offered)", "/refunds (both)", "/terms (offered)", "/terms (both)", "/privacy (offered)", "/privacy (both)"]) {
    assert.doesNotMatch(text(rendered[path]), /not on sale yet|coming soon/i, `${path} is on sale`);
  }
  for (const path of ["/premium (not offered)", "/pricing (not offered)", "/refunds", "/terms", "/privacy", "/roadmap"]) {
    assert.match(text(rendered[path]), /not on sale yet/, `${path} says it isn't on sale yet`);
  }
  assert.ok(rendered["/roadmap"].includes('id="premium"'), "roadmap lists Premium while it isn't on sale");
  assert.ok(!rendered["/roadmap (offered)"].includes('id="premium"'), "and drops it once it is");
});

test("the price is $4.99 everywhere it is stated", () => {
  for (const [path, html] of Object.entries(rendered)) {
    assert.doesNotMatch(text(html), /\$5(?![.\d])|USD 5\.00/, `${path} has no $5 price`);
  }
  for (const path of ["/premium (offered)", "/pricing (offered)", "/terms (offered)"]) {
    assert.ok(text(rendered[path]).includes("$4.99"), `${path} shows $4.99`);
  }
});

test("DEPLOYMENT.md and .env.example document automatic web checkout and the $4.99 price", () => {
  const deployment = readFileSync(join(root, "DEPLOYMENT.md"), "utf8");
  const env = readFileSync(join(root, ".env.example"), "utf8");
  for (const [name, body] of [["DEPLOYMENT.md", deployment], [".env.example", env]] as const) {
    assert.doesNotMatch(body, /WEB_CHECKOUT_ENABLED/, `${name} no longer documents the removed constant`);
    assert.ok(/4\.99/.test(body), `${name} states the $4.99 price`);
    assert.doesNotMatch(body, /\$5\/month|USD 5\.00/, `${name} has no $5 price`);
    assert.ok(body.includes("STRIPE_WEBHOOK_SECRET"), `${name} lists the Stripe settings`);
  }
});
