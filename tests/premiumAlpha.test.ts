/**
 * Premium Alpha: the stage switch, hand-granted alpha access, the dashboard
 * setup checklist and alpha copy, and the bot-side /premium and /developer
 * pieces. In-memory store; no Discord or Stripe calls.
 */
import { test, after } from "node:test";
import assert from "node:assert/strict";
import {
  ALPHA_GRANT_PREFIX, MAX_ALPHA_GRANT_DAYS, PREMIUM_STAGE, alphaGrantDays, alphaGrantEntitlement, alphaSuffix,
  isAlphaGrant, isPremiumAlpha, premiumDashboardEnabled,
} from "../src/config/premiumAlpha";
import { entitlementActive } from "../src/services/premiumState";
import { memoryPremiumStore } from "../src/services/premiumStore";
import { isPremium, setPremiumStore } from "../src/services/premium";
import { grantAlphaPremium, revokeAlphaPremium } from "../src/services/premiumAlpha";
import { premiumSetupSteps, premiumSetupCard, alphaRequestCtaHtml } from "../src/web/dashboard/views/premiumOnboarding";
import { renderPremiumPage } from "../src/web/dashboard/views/premium";
import { premiumSetupHint } from "../src/web/dashboard/views/gettingStarted";
import { command as premiumCommand, howToGetLine, premiumStatusLine } from "../src/commands/general/premium";
import { command as developerCommand } from "../src/commands/developer/developer";
import { premiumGrantReply } from "../src/commands/developer/parts/premiumGrant";
import type { SiteConfig } from "../src/web/pages";
import type { GuildContext } from "../src/web/dashboard/views/layout";

const GUILD = "800000000000000001", OWNER = "900000000000000009", SUPPORT = "https://discord.gg/kyRXD5S89N";
const DAY = 86_400_000;
const site: SiteConfig = { inviteUrl: "#", supportUrl: SUPPORT, version: "test", contactEmail: "", assetVersion: "t" };
const guild = { id: GUILD, name: "Alpha <i>Server</i>", memberCount: 5, iconUrl: null };
const viewer = { userId: "900000000000000002", username: "m", globalName: null, csrf: "c" };
const offer = { storeUrl: "https://discord.com/application-directory/223456789012345678/store/123456789012345678", skuId: "123456789012345678" };

after(() => setPremiumStore(null));

test("Premium ships in Alpha, and the dashboard page is on in Alpha even with no Discord or Stripe env", () => {
  assert.equal(PREMIUM_STAGE, "alpha");
  assert.equal(isPremiumAlpha(), true);
  assert.equal(premiumDashboardEnabled({}), true);
  assert.equal(premiumDashboardEnabled({}, "general"), false, "after Alpha, empty env hides it again");
  assert.equal(premiumDashboardEnabled({ DISCORD_PREMIUM_SKU_ID: offer.skuId, DISCORD_APPLICATION_ID: "223456789012345678" }, "general"), true);
  assert.equal(alphaSuffix(), " (Alpha)");
  assert.equal(alphaSuffix("general"), "");
});

test("an alpha grant is active for exactly the granted days, then ends; days are clamped", () => {
  const now = new Date("2026-11-29T12:00:00Z");
  const e = alphaGrantEntitlement(GUILD, OWNER, 30, now);
  assert.equal(e.subscriptionId, `${ALPHA_GRANT_PREFIX}${GUILD}`);
  assert.equal(e.customerId, null, "nothing to bill");
  assert.ok(isAlphaGrant(e));
  assert.equal(e.cancelAt?.getTime(), now.getTime() + 30 * DAY);
  assert.equal(entitlementActive(e, new Date(now.getTime() + 30 * DAY - 1000)), true);
  assert.equal(entitlementActive(e, new Date(now.getTime() + 30 * DAY + 1000)), false, "grace does not stretch it");
  assert.equal(alphaGrantDays(0), 30);
  assert.equal(alphaGrantDays(-5), 30);
  assert.equal(alphaGrantDays(1000), MAX_ALPHA_GRANT_DAYS);
  assert.equal(alphaGrantDays(null), 30);
  assert.equal(isAlphaGrant({ subscriptionId: "discord_1" }), false);
});

test("granting and revoking alpha access flips isPremium at once and keeps one row per server", async () => {
  const store = memoryPremiumStore();
  setPremiumStore(store);
  assert.equal(await isPremium(GUILD), false);
  const g = await grantAlphaPremium(GUILD, OWNER, 7, store);
  assert.ok(g.ok);
  assert.equal(await isPremium(GUILD), true, "cache cleared on grant");
  await grantAlphaPremium(GUILD, OWNER, 14, store);
  assert.equal((await store.forGuild(GUILD)).length, 1, "a second grant replaces the first");
  const r = await revokeAlphaPremium(GUILD, store);
  assert.ok(r.ok);
  assert.equal(await isPremium(GUILD), false, "cache cleared on revoke");
  assert.deepEqual(await revokeAlphaPremium(GUILD, store), { ok: false, reason: "not_granted" });
  assert.deepEqual(await grantAlphaPremium("not-an-id", OWNER, 7, store), { ok: false, reason: "bad_guild" });
});

