import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { normalizeAutomodConfig, type AutomodConfig } from "../src/services/automod";
import { normalizeNativeSettings, TRIGGER, type GuildFacts } from "../src/services/discordAutomod/plan";
import { applyPlan, RuleApiError } from "../src/services/discordAutomod/sync";
import { buildNativePlan } from "../src/services/discordAutomod/plan";
import { COOLDOWN_MS, resetNativeCooldowns, runNative, type NativeDeps } from "../src/services/discordAutomod/service";
import { cleanRuleIds, memoryNativeStore } from "../src/services/discordAutomod/store";
import { toRuleError, MANAGE_SERVER_HELP } from "../src/services/discordAutomod/discordApi";
import { BOT_ID, fakeApi, humanRule, type FakeApi } from "./helpers/fakeAutomodApi";
import { DiscordAPIError } from "discord.js";

const GUILD = "100000000000000001";
const facts: GuildFacts = { botCanTimeout: true, alertChannelId: "200000000000000001", staffRoleIds: [], ownInviteCodes: [] };
const actor = { id: "700000000000000001", name: "mod" };

function deps(api: FakeApi, over: Partial<NativeDeps> & { config?: AutomodConfig } = {}) {
  const store = memoryNativeStore();
  const logs: string[] = [];
  let clock = 1_000_000;
  const d: NativeDeps = {
    guildId: GUILD, botId: BOT_ID, canManageGuild: true, api, store,
    automod: async () => over.config ?? normalizeAutomodConfig(GUILD, { words: { enabled: true, action: "delete", list: ["badword"] } }),
    facts: async () => facts,
    log: async (title) => { logs.push(title); },
    now: () => (clock += COOLDOWN_MS),
    ...over,
  };
  return { d, store, logs };
}

beforeEach(() => resetNativeCooldowns());

test("setup creates the recommended rules and records their IDs", async () => {
  const api = fakeApi();
  const { d, store, logs } = deps(api);
  const out = await runNative(d, { op: "setup", actor, source: "command" });
  assert.equal(out.ok, true);
  assert.equal(out.result!.created, 5);
  assert.deepEqual(Object.keys(store.rows.get(GUILD)!.ruleIds).sort(), ["invites", "mentions", "presets", "spam", "words-1"]);
  assert.ok(api.rules.every(r => r.name.startsWith("Thalor: ") && r.creator_id === BOT_ID));
  assert.ok(api.reasons.every(r => /set up by mod \(700000000000000001\) via command/.test(r)), "every write carries an audit-log reason");
  assert.deepEqual(logs, ["Discord AutoMod set up"]);
});

test("idempotent: a second sync changes nothing; a config change edits in place", async () => {
  const api = fakeApi();
  const { d } = deps(api);
  await runNative(d, { op: "setup", actor, source: "command" });
  const again = await runNative(d, { op: "sync", actor, source: "command" });
  assert.deepEqual({ ...again.result!, ruleIds: {}, notes: [] }, { created: 0, updated: 0, deleted: 0, unchanged: 5, ruleIds: {}, notes: [], failure: null });
  const before = api.rules.map(r => r.id).sort();
  const changed = await runNative({ ...d, automod: async () => normalizeAutomodConfig(GUILD, { words: { enabled: true, action: "delete", list: ["badword", "other"] } }) }, { op: "sync", actor, source: "dashboard" });
  assert.equal(changed.result!.updated, 1);
  assert.equal(changed.result!.created, 0);
  assert.deepEqual(api.rules.map(r => r.id).sort(), before, "same rule IDs");
});

test("lost IDs are recovered by name, so nothing is duplicated", async () => {
  const api = fakeApi();
  const { d, store } = deps(api);
  await runNative(d, { op: "setup", actor, source: "command" });
  store.rows.get(GUILD)!.ruleIds = {};
  const out = await runNative(d, { op: "sync", actor, source: "command" });
  assert.equal(out.result!.created, 0);
  assert.equal(api.rules.length, 5);
});

test("duplicates of one slot and rules no longer wanted are removed; rules by others never are", async () => {
  const api = fakeApi([humanRule("810000000000000001", "Server's own keyword rule", TRIGGER.keyword)]);
  const { d } = deps(api);
  await runNative(d, { op: "setup", actor, source: "command" });
  api.rules.push({ ...structuredClone(api.rules.find(r => r.name === "Thalor: Suspected spam")!), id: "810000000000000099" });
  const out = await runNative({ ...d, automod: async () => normalizeAutomodConfig(GUILD) }, { op: "sync", actor, source: "command" });
  assert.equal(out.result!.deleted, 2, "the duplicate spam rule and the words rule (list now empty)");
  assert.ok(api.rules.some(r => r.id === "810000000000000001"));
});

test("Discord's per-server limits: a single-kind slot held by someone else is skipped with a note", async () => {
  const api = fakeApi([humanRule("810000000000000002", "Their spam rule", TRIGGER.spam), humanRule("810000000000000003", "Their mentions", TRIGGER.mentionSpam)]);
  const { d } = deps(api);
  const out = await runNative(d, { op: "setup", actor, source: "command" });
  assert.equal(out.ok, true);
  assert.equal(out.result!.created, 3);
  assert.ok(out.result!.notes.some(n => /Skipped "Thalor: Suspected spam".*"Their spam rule"/.test(n)));
  assert.ok(out.result!.notes.some(n => /Skipped "Thalor: Mention spam"/.test(n)));
});

