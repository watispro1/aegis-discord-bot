import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { normalizeAutomodConfig } from "../src/services/automod";
import { buildNativePlan, normalizeNativeSettings, ACTION, type GuildFacts } from "../src/services/discordAutomod/plan";
import { applyPlan, RuleApiError } from "../src/services/discordAutomod/sync";
import { COOLDOWN_MS, resetNativeCooldowns, runNative, type NativeDeps, type NativeOutcome } from "../src/services/discordAutomod/service";
import { forgetRulesOnLeave, LEFT_SERVER_NOTE, memoryNativeStore } from "../src/services/discordAutomod/store";
import { createAutoSyncer, DEBOUNCE_MS, MAX_ATTEMPTS } from "../src/services/discordAutomod/autoSync";
import { MONGO_GUILD_STORES } from "../src/services/guildData/registry";
import { BOT_ID, fakeApi } from "./helpers/fakeAutomodApi";

const GUILD = "100000000000000001";
const facts: GuildFacts = { botCanTimeout: true, alertChannelId: "200000000000000001", staffRoleIds: [], ownInviteCodes: [] };
const actor = { id: "700000000000000001", name: "mod" };
const config = normalizeAutomodConfig(GUILD, { words: { enabled: true, action: "delete", list: ["badword"] } });

function deps(api = fakeApi(), store = memoryNativeStore()): NativeDeps {
  let clock = 1_000_000;
  return {
    guildId: GUILD, botId: BOT_ID, canManageGuild: true, api, store,
    automod: async () => config, facts: async () => facts, now: () => (clock += COOLDOWN_MS),
  };
}

beforeEach(() => resetNativeCooldowns());

test("a sync that can't list the rules keeps every stored rule ID", async () => {
  const api = fakeApi();
  const store = memoryNativeStore();
  const d = deps(api, store);
  await runNative(d, { op: "setup", actor, source: "command" });
  const before = { ...store.rows.get(GUILD)!.ruleIds };
  assert.ok(Object.keys(before).length > 0);
  api.failList = new RuleApiError("unknown", "Discord is down");
  const out = await runNative(d, { op: "sync", actor, source: "command" });
  assert.equal(out.ok, false);
  assert.deepEqual(store.rows.get(GUILD)!.ruleIds, before, "IDs survive the failed run");
});

test("a remove stopped by a rate limit keeps the IDs of rules still in Discord", async () => {
  const api = fakeApi();
  const plan = buildNativePlan(config, { ...normalizeNativeSettings(null), active: true }, facts);
  const first = await applyPlan(api, plan, BOT_ID, {}, "r");
  // Staff renamed one rule, so only its stored ID ties it to Thalor.
  api.rules[0].name = "Renamed by staff";
  api.failWrites = new RuleApiError("rate_limited", "slow down");
  const res = await applyPlan(api, { rules: [], notes: [] }, BOT_ID, first.ruleIds, "r");
  assert.equal(res.failure?.kind, "rate_limited");
  assert.deepEqual(res.ruleIds, first.ruleIds, "nothing was deleted, so nothing is forgotten");
});

test("set up again without choices keeps the member-name rule the server picked", async () => {
  const store = memoryNativeStore();
  const d = deps(fakeApi(), store);
  await runNative(d, { op: "setup", actor, source: "command", kinds: { profile: true } });
  await runNative(d, { op: "setup", actor, source: "dashboard" });
  assert.equal(store.rows.get(GUILD)!.settings.kinds.profile, true);
});

test("a timeout action is never shorter than a minute", () => {
  const short = { ...normalizeAutomodConfig(GUILD, { words: { enabled: true, action: "timeout", list: ["x1"] } }), timeoutMinutes: 0 };
  const plan = buildNativePlan(short, { ...normalizeNativeSettings(null), active: true }, facts);
  const words = plan.rules.find(r => r.slot === "words-1")!;
  const timeout = words.body.actions.find(a => a.type === ACTION.timeout);
  assert.equal(timeout?.metadata?.duration_seconds, 60);
});

function fakeTimers() {
  const due: Array<{ fn: () => void; ms: number; id: number }> = [];
  let n = 0;
  return {
    due,
    setTimer: (fn: () => void, ms: number) => { const id = ++n; due.push({ fn, ms, id }); return id; },
    clearTimer: (h: unknown) => { const i = due.findIndex(t => t.id === h); if (i >= 0) due.splice(i, 1); },
    async flush() { while (due.length) { due.shift()!.fn(); await new Promise(r => setImmediate(r)); } },
  };
}

test("auto-sync: edits in a burst give one sync, only for servers that turned native rules on", async () => {
  const store = memoryNativeStore();
  const runs: string[] = [];
  const timers = fakeTimers();
  const syncer = createAutoSyncer({
    store, actor: () => ({ id: BOT_ID, name: "Thalor" }), ...timers,
    run: async (guildId, req) => { runs.push(`${guildId}:${req.op}:${req.source}`); return { ok: true }; },
  });
  syncer.schedule(GUILD);
  syncer.schedule(GUILD);
  syncer.schedule(GUILD);
  assert.equal(timers.due.length, 1, "debounced to one timer");
  assert.equal(timers.due[0].ms, DEBOUNCE_MS);
  await timers.flush();
  assert.deepEqual(runs, [], "not set up: nothing runs");

  const state = await store.get(GUILD);
  state.settings.active = true;
  await store.save(GUILD, state);
  syncer.schedule(GUILD);
  syncer.schedule(GUILD);
  await timers.flush();
  assert.deepEqual(runs, [`${GUILD}:sync:auto`]);
});

test("auto-sync: a busy server is retried a few times; cancel drops a pending sync", async () => {
  const store = memoryNativeStore();
  const state = await store.get(GUILD);
  state.settings.active = true;
  await store.save(GUILD, state);
  let calls = 0;
  const timers = fakeTimers();
  const syncer = createAutoSyncer({
    store, actor: () => ({ id: BOT_ID, name: "Thalor" }), ...timers,
    run: async (): Promise<NativeOutcome> => { calls++; return { ok: false, refused: "busy" }; },
  });
  syncer.schedule(GUILD);
  await timers.flush();
  assert.equal(calls, MAX_ATTEMPTS);
  syncer.schedule(GUILD);
  syncer.cancel(GUILD);
  assert.deepEqual(syncer.pending(), []);
  await timers.flush();
  assert.equal(calls, MAX_ATTEMPTS);
});

test("leaving a server turns native rules off and forgets their IDs; untouched servers get no record", async () => {
  const store = memoryNativeStore();
  await runNative(deps(fakeApi(), store), { op: "setup", actor, source: "command" });
  assert.equal(await forgetRulesOnLeave(store, GUILD), true);
  const row = store.rows.get(GUILD)!;
  assert.equal(row.settings.active, false);
  assert.deepEqual(row.ruleIds, {});
  assert.equal(row.lastError, LEFT_SERVER_NOTE);
  assert.equal(await forgetRulesOnLeave(store, "100000000000000002"), false);
  assert.equal(store.rows.has("100000000000000002"), false);
});

test("the server data purge covers the native AutoMod record", () => {
  assert.ok(MONGO_GUILD_STORES.some(s => s.model === "DiscordAutomodState"));
});
