import { test, before } from "node:test";
import assert from "node:assert/strict";
import { commands, loadCommands } from "../src/commands/loader";
import { ECONOMY_BETA_PREFIX, betaDescription } from "../src/services/economyBeta";
import { CATEGORIES } from "../src/services/helpFormat";
import { FEATURE_CATEGORIES } from "../src/web/pages/featuresData";
import { MODULE_NAV } from "../src/web/dashboard/views/layout";
import { DEFAULT_ECONOMY_CONFIG, normalizeEconomyConfig, type EconomyConfig } from "../src/services/economyLogic";
import { memoryEconomy } from "../src/services/economyService";
import { activitySummary, badgesLeft, gapToNext, signed, xpToNextLevel } from "../src/services/economyProfile";
import { weekField } from "../src/commands/economy/profile";
import { planDeposit, planWithdraw } from "../src/services/economyRules";

const G = "900000000000000000";
const A = "900000000000000001";
const B = "900000000000000002";
const START = Date.UTC(2026, 11, 1, 23, 59, 50);

type Node = { name: string; type?: number; description: string; options?: Node[] };

before(async () => { await loadCommands(); });

function setup(config: Partial<EconomyConfig> = {}, randomInt: (max: number) => number = () => 0) {
  let now = START;
  const eco = memoryEconomy({ config: { ...DEFAULT_ECONOMY_CONFIG, ...config }, now: () => now }, { randomInt });
  return { ...eco, tick: (ms: number) => { now += ms; } };
}

test("every economy command and subcommand is labelled [Beta] and fits Discord's 100 characters", () => {
  const economy = [...commands.values()].filter(c => c.category === "economy");
  assert.ok(economy.length >= 18);
  for (const cmd of economy) {
    const j = cmd.data.toJSON() as Node;
    const nodes = [j, ...(j.options ?? []).filter(o => o.type === 1 || o.type === 2), ...(j.options ?? []).filter(o => o.type === 2).flatMap(g => g.options ?? [])];
    for (const n of nodes) {
      assert.ok(n.description.startsWith(ECONOMY_BETA_PREFIX), `${j.name} ${n.name}`);
      assert.ok(n.description.length <= 100, `${j.name} ${n.name}`);
    }
  }
  for (const cmd of [...commands.values()].filter(c => c.category !== "economy")) {
    assert.ok(!(cmd.data.toJSON() as Node).description.startsWith(ECONOMY_BETA_PREFIX), "only economy commands are beta");
  }
});

test("betaDescription is idempotent and refuses descriptions Discord would reject", () => {
  assert.equal(betaDescription("Claim coins."), "[Beta] Claim coins.");
  assert.equal(betaDescription("[Beta] Claim coins."), "[Beta] Claim coins.");
  assert.throws(() => betaDescription("x".repeat(95)), RangeError);
});

test("beta is visible in /help, the features page and the dashboard sidebar", () => {
  assert.match(CATEGORIES.economy, /Economy \(Beta\)/);
  assert.doesNotMatch(CATEGORIES.moderation, /Beta/);
  const card = FEATURE_CATEGORIES.flatMap(c => c.cards).find(c => c.commands.includes("profile"))!;
  assert.match(card.title, /Beta/);
  assert.ok(card.commands?.includes("profile"));
  const item = MODULE_NAV.flatMap(g => g.items).find(i => i.key === "economy")!;
  assert.equal(item.tag, "Beta");
});

test("economy is on by default; only a staff opt-out keeps it off", async () => {
  assert.equal(DEFAULT_ECONOMY_CONFIG.enabled, true);
  assert.equal(normalizeEconomyConfig({}).enabled, true);
  // Before the beta, "off" was the default and was saved with any other setting.
  assert.equal(normalizeEconomyConfig({ enabled: false, currencyName: "gems" }).enabled, true);
  assert.equal(normalizeEconomyConfig({ enabled: false, staffTurnedOff: true }).enabled, false);
  assert.equal(normalizeEconomyConfig({ enabled: true, staffTurnedOff: true }).enabled, true);
  const { service } = setup();
  assert.equal((await service.config(G)).enabled, true);
  const off = await service.updateConfig(G, { enabled: false });
  assert.ok(off.ok && off.value.staffTurnedOff);
  assert.equal(normalizeEconomyConfig(JSON.parse(JSON.stringify(off.ok ? off.value : {}))).enabled, false, "the saved opt-out survives a reload");
  const on = await service.updateConfig(G, { enabled: true });
  assert.ok(on.ok && !on.value.staffTurnedOff);
  const tuned = await service.updateConfig(G, { dailyAmount: 150 });
  assert.ok(tuned.ok && tuned.value.enabled && !tuned.value.staffTurnedOff, "other settings leave the switch alone");
});