test("setup checklist: request alpha access without the SKU, Subscribe with it, verify when on", () => {
  const none = premiumSetupSteps({ premium: false, entitlement: null, discord: null, supportUrl: SUPPORT });
  assert.deepEqual(none.map(s => [s.key, s.done]), [["learn", true], ["get", false], ["verify", false]]);
  assert.equal(none[1].label, "Request alpha access");
  assert.ok(none[1].detailHtml.includes(`href="${SUPPORT}"`) && none[1].detailHtml.includes("Purchases open soon"));
  const onSale = premiumSetupSteps({ premium: false, entitlement: null, discord: offer, supportUrl: SUPPORT });
  assert.equal(onSale[1].label, "Subscribe");
  const granted = alphaGrantEntitlement(GUILD, OWNER, 30, new Date());
  const on = premiumSetupSteps({ premium: true, entitlement: granted, discord: null, supportUrl: SUPPORT });
  assert.ok(on.every(s => s.done));
  assert.match(on[2].detailHtml, /Alpha access is on/);
  const card = premiumSetupCard({ premium: false, entitlement: null, discord: null, supportUrl: SUPPORT });
  assert.ok(card.includes("data-premium-setup") && card.includes(">Alpha<") && card.includes("1 of 3 done"));
  assert.ok(alphaRequestCtaHtml("javascript:alert(1)").includes('href="#"'), "unsafe support URL is dropped");
});

test("setup checklist: a canceled or expired entitlement does not mark the get step done", () => {
  const ended = { ...alphaGrantEntitlement(GUILD, OWNER, 30, new Date()), status: "canceled" as const };
  const steps = premiumSetupSteps({ premium: false, entitlement: ended, discord: null, supportUrl: SUPPORT });
  assert.deepEqual(steps.map(s => [s.key, s.done]), [["learn", true], ["get", false], ["verify", false]]);
  assert.match(steps[1].detailHtml, /has ended/);
  assert.doesNotMatch(steps[1].detailHtml, /was given alpha access/);
  const sold = premiumSetupSteps({ premium: false, entitlement: ended, discord: offer, supportUrl: SUPPORT });
  assert.match(sold[1].detailHtml, /turn it back on/);
});

test("dashboard page in Alpha: Alpha label and checklist, request CTA without the SKU, alpha-grant status, CSP-clean", () => {
  const base = { guild, viewer, premium: false, entitlement: null, discord: null, stripePortal: false, buyerName: null, noticeCode: null, supportUrl: SUPPORT };
  const off = renderPremiumPage(site, base);
  assert.ok(off.includes("data-premium-setup") && off.includes("data-premium-alpha-request"));
  assert.ok(off.includes("Thalor Premium (Alpha)"));
  assert.ok(!off.includes("Subscribe in Discord") && !off.includes("data-premium-coming-soon") && !off.includes("/premium/checkout"));
  assert.ok(off.includes("Alpha &lt;i&gt;Server&lt;/i&gt;"), "server name escaped");
  assert.doesNotMatch(off, /<script>(?!\s*\{)|\sstyle=|\son[a-z]+=/i);
  const sold = renderPremiumPage(site, { ...base, discord: offer });
  assert.ok(sold.includes("Subscribe in Discord") && !sold.includes("data-premium-alpha-request"));
  const granted = alphaGrantEntitlement(GUILD, OWNER, 30, new Date());
  const on = renderPremiumPage(site, { ...base, premium: true, entitlement: granted, buyerName: "aegis-owner" });
  assert.ok(on.includes("Alpha access is on until") && on.includes("alpha access") && on.includes("Nothing is charged"));
  assert.ok(!on.includes("Manage billing") && !on.includes("data-premium-alpha-request"));
});

test("Get started card points to Premium setup only while the server lacks it", () => {
  const ctx = { guild, viewer, nameOf: () => null } as unknown as GuildContext;
  assert.ok(premiumSetupHint(ctx).includes(`/dashboard/${GUILD}/premium`));
  assert.equal(premiumSetupHint({ ...ctx, premium: true } as GuildContext), "");
});

test("/premium is labelled Alpha and says purchases open soon without the SKU", () => {
  const json = premiumCommand.data.toJSON() as { description: string };
  assert.match(json.description, /\(Alpha\)/);
  assert.ok(json.description.length <= 100);
  assert.match(howToGetLine(false, false), /Purchases open soon.*support server.*Nothing is charged/);
  assert.match(howToGetLine(true), /press \*\*Subscribe\*\*/);
  const granted = alphaGrantEntitlement(GUILD, OWNER, 30, new Date());
  assert.match(premiumStatusLine({ premium: true, entitlement: granted }), /alpha access is on until <t:\d+:D>/);
  assert.match(premiumStatusLine({ premium: false, entitlement: { ...granted, status: "canceled" } }), /alpha access has ended/);
});

test("/developer has owner-only premium-grant and premium-revoke subcommands with plain replies", () => {
  const json = developerCommand.data.toJSON() as { options: Array<{ name: string; options?: Array<{ name: string; required?: boolean; max_value?: number }> }> };
  const grant = json.options.find(o => o.name === "premium-grant");
  const revoke = json.options.find(o => o.name === "premium-revoke");
  assert.ok(grant && revoke);
  assert.equal(grant.options?.find(o => o.name === "server")?.required, true);
  assert.equal(grant.options?.find(o => o.name === "days")?.max_value, MAX_ALPHA_GRANT_DAYS);
  const e = alphaGrantEntitlement(GUILD, OWNER, 30, new Date());
  assert.match(premiumGrantReply("grant", GUILD, { ok: true, entitlement: e }), /alpha access is on .* until <t:\d+:D>/);
  assert.match(premiumGrantReply("revoke", GUILD, { ok: true, entitlement: e }), /has ended/);
  assert.equal(premiumGrantReply("grant", "x", { ok: false, reason: "bad_guild" }), "That is not a server ID.");
  assert.match(premiumGrantReply("revoke", GUILD, { ok: false, reason: "not_granted" }), /no active alpha grant/);
});
