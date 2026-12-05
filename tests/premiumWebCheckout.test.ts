/**
 * Premium sold both ways (4.1.0): Premium from either a Discord entitlement or
 * an active Stripe subscription for the server, the /premium command's
 * purchase buttons, and the copy each route produces.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { ButtonStyle } from "discord.js";
import { memoryPremiumStore } from "../src/services/premiumStore";
import { clearPremiumCache, isPremium, setPremiumStore } from "../src/services/premium";
import { applyDiscordEntitlement } from "../src/services/discordEntitlements";
import type { Entitlement } from "../src/services/premiumState";
import { howToGetLine, premiumButtons } from "../src/commands/general/premium";
import { PREMIUM_PRICE_LABEL, premiumBenefitLines } from "../src/config/premium";
import { premiumSetupSteps } from "../src/web/dashboard/views/premiumOnboarding";

const GUILD_A = "300000000000000001";
const GUILD_B = "300000000000000002";
const GUILD_C = "300000000000000003";
const USER = "400000000000000001";
const SKU = "123456789012345678";
const DASH = `https://aegis.example/dashboard/${GUILD_A}/premium`;

function stripeSub(guildId: string, over: Partial<Entitlement> = {}): Entitlement {
  const at = new Date();
  return {
    guildId, userId: USER, subscriptionId: `sub_${guildId}`, customerId: `cus_${guildId}`, status: "active",
    currentPeriodEnd: new Date(Date.now() + 20 * 86_400_000), pastDueSince: null, cancelAt: null,
    lastEventAt: at, createdAt: at, updatedAt: at, ...over,
  };
}

test("isPremium: a Discord entitlement OR an active Stripe subscription grants Premium; neither does not", async () => {
  const store = memoryPremiumStore();
  setPremiumStore(store);
  const prevSku = process.env.DISCORD_PREMIUM_SKU_ID;
  process.env.DISCORD_PREMIUM_SKU_ID = SKU;
  try {
    // Guild A: website (Stripe) only.
    await store.save(stripeSub(GUILD_A));
    // Guild B: Discord only.
    await applyDiscordEntitlement({ id: "500000000000000001", skuId: SKU, guildId: GUILD_B, userId: USER }, store);
    // Guild C: a canceled Stripe subscription and a Discord entitlement to another SKU.
    await store.save(stripeSub(GUILD_C, { status: "canceled" }));
    await applyDiscordEntitlement({ id: "500000000000000002", skuId: "999999999999999999", guildId: GUILD_C, userId: USER }, store);
    clearPremiumCache();
    assert.equal(await isPremium(GUILD_A), true, "Stripe alone");
    assert.equal(await isPremium(GUILD_B), true, "Discord alone");
    assert.equal(await isPremium(GUILD_C), false, "neither active");

    // Both: Discord ends, Stripe keeps it on; then Stripe ends too.
    await applyDiscordEntitlement({ id: "500000000000000003", skuId: SKU, guildId: GUILD_A, userId: USER }, store);
    await applyDiscordEntitlement({ id: "500000000000000003", skuId: SKU, guildId: GUILD_A, userId: USER, deleted: true }, store);
    clearPremiumCache();
    assert.equal(await isPremium(GUILD_A), true, "the Stripe subscription still grants it");
    await store.save(stripeSub(GUILD_A, { status: "canceled" }));
    clearPremiumCache();
    assert.equal(await isPremium(GUILD_A), false, "both ended");
  } finally {
    if (prevSku === undefined) delete process.env.DISCORD_PREMIUM_SKU_ID;
    else process.env.DISCORD_PREMIUM_SKU_ID = prevSku;
    setPremiumStore(null);
  }
});

test("/premium buttons: Discord's SKU button and/or Pay on the website, each hidden when not configured", () => {
  const json = (o: Parameters<typeof premiumButtons>[0]) => premiumButtons(o).map(b => b.toJSON() as { style: number; label?: string; url?: string; sku_id?: string });

  const both = json({ discordSkuId: SKU, web: true, premium: false, dashboardUrl: DASH });
  assert.equal(both.length, 2);
  assert.equal(both[0].style, ButtonStyle.Premium);
  assert.equal(both[0].sku_id, SKU);
  assert.equal(both[1].style, ButtonStyle.Link);
  assert.equal(both[1].label, "Pay on the website");
  assert.equal(both[1].url, DASH);

  const discordOnly = json({ discordSkuId: SKU, web: false, premium: false, dashboardUrl: DASH });
  assert.deepEqual(discordOnly.map(b => b.style), [ButtonStyle.Premium]);

  const webOnly = json({ discordSkuId: null, web: true, premium: false, dashboardUrl: DASH });
  assert.deepEqual(webOnly.map(b => b.label), ["Pay on the website"]);

  const neither = json({ discordSkuId: null, web: false, premium: false, dashboardUrl: DASH });
  assert.deepEqual(neither.map(b => b.label), ["Request alpha access", "Set up on the dashboard"]);

  const active = json({ discordSkuId: SKU, web: true, premium: true, dashboardUrl: DASH });
  assert.deepEqual(active.map(b => b.label), ["Premium status"], "no second purchase once Premium is on");
});

test("/premium how-to line names each configured route and the $4.99 price", () => {
  assert.equal(PREMIUM_PRICE_LABEL, "$4.99 / month");
  const both = howToGetLine(true, true);
  assert.ok(both.includes("$4.99 / month") && both.includes("subscribe in Discord") && both.includes("pay on the website"));
  assert.ok(howToGetLine(true, false).includes("subscribe in Discord") && !howToGetLine(true, false).includes("website"));
  assert.ok(howToGetLine(false, true).includes("pay on the website") && !howToGetLine(false, true).includes("Discord handles"));
  assert.match(howToGetLine(false, false), /once purchases open/);
});

test("the manage/cancel benefit line covers both routes", () => {
  const line = premiumBenefitLines().find(l => /cancel/i.test(l)) ?? "";
  assert.ok(line.includes("Discord settings") && line.includes("dashboard"), line);
});

test("the alpha setup checklist offers whichever routes are on", () => {
  const base = { premium: false, entitlement: null, supportUrl: "https://discord.gg/x" };
  const get = (discord: boolean, web: boolean) => premiumSetupSteps({ ...base, discord: discord ? { skuId: SKU, storeUrl: "https://discord.com/x" } : null, web }).find(s => s.key === "get")!;
  assert.equal(get(true, true).label, "Subscribe");
  assert.match(get(true, true).detailHtml, /Subscribe in Discord or Pay on the website/);
  assert.match(get(false, true).detailHtml, /Pay on the website button.*Stripe takes the payment/);
  assert.match(get(true, false).detailHtml, /Discord takes the payment/);
  assert.equal(get(false, false).label, "Request alpha access");
});
