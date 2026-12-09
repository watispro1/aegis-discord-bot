/** Unit tests for Thalor 4.0.0 economy, quests, trade, rarity, badges, and leaderboards. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PREMIUM_LIMITS } from "../src/config/premium";
import { DEFAULT_ECONOMY_CONFIG } from "../src/services/economyConfig";
import { ITEM_RARITIES, RARITY_INFO, normalizeRarity, rarityBadge, validateShopItem } from "../src/services/economyLogic";
import { payAccountAgeRefusal } from "../src/services/economyRules";
import { DAILY_QUESTS, evaluateQuests } from "../src/services/economyQuests";
import { earnedBadges } from "../src/services/economyProgress";
import { GLOBAL_REBUILD_MS, lockedGlobalItemValue } from "../src/services/economyLeaderboard";
import { executeTrade } from "../src/services/economyTrade";
import { formatBoardValue } from "../src/commands/economy/leaderboard";
import type { Transaction } from "../src/services/economyStore";

const NOW = Date.UTC(2026, 11, 4, 15, 0, 0);
const DAY_MS = 86_400_000;

function tx(type: Transaction["type"], amount = 100): Transaction {
  return {
    guildId: "g1",
    userId: "u1",
    type,
    amount,
    balanceAfter: 1000,
    otherUserId: null,
    actorId: null,
    note: null,
    createdAt: new Date(NOW),
  };
}

test("4.0 defaults and Premium limits", () => {
  assert.equal(DEFAULT_ECONOMY_CONFIG.payMinAccountDays, 7);
  assert.equal(DEFAULT_ECONOMY_CONFIG.globalLeaderboardOptIn, false);
  assert.equal(PREMIUM_LIMITS.dailyQuests.free, 3);
  assert.equal(PREMIUM_LIMITS.dailyQuests.premium, 5);
  assert.equal(PREMIUM_LIMITS.transactionHistory.free, 250);
  assert.equal(PREMIUM_LIMITS.transactionHistory.premium, 1000);
  assert.equal(PREMIUM_LIMITS.dailyBonusPercent.free, 0);
  assert.equal(PREMIUM_LIMITS.dailyBonusPercent.premium, 25);
});

test("item rarity: normalization, badges, validation, and locked global values", () => {
  assert.deepEqual([...ITEM_RARITIES], ["common", "uncommon", "rare", "epic", "legendary"]);
  assert.equal(normalizeRarity("legendary"), "legendary");
  assert.equal(normalizeRarity("bogus"), "common");
  assert.ok(rarityBadge("legendary").includes("Legendary"));
  assert.equal(lockedGlobalItemValue("common"), RARITY_INFO.common.globalUnitValue);
  assert.equal(lockedGlobalItemValue("legendary"), RARITY_INFO.legendary.globalUnitValue);
  assert.ok(lockedGlobalItemValue("legendary") > lockedGlobalItemValue("common"));
  const v = validateShopItem({ name: "Crown", price: 999999, description: "Shiny", rarity: "epic" });
  assert.equal(v.ok, true);
  if (v.ok) assert.equal(v.value.rarity, "epic");
});

test("pay anti-alt account-age rule defaults to 7 days", () => {
  const newAccount = NOW - 2 * DAY_MS;
  const oldAccount = NOW - 10 * DAY_MS;
  assert.ok(payAccountAgeRefusal(newAccount, NOW, 7) !== null);
  assert.equal(payAccountAgeRefusal(oldAccount, NOW, 7), null);
  assert.equal(payAccountAgeRefusal(newAccount, NOW, 0), null);
});

test("quests: 3 free vs 5 premium, derived from tx log, no double-claim", () => {
  assert.equal(DAILY_QUESTS.length, 5);
  const txs: Transaction[] = [tx("work", 50), tx("daily", 100), tx("deposit", 300), tx("gamble", 40), tx("trade_out", -20)];
  const free = evaluateQuests({ questDay: "", questClaims: [] }, txs, 3, NOW);
  assert.equal(free.length, 3);
  assert.ok(free.every(q => q.completed && !q.claimed));

  const prem = evaluateQuests({ questDay: "2026-12-04", questClaims: ["work_1"] }, txs, 5, NOW);
  assert.equal(prem.length, 5);
  assert.equal(prem[0].claimed, true);
  assert.equal(prem[1].claimed, false);

  // Yesterday's claims do not carry over to today.
  const nextDay = evaluateQuests({ questDay: "2026-12-03", questClaims: ["work_1"] }, txs, 3, NOW);
  assert.equal(nextDay[0].claimed, false);
});

test("badges: quest_master, trader, and legendary_owner", () => {
  const ids = earnedBadges({
    streak: 0,
    totalEarned: 0,
    workXp: 0,
    workLevel: 1,
    distinctItems: 1,
    bank: 0,
    balance: 0,
    questsCompleted: 10,
    tradesCompleted: 5,
    hasLegendary: true,
  }).map(b => b.id);
  assert.ok(ids.includes("quest_master"));
  assert.ok(ids.includes("trader"));
  assert.ok(ids.includes("legendary_owner"));
});

test("leaderboards and trade guards", async () => {
  assert.equal(GLOBAL_REBUILD_MS, 15 * 60_000);
  assert.equal(formatBoardValue(DEFAULT_ECONOMY_CONFIG, "work_xp", 42), "42 XP");
  assert.ok(formatBoardValue(DEFAULT_ECONOMY_CONFIG, "streak", 7).includes("7d"));
  assert.ok(formatBoardValue(DEFAULT_ECONOMY_CONFIG, "messages", 12).includes("12 msgs"));

  const selfTrade = await executeTrade("g1", { userId: "u1", coins: 10, item: null }, { userId: "u1", coins: 10, item: null });
  assert.deepEqual(selfTrade, { ok: false, reason: "invalid" });
  const emptyTrade = await executeTrade("g1", { userId: "u1", coins: 0, item: null }, { userId: "u2", coins: 0, item: null });
  assert.deepEqual(emptyTrade, { ok: false, reason: "invalid" });
});