test("store refuses negative, fractional, NaN and oversized amounts", async () => {
  const { store } = setup();
  await store.setBalance(G, A, 100);
  for (const bad of [-5, 0, 1.5, Number.NaN, Number.POSITIVE_INFINITY, 2 ** 60]) {
    assert.equal(await store.credit(G, A, bad), null, `credit ${bad}`);
    assert.equal(await store.debit(G, A, bad), null, `debit ${bad}`);
  }
  assert.equal(await store.apply(G, A, { inc: { balance: Number.NaN } }), null);
  assert.equal(await store.apply(G, A, { inc: { bank: 0.5 } }), null);
  assert.equal((await store.account(G, A)).balance, 100);
});

test("pay refuses self, negative and fractional amounts without touching balances", async () => {
  const { service, store } = setup();
  await store.setBalance(G, A, 500);
  await store.setBalance(G, B, 0);
  for (const [to, amount] of [[A, 10], [B, -100], [B, 0], [B, 2.5], [B, Number.NaN]] as Array<[string, number]>) {
    const r = await service.pay(G, A, to, amount);
    assert.ok(!r.ok && r.reason === "invalid", `${to} ${amount}`);
  }
  assert.equal((await store.account(G, A)).balance, 500);
  assert.equal((await store.account(G, B)).balance, 0);
});

test("staff adjust refuses amounts that aren't whole positive coins", async () => {
  const { service, store } = setup();
  await store.setBalance(G, A, 50);
  for (const action of ["give", "take"] as const) {
    for (const bad of [-10, 0, 1.25]) {
      const r = await service.adjust(G, A, action, bad, B, null);
      assert.ok(!r.ok && r.reason === "invalid", `${action} ${bad}`);
    }
  }
  assert.equal((await store.account(G, A)).balance, 50);
});

test("deposit and withdraw plans refuse negative and fractional requests", () => {
  for (const bad of [-1, 0, 0.5, Number.NaN]) {
    assert.deepEqual(planDeposit(bad, 100, 0, 0), { ok: false, reason: "invalid" });
    assert.deepEqual(planWithdraw(bad, 0, 100), { ok: false, reason: "invalid" });
  }
  assert.deepEqual(planDeposit(40, 100, 0, 0), { ok: true, amount: 40 });
});

test("a win settled after a new UTC day started doesn't lower the new day's loss counter", async () => {
  let store: ReturnType<typeof setup>["store"] | null = null;
  // The coin lands heads (0) after another bet has already rolled the account over to the next day.
  const eco = setup({ gamblingEnabled: true, gambleCooldownSeconds: 0, gambleDailyLossCap: 1000 }, () => {
    const a = store!.accounts.get(`${G}:${A}`) ?? [...store!.accounts.values()].find(x => x.userId === A)!;
    a.gambleDay = "2026-12-02";
    a.gambleLoss = 300;
    return 0;
  });
  store = eco.store;
  await eco.store.setBalance(G, A, 1000);
  const r = await eco.service.gamble(G, A, 100, { game: "coinflip", call: "heads" });
  assert.ok(r.ok && r.result.payout > 0);
  const after = await eco.store.account(G, A);
  assert.equal(after.gambleDay, "2026-12-02");
  assert.equal(after.gambleLoss, 300, "the next day's losses are untouched");
  assert.equal(after.balance, 900 + r.result.payout, "the winnings are still paid");
});

test("profile helpers: weekly summary, XP to next level, badges left, leaderboard gap", () => {
  const s = activitySummary([
    { type: "daily", amount: 100 }, { type: "work", amount: 60 }, { type: "work", amount: 40 },
    { type: "deposit", amount: -500 }, { type: "gamble", amount: -50 }, { type: "gamble", amount: 98 }, { type: "buy", amount: -200 },
  ]);
  assert.deepEqual([s.earned, s.spent, s.net], [298, 250, 48]);
  assert.deepEqual(s.sources.map(x => x.type), ["daily", "work"]);
  assert.deepEqual(s.gamble, { bets: 2, net: 48 });
  assert.match(weekField(DEFAULT_ECONOMY_CONFIG, s), /Earned \*\*\+298\*\* · Spent \*\*−250\*\* · Net \*\*\+48\*\*/);
  assert.equal(weekField(DEFAULT_ECONOMY_CONFIG, activitySummary([])), "No coins in or out this week.");
  assert.deepEqual(xpToNextLevel(1, 2), { needed: 3, next: 2 });
  assert.equal(xpToNextLevel(10, 999), null);
  assert.equal(badgesLeft({ total: 2000, bank: 0, streak: 0, workLevel: 1, distinctItems: 0 })[0].id, "rich_100k");
  assert.equal(gapToNext(1, 500, null), null);
  assert.equal(gapToNext(4, 1000, 2200), "1,200 behind #3");
  assert.equal(gapToNext(2, 700, 700), "Tied with #1");
  assert.equal(signed(-3), "−3");
});
