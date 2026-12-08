import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbEngine } from "../src/database/aegisDb/engine";
import { MEMORY_GUILD_STORES, MONGO_GUILD_STORES, type MemoryStoreName } from "../src/services/guildData/registry";
import { purgeGuildData, type PurgeDeps } from "../src/services/guildData/purge";
import {
  PURGE_RETRY_MS, leavePurgeAt, purgeOnRequest, queueMissingGuilds, runDuePurges, type PendingPurge, type PendingPurgeStore,
} from "../src/services/guildData/departures";
import { deleteDataResult } from "../src/commands/config/kit/deleteData";
import { memoryModels, type MemoryModel } from "./helpers/memoryGuildModels";

// These tests exercise the AegisDB mirror, which is off by default since 4.2.0.
process.env.AEGIS_DB_ENABLED = "true";

// B starts with A's digits, so a prefix match on A would wrongly hit B.
const A = "111111111111111111";
const B = "1111111111111111112";
const C = "333333333333333333";

const engines: AegisDbEngine[] = [];
const dirs: string[] = [];
after(() => {
  for (const e of engines) e.close();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

function engine(): AegisDbEngine {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aegis-purge-"));
  dirs.push(dir);
  const e = new AegisDbEngine(dir);
  engines.push(e);
  return e;
}

function seedAegis(e: AegisDbEngine, guildId: string): void {
  e.put("guild_configs", `cfg:${guildId}`, { guildId });
  e.put("cases", `case:${guildId}:1`, { case_id: 1, guild_id: guildId, created_at: Date.now() });
  e.put("counters", `case:${guildId}`, 1);
  e.put("case_refs", `case_ref:${guildId}:abc`, 1);
  e.put("warnings", `warn:${guildId}:u1:w1`, { created_at: Date.now() });
  e.put("economy", `eco:${guildId}:u1`, { wallet: 5 });
}

function aegisKeys(e: AegisDbEngine, guildId: string): number {
  const cols = ["guild_configs", "cases", "counters", "case_refs", "warnings", "economy"] as const;
  return cols.reduce((n, c) => n + e.prefixScan(c, "").filter(([k]) => k.split(":")[1] === guildId).length, 0);
}

function setup() {
  const models = memoryModels();
  for (const store of MONGO_GUILD_STORES) {
    for (const guildId of [A, B]) {
      const extra = (n: number) => store.timers === "scheduler" ? { _id: `${guildId}-t${n}` } : store.timers === "giveaway" ? { messageId: `${guildId}-m${n}` } : {};
      const premium = store.model === "PremiumEntitlement" ? { status: "canceled" } : {};
      models[store.model].insert({ guildId, n: 1, ...premium, ...extra(1) }, { guildId, n: 2, ...premium, ...extra(2) });
    }
  }
  const e = engine();
  seedAegis(e, A);
  seedAegis(e, B);
  const memoryCalls: string[] = [];
  const memory = Object.fromEntries(MEMORY_GUILD_STORES.map(s => [s.name, (g: string) => { memoryCalls.push(`${s.name}:${g}`); return 1; }])) as PurgeDeps["memory"];
  const cancelled: string[] = [];
  const deps: PurgeDeps = {
    model: name => models[name],
    aegis: () => e,
    memory,
    cancelTask: id => { cancelled.push(`task:${id}`); return true; },
    cancelGiveaway: id => { cancelled.push(`giveaway:${id}`); return true; },
  };
  return { models, e, deps, memoryCalls, cancelled };
}

const remaining = (models: Record<string, MemoryModel>, guildId: string) =>
  Object.entries(models).filter(([, m]) => m.count({ guildId }) > 0).map(([name]) => name);

test("an owner's request removes everything for guild A and nothing for guild B", async () => {
  const { models, e, deps, memoryCalls, cancelled } = setup();
  const report = await purgeGuildData(A, "request", deps);

  assert.equal(report.complete, true);
  assert.deepEqual(remaining(models, A), []);
  for (const m of Object.values(models)) assert.equal(m.count({ guildId: B }), 2);
  assert.equal(aegisKeys(e, A), 0);
  assert.equal(aegisKeys(e, B), 6);
  assert.deepEqual(cancelled.sort(), [`giveaway:${A}-m1`, `giveaway:${A}-m2`, `task:${A}-t1`, `task:${A}-t2`]);
  assert.deepEqual(memoryCalls.sort(), MEMORY_GUILD_STORES.map(s => `${s.name}:${A}`).sort());
  const byStore = Object.fromEntries(report.stores.map(s => [s.store, s.deleted]));
  assert.equal(byStore.Warning, 2);
  assert.equal(byStore.aegisdb, 6);
  assert.equal(byStore.GuildPurge, 2);
  assert.equal(report.total, MONGO_GUILD_STORES.length * 2 + 6 + MEMORY_GUILD_STORES.length);
});

test("leaving keeps Premium records; everything else goes", async () => {
  const { models, deps } = setup();
  const report = await purgeGuildData(A, "left", deps);
  assert.equal(report.complete, true);
  assert.deepEqual(remaining(models, A), ["PremiumEntitlement"]);
  assert.match(report.stores.find(s => s.store === "PremiumEntitlement")?.skipped ?? "", /kept/);
});

test("a re-run after a partial failure finishes the job", async () => {
  const { models, e, deps } = setup();
  models.Ticket.failNext = 1;
  const memoryFail = deps.memory.activity;
  let failMemory = true;
  deps.memory.activity = g => { if (failMemory) { failMemory = false; throw new Error("boom"); } return memoryFail(g); };

  const first = await purgeGuildData(A, "request", deps);
  assert.equal(first.complete, false);
  assert.deepEqual(first.stores.filter(s => s.error).map(s => s.store).sort(), ["Ticket", "memory:activity"]);
  assert.deepEqual(remaining(models, A).sort(), ["GuildPurge", "Ticket"], "the pending record stays so the sweep retries");
  assert.equal(aegisKeys(e, A), 0, "other stores were still cleared");

  const second = await purgeGuildData(A, "request", deps);
  assert.equal(second.complete, true);
  assert.deepEqual(remaining(models, A), []);
  assert.equal(second.stores.find(s => s.store === "Warning")?.deleted, 0, "already-clean stores report zero");
  for (const m of Object.values(models)) assert.equal(m.count({ guildId: B }), 2);
});

test("rejects an ID that is not a snowflake", async () => {
  const { deps } = setup();
  await assert.rejects(purgeGuildData("", "request", deps));
  await assert.rejects(purgeGuildData("1|2", "request", deps));
});

function memoryPending(models: Record<string, MemoryModel>): PendingPurgeStore {
  const rows = models.GuildPurge;
  const find = (g: string) => rows.rows.find(r => r.guildId === g);
  return {
    async scheduleLeave(guildId, purgeAfter) { if (!find(guildId)) rows.insert({ guildId, reason: "left", purgeAfter, attempts: 0 }); },
    async cancelLeave(guildId) { return (await rows.deleteMany({ guildId, reason: "left" })).deletedCount > 0; },
    async queueRequest(guildId, userId, error, retryAt) {
      const r = find(guildId) ?? rows.insert({ guildId, attempts: 0 }).rows.at(-1)!;
      Object.assign(r, { reason: "request", requestedBy: userId, purgeAfter: retryAt, lastError: error, attempts: Number(r.attempts) + 1 });
    },
    async due(now) {
      return rows.rows.filter(r => (r.purgeAfter as Date) <= now).map(r => r as unknown as PendingPurge);
    },
    async markFailed(guildId, error, retryAt) { Object.assign(find(guildId)!, { purgeAfter: retryAt, lastError: error }); },
  };
}

test("leave deletions wait out the grace period and are cancelled by a re-add", async () => {
  const { models, deps } = setup();
  models.GuildPurge.rows = [];
  const store = memoryPending(models);
  const now = Date.now();
  await store.scheduleLeave(A, leavePurgeAt(now));
  await store.scheduleLeave(C, leavePurgeAt(now));

  const early = await runDuePurges(() => false, store, deps, now + 13 * 86_400_000);
  assert.deepEqual(early, { purged: [], cancelled: [] });

  const due = await runDuePurges(id => id === C, store, deps, now + 15 * 86_400_000);
  assert.deepEqual(due.cancelled, [C]);
  assert.deepEqual(due.purged.map(r => [r.guildId, r.complete]), [[A, true]]);
  assert.deepEqual(remaining(models, A), ["PremiumEntitlement"]);
  assert.equal(models.GuildPurge.rows.length, 0);
});

test("a failed owner request is queued and the sweep completes it", async () => {
  const { models, deps } = setup();
  models.GuildPurge.rows = [];
  models.Poll.failNext = 1;
  const store = memoryPending(models);
  const now = Date.now();

  const report = await purgeOnRequest(A, "owner", store, deps, now);
  assert.equal(report.complete, false);
  assert.match(deleteDataResult(report), /could not be cleared \(Poll\)/);
  const queued = models.GuildPurge.rows.find(r => r.guildId === A);
  assert.equal(queued?.reason, "request");
  assert.equal((queued?.purgeAfter as Date).getTime(), now + PURGE_RETRY_MS);

  const retry = await runDuePurges(() => true, store, deps, now + PURGE_RETRY_MS);
  assert.equal(retry.purged[0]?.complete, true, "a request is not cancelled just because Thalor is still in the server");
  assert.deepEqual(remaining(models, A), []);
  assert.match(deleteDataResult(retry.purged[0]), /^Deleted \d+ record/);
});

test("servers removed while offline are queued, never when the cache is empty", async () => {
  const { models } = setup();
  models.GuildPurge.rows = [];
  const store = memoryPending(models);
  assert.equal(await queueMissingGuilds(() => false, 0, async () => [A, B], store), 0);
  assert.equal(await queueMissingGuilds(id => id === B, 5, async () => [A, B], store), 1);
  assert.deepEqual(models.GuildPurge.rows.map(r => r.guildId), [A]);
});

test("memory store names line up with the registry type", () => {
  const names: MemoryStoreName[] = MEMORY_GUILD_STORES.map(s => s.name);
  assert.ok(names.includes("activity") && names.includes("mirror"));
});

test("purge helpers drop only the target server's queued work", async () => {
  const { ActivityBuffer } = await import("../src/services/memberActivity");
  const buffer = new ActivityBuffer();
  buffer.record(A, "u1", 1);
  buffer.record(B, "u1", 1);
  assert.equal(buffer.dropGuild(A), 1);
  assert.deepEqual(buffer.drain().map(e => e.guildId), [B]);

  const mirror = await import("../src/services/aegisMirror");
  mirror.resetMirrorQueue();
  const failing = () => Promise.reject(new Error("down"));
  await mirror.mirrorToAegis({ key: `cfg:${B}`, label: "b", run: failing });
  await mirror.mirrorToAegis({ key: `cfg:${A}`, label: "a", run: failing });
  await mirror.mirrorToAegis({ key: `warn:${A}:u`, label: "a2", run: failing });
  assert.equal(mirror.dropMirrorJobsForGuild(A), 2);
  assert.equal(mirror.mirrorQueueStats().pending, 1);
  mirror.resetMirrorQueue();
});

test("the purge resets the plugin framework's settings through its write queue", async () => {
  const { aegisFramework } = await import("../src/framework/aegis");
  const { defaultPurgeDeps } = await import("../src/services/guildData/purge");
  const config = aegisFramework.config;
  const original = config.reset.bind(config);
  const resets: string[] = [];
  config.reset = (guildId: string, plugin?: string) => {
    resets.push(`${guildId}:${plugin ?? "*"}`);
    return Promise.resolve(0);
  };
  try {
    assert.equal(await defaultPurgeDeps().memory.frameworkCache(A), 0);
    assert.deepEqual(resets, [`${A}:*`], "every plugin's settings and the permission overrides for that server");
  } finally {
    config.reset = original;
  }
});