test("keyword rules stop at six including other people's", async () => {
  const others = Array.from({ length: 5 }, (_, i) => humanRule(`81000000000000010${i}`, `Theirs ${i}`, TRIGGER.keyword));
  const api = fakeApi(others);
  const { d } = deps(api);
  const out = await runNative(d, { op: "setup", actor, source: "command" });
  assert.equal(api.rules.filter(r => r.trigger_type === TRIGGER.keyword).length, 6);
  assert.ok(out.result!.notes.some(n => /Skipped "Thalor: Blocked words"/.test(n)));
});

test("missing Manage Server: refused before any call, with the steps to grant it", async () => {
  const api = fakeApi();
  const { d } = deps(api, { canManageGuild: false });
  const out = await runNative(d, { op: "setup", actor, source: "command" });
  assert.equal(out.ok, false);
  assert.equal(out.refused, "missing_permission");
  assert.equal(out.message, MANAGE_SERVER_HELP);
  assert.match(MANAGE_SERVER_HELP, /Manage Server/);
  assert.equal(api.calls.list, 0);
});

test("a 403 from Discord mid-run stops the run, keeps what was done and says how to fix it", async () => {
  const api = fakeApi();
  api.failList = toRuleError(new DiscordAPIError({ code: 50013, message: "Missing Permissions" }, 50013, 403, "GET", "/x", {}));
  const { d, store } = deps(api);
  const out = await runNative(d, { op: "setup", actor, source: "dashboard" });
  assert.equal(out.refused, "missing_permission");
  assert.equal(store.rows.get(GUILD)!.lastError, MANAGE_SERVER_HELP);
});

test("rate limits and invalid bodies are classified; a 429 stops the run, a 400 only skips that rule", async () => {
  assert.equal(toRuleError(new DiscordAPIError({ code: 0, message: "slow down" }, 0, 429, "POST", "/x", {})).kind, "rate_limited");
  assert.equal(toRuleError(new DiscordAPIError({ code: 50035, message: "Invalid Form Body" }, 50035, 400, "POST", "/x", {})).kind, "invalid");
  assert.equal(toRuleError(new Error("boom")).kind, "unknown");

  const api = fakeApi();
  api.failWrites = new RuleApiError("rate_limited", "Discord is rate limiting AutoMod changes for this server. Try again in a minute.");
  const { d } = deps(api);
  const out = await runNative(d, { op: "setup", actor, source: "command" });
  assert.equal(out.ok, false);
  assert.equal(out.result!.failure!.kind, "rate_limited");

  const api2 = fakeApi();
  const plan = buildNativePlan(normalizeAutomodConfig(GUILD), { ...normalizeNativeSettings(null), active: true }, facts);
  let calls = 0;
  const flaky = { ...api2, create: async (b: Parameters<typeof api2.create>[0], r: string) => (++calls === 1 ? Promise.reject(new RuleApiError("invalid", "bad")) : api2.create(b, r)) };
  const res = await applyPlan(flaky, plan, BOT_ID, {}, "test");
  assert.equal(res.failure, null);
  assert.equal(res.created, plan.rules.length - 1);
  assert.ok(res.notes.some(n => /Couldn't save/.test(n)));
});

test("sync before setup is refused; remove deletes only Thalor's rules and turns sync off", async () => {
  const api = fakeApi([humanRule("810000000000000004", "Keep me", TRIGGER.keyword)]);
  const { d, store } = deps(api);
  assert.equal((await runNative(d, { op: "sync", actor, source: "command" })).refused, "not_set_up");
  await runNative(d, { op: "setup", actor, source: "command" });
  const out = await runNative(d, { op: "remove", actor, source: "command" });
  assert.equal(out.result!.deleted, 5);
  assert.deepEqual(api.rules.map(r => r.name), ["Keep me"]);
  assert.equal(store.rows.get(GUILD)!.settings.active, false);
  assert.equal((await runNative(d, { op: "sync", actor, source: "command" })).refused, "not_set_up");
});

test("one run per server at a time, with a cooldown", async () => {
  const api = fakeApi();
  const { d } = deps(api, { now: () => 5_000_000 });
  assert.equal((await runNative(d, { op: "setup", actor, source: "command" })).ok, true);
  const second = await runNative(d, { op: "sync", actor, source: "command" });
  assert.equal(second.refused, "busy");
  assert.match(second.message!, /Try again in \d+ seconds/);
});

test("stored rule IDs are cleaned on read", () => {
  assert.deepEqual(cleanRuleIds({ spam: "810000000000000001", "words-2": "810000000000000002", $bad: "1", presets: "nope", x: 5 }), { spam: "810000000000000001", "words-2": "810000000000000002" });
  assert.deepEqual(cleanRuleIds(["a"]), {});
});
