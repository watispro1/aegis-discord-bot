/** Server deletion: external AegisDB, offline departures, retried reconciliation and running Premium subscriptions. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbServer } from "../src/database/aegisDb/server";
import { AegisDbClient } from "../src/database/aegisDbClient";
import { MEMORY_GUILD_STORES } from "../src/services/guildData/registry";
import { purgeGuildData, type AegisRemote, type PurgeDeps } from "../src/services/guildData/purge";
import { onceUntilSuccess, storedGuildIds, sweepRetention } from "../src/services/guildData/retention";
import { queueMissingGuilds, type PendingPurgeStore } from "../src/services/guildData/departures";
import { deleteDataResult } from "../src/commands/config/kit/deleteData";
import { memoryModels } from "./helpers/memoryGuildModels";

// These tests exercise the AegisDB mirror, which is off by default since 4.2.0.
process.env.AEGIS_DB_ENABLED = "true";

const A = "111111111111111111";
const B = "222222222222222222";
const SECRET = "codex-fixes-secret";
const DAY = 86_400_000;

const dirs: string[] = [];
const servers: AegisDbServer[] = [];
after(async () => {
  for (const s of servers) await s.stop();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

async function externalAegis(): Promise<{ server: AegisDbServer; client: AegisDbClient }> {
  const dataPath = fs.mkdtempSync(path.join(os.tmpdir(), "aegis-codex-"));
  dirs.push(dataPath);
  const server = new AegisDbServer({ port: 0, secret: SECRET, dataPath });
  servers.push(server);
  await server.start();
  return { server, client: new AegisDbClient({ baseUrl: `http://127.0.0.1:${server.port()}`, secret: SECRET }) };
}

function deps(models = memoryModels(), remote: AegisRemote | null = null): PurgeDeps {
  return {
    model: name => models[name],
    aegis: () => null,
    aegisRemote: () => remote,
    memory: Object.fromEntries(MEMORY_GUILD_STORES.map(s => [s.name, () => 0])) as PurgeDeps["memory"],
    cancelTask: () => true,
    cancelGiveaway: () => true,
  };
}

test("with AEGIS_BACKEND_URL, the purge deletes AegisDB data on the external server", async () => {
  const { server, client } = await externalAegis();
  const engine = server.getEngine()!;
  engine.put("guild_configs", `cfg:${A}`, { guildId: A });
  engine.put("cases", `case:${A}:1`, { case_id: 1, created_at: Date.now() });
  engine.put("guild_configs", `cfg:${B}`, { guildId: B });

  const report = await purgeGuildData(A, "request", deps(memoryModels(), client));
  const aegis = report.stores.find(s => s.store === "aegisdb");
  assert.equal(report.complete, true);
  assert.equal(aegis?.deleted, 2);
  assert.equal(aegis?.skipped, undefined);
  assert.equal(engine.get("cases", `case:${A}:1`), null);
  assert.ok(engine.get("guild_configs", `cfg:${B}`), "other servers are untouched");
});

test("an external AegisDB without the deletion route leaves the purge incomplete, so it is retried", async () => {
  const models = memoryModels();
  models.GuildPurge.insert({ guildId: A, reason: "request" });
  const old: AegisRemote = { purgeGuild: async () => null, sweepRetention: async () => null };
  const report = await purgeGuildData(A, "request", deps(models, old));
  assert.equal(report.complete, false);
  assert.match(report.stores.find(s => s.store === "aegisdb")?.error ?? "", /does not support/);
  assert.equal(models.GuildPurge.count({ guildId: A }), 1, "the pending record stays");

  const down: AegisRemote = { purgeGuild: async () => { throw new Error("connect ECONNREFUSED"); }, sweepRetention: async () => null };
  assert.equal((await purgeGuildData(A, "request", deps(models, down))).complete, false);
});

test("the retention sweep reaches the external AegisDB too", async () => {
  const { server, client } = await externalAegis();
  const engine = server.getEngine()!;
  const now = Date.now();
  engine.put("cases", `case:${A}:1`, { case_id: 1, created_at: now - 400 * DAY });
  engine.put("cases", `case:${A}:2`, { case_id: 2, created_at: now - DAY });
  const results = await sweepRetention(now, { model: name => memoryModels()[name], aegis: () => null, aegisRemote: () => client });
  assert.equal(results.find(r => r.store === "aegisdb:cases")?.deleted, 1);
  assert.deepEqual(engine.prefixScan("cases", "").map(([k]) => k), [`case:${A}:2`]);
});

test("offline departures are found from every guild-scoped store, not only saved settings", async () => {
  const models = memoryModels();
  models.GuildConfig.insert({ guildId: A });
  models.ModerationCase.insert({ guildId: B });
  models.PremiumEntitlement.insert({ guildId: "333333333333333333", status: "active" });
  models.GuildPurge.insert({ guildId: "444444444444444444" });
  const ids = await storedGuildIds({ model: name => models[name], aegis: () => null });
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

