/** Server deletion: offline departures, retried reconciliation and running Premium subscriptions. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MEMORY_GUILD_STORES } from "../src/services/guildData/registry";
import { purgeGuildData, type PurgeDeps } from "../src/services/guildData/purge";
import { onceUntilSuccess, storedGuildIds } from "../src/services/guildData/retention";
import { queueMissingGuilds, type PendingPurgeStore } from "../src/services/guildData/departures";
import { deleteDataResult } from "../src/commands/config/kit/deleteData";
import { memoryModels } from "./helpers/memoryGuildModels";

const A = "111111111111111111";
const B = "222222222222222222";

function deps(models = memoryModels()): PurgeDeps {
  return {
    model: name => models[name],
    memory: Object.fromEntries(MEMORY_GUILD_STORES.map(s => [s.name, () => 0])) as PurgeDeps["memory"],
    cancelTask: () => false,
    cancelGiveaway: () => false,
  };
}

test("offline departures are found from every guild-scoped store, not only saved settings", async () => {
  const models = memoryModels();
  models.GuildConfig.insert({ guildId: A });
  models.ModerationCase.insert({ guildId: B });
  models.PremiumEntitlement.insert({ guildId: "333333333333333333", status: "active" });
  models.GuildPurge.insert({ guildId: "444444444444444444" });
  const ids = await storedGuildIds({ model: name => models[name] });
  assert.deepEqual(ids.sort(), [A, B], "Premium and pending-deletion records alone do not count as data to delete");

  const queued: string[] = [];
  const store = { scheduleLeave: async (id: string) => { queued.push(id); } } as unknown as PendingPurgeStore;
  assert.equal(await queueMissingGuilds(id => id === A, 1, async () => ids, store), 1);
  assert.deepEqual(queued, [B]);
});

test("a failed offline-departure scan is tried again on the next sweep, then not again", async () => {
  let calls = 0;
  const reconcile = onceUntilSuccess(async () => {
    calls++;
    if (calls === 1) throw new Error("MongoDB unavailable");
  });
  await assert.rejects(reconcile(), /unavailable/);
  await reconcile();
  await reconcile();
  assert.equal(calls, 2);
});

test("an owner's request keeps a running Premium subscription, which a sync would write back, and deletes ended ones", async () => {
  const models = memoryModels();
  models.PremiumEntitlement.insert(
    { _id: "p1", guildId: A, subscriptionId: "discord_1", status: "active" },
    { _id: "p2", guildId: A, subscriptionId: "sub_old", status: "canceled" },
  );
  const report = await purgeGuildData(A, "request", deps(models));
  const premium = report.stores.find(s => s.store === "PremiumEntitlement");
  assert.equal(report.complete, true);
  assert.equal(premium?.deleted, 1);
  assert.match(premium?.skipped ?? "", /^1 running subscription kept/);
  assert.deepEqual(models.PremiumEntitlement.rows.map(r => r.subscriptionId), ["discord_1"]);
  assert.match(deleteDataResult(report), /running Premium subscription stays until it ends/);

  models.PremiumEntitlement.rows[0].status = "canceled";
  const again = await purgeGuildData(A, "request", deps(models));
  assert.equal(again.stores.find(s => s.store === "PremiumEntitlement")?.skipped, undefined);
  assert.equal(models.PremiumEntitlement.rows.length, 0, "once it ends, a new request removes it");
  assert.doesNotMatch(deleteDataResult(again), /Premium/);
});

test("the startup entitlement sync asks Discord only for live entitlements", async () => {
  const { syncDiscordEntitlements } = await import("../src/services/discordEntitlements");
  const prev = process.env.DISCORD_PREMIUM_SKU_ID;
  process.env.DISCORD_PREMIUM_SKU_ID = "123456789012345678";
  let options: Record<string, unknown> | null = null;
  const client = { application: { entitlements: { fetch: async (o: Record<string, unknown>) => { options = o; return new Map(); } } } };
  try {
    await syncDiscordEntitlements(client as never, {} as never);
  } finally {
    if (prev === undefined) delete process.env.DISCORD_PREMIUM_SKU_ID;
    else process.env.DISCORD_PREMIUM_SKU_ID = prev;
  }
  assert.equal(options!.excludeEnded, true);
  assert.equal(options!.excludeDeleted, true);
});
