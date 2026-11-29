/**
 * The production (Mongo) data layer behind the dashboard: every query a
 * dashboard action sends, given server A and an ID that belongs to server B,
 * is scoped to server A, so B's record can't be read or changed. Mongoose's
 * query methods are replaced with recorders; no database is involved.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";

const GUILD_A = "800000000000000001";
const GUILD_B = "800000000000000002";
const OBJECT_ID = "65a1b2c3d4e5f60718293a4b";
const MESSAGE_ID = "100000000000000777";
const ACTOR = { userId: "900000000000000001", username: "mod" };

interface Query { model: string; op: string; filter: unknown }
const queries: Query[] = [];
const OPS = ["find", "findOne", "findOneAndUpdate", "findOneAndDelete", "updateOne", "updateMany", "deleteOne", "deleteMany", "countDocuments", "exists", "aggregate", "create", "bulkWrite"] as const;
const saved = new Map<string, unknown>();

/** A query result that chains (.lean(), .sort(), …) and resolves to "nothing found". */
function empty(op: string): unknown {
  const value = op === "find" || op === "aggregate" ? [] : op.startsWith("delete") || op.startsWith("update") ? { deletedCount: 0, modifiedCount: 0, matchedCount: 0 } : op === "countDocuments" ? 0 : null;
  const chain: Record<string, unknown> = {};
  for (const m of ["lean", "sort", "limit", "skip", "select", "session", "exec", "collation", "hint", "allowDiskUse", "option"]) chain[m] = () => (m === "exec" ? Promise.resolve(value) : chain);
  chain.then = (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) => Promise.resolve(value).then(ok, bad);
  return chain;
}

before(() => {
  const Model = mongoose.Model as unknown as Record<string, unknown>;
  for (const op of OPS) {
    saved.set(op, Model[op]);
    Model[op] = function (this: { modelName?: string }, filter: unknown) {
      queries.push({ model: this.modelName ?? "?", op, filter: op === "aggregate" ? (filter as Array<Record<string, unknown>>)?.[0]?.$match : filter });
      return empty(op);
    };
  }
});
after(() => {
  const Model = mongoose.Model as unknown as Record<string, unknown>;
  for (const [op, fn] of saved) Model[op] = fn;
});

/** Runs `fn` and checks every query it sent names server A (and never server B). */
async function scoped(label: string, fn: () => Promise<unknown>): Promise<void> {
  const start = queries.length;
  await fn().catch(() => undefined);
  const sent = queries.slice(start).filter(q => q.op !== "create");
  assert.ok(sent.length > 0, `${label}: sent no query (test is not exercising it)`);
  for (const q of sent) {
    const text = JSON.stringify(q.filter);
    assert.equal((q.filter as { guildId?: unknown } | null)?.guildId, GUILD_A, `${label}: ${q.model}.${q.op}(${text}) is not scoped to the server`);
    assert.ok(!text.includes(GUILD_B), `${label}: ${q.model}.${q.op} mentions the other server`);
  }
}

function fakeClient() {
  const guild = { id: GUILD_A, name: "Alpha", members: { me: null, fetch: async () => null }, channels: { cache: new Map(), fetch: async () => null }, bans: { fetch: async () => null } };
  return {
    guilds: { cache: new Map([[GUILD_A, guild]]) },
    users: { fetch: async (id: string) => ({ id, tag: "mod#0001", username: "mod" }), cache: new Map() },
    channels: { cache: new Map(), fetch: async () => null },
    user: { id: "100000000000000001" },
  } as never;
}

test("cases and appeals: lookups, reason edits, revokes and reviews are scoped to the server in the URL", async () => {
  const { mongoDashboardData } = await import("../src/web/dashboard/data");
  const data = mongoDashboardData(fakeClient());
  await scoped("getCase", () => data.getCase(GUILD_A, OBJECT_ID));
  await scoped("editCaseReason", () => data.editCaseReason(GUILD_A, OBJECT_ID, "new reason", ACTOR));
  await scoped("revokeCase", () => data.revokeCase(GUILD_A, OBJECT_ID, ACTOR));
  await scoped("getAppeal", () => data.getAppeal(GUILD_A, "AGS-B0B0"));
  await scoped("reviewAppeal", () => data.reviewAppeal(GUILD_A, "AGS-B0B0", "approved", null, ACTOR));
});

test("giveaways, suggestions, polls, autoresponders, automations and Ghost Watch are scoped to the server", async () => {
  const { mongoModuleData } = await import("../src/web/dashboard/moduleData");
  const m = mongoModuleData(fakeClient());
  await scoped("listGiveaways", () => m.listGiveaways(GUILD_A));
  await scoped("endGiveaway", () => m.endGiveaway(GUILD_A, MESSAGE_ID, ACTOR));
  await scoped("rerollGiveaway", () => m.rerollGiveaway(GUILD_A, MESSAGE_ID, ACTOR));
  await scoped("cancelGiveaway", () => m.cancelGiveaway(GUILD_A, MESSAGE_ID, ACTOR));
  await scoped("listPolls", () => m.listPolls(GUILD_A, 10, ["700000000000000001"]));
  await scoped("listSuggestions", () => m.listSuggestions(GUILD_A, "all", 1, 25, {}));
  await scoped("reviewSuggestion", () => m.reviewSuggestion(GUILD_A, "0f8fad5b-d9cb-469f-a165-70867728950e", "approve", null, ACTOR));
  await scoped("setAutoResponderEnabled", () => m.setAutoResponderEnabled(GUILD_A, "ar-0b0b", false));
  await scoped("removeAutoResponder", () => m.removeAutoResponder(GUILD_A, "ar-0b0b"));
  await scoped("cancelAutomation", () => m.cancelAutomation(GUILD_A, OBJECT_ID));
  await scoped("listWatches", () => m.listWatches(GUILD_A, ACTOR.userId));
  await scoped("removeWatch", () => m.removeWatch(GUILD_A, "500000000000000777", ACTOR.userId));
});

test("economy shop and balances, ModMail transcripts and settings are scoped to the server", async () => {
  const { mongoEconomyStore } = await import("../src/services/economyMongo");
  const store = mongoEconomyStore();
  await scoped("getItem", () => store.getItem(GUILD_A, OBJECT_ID));
  await scoped("updateItem", () => store.updateItem(GUILD_A, OBJECT_ID, { name: "x", price: 1, description: "", roleId: null, stock: null } as never));
  await scoped("removeItem", () => store.removeItem(GUILD_A, OBJECT_ID));
  await scoped("debit", () => store.debit(GUILD_A, "500000000000000777", 5));
  await scoped("credit", () => store.credit(GUILD_A, "500000000000000777", 5));
  await scoped("resetAccount", () => store.resetAccount(GUILD_A, "500000000000000777"));
  await scoped("recentTransactions", () => store.recentTransactions(GUILD_A, 10));
  const { mongoModmailDashboard } = await import("../src/web/dashboard/modmailData");
  await scoped("modmail transcript", () => mongoModmailDashboard().transcript(GUILD_A, OBJECT_ID));
  await scoped("modmail overview", () => mongoModmailDashboard().overview(GUILD_A));
  const { updateGuildConfig } = await import("../src/services/configuration");
  await scoped("guild settings save", () => updateGuildConfig(GUILD_A, { prefix: "?" }));
});

test("a refused cross-server giveaway end leaves the other server's auto-end timer armed", async () => {
  const svc = await import("../src/services/giveawayService");
  svc.shutdownGiveawayTimers();
  // Server B's giveaway is running and due in a day.
  svc.scheduleGiveawayEnd(fakeClient(), GUILD_B, MESSAGE_ID, new Date(Date.now() + 86_400_000));
  // A manager of server A asks to end it with B's message ID: no giveaway matches server A.
  const result = await svc.endGiveaway(fakeClient(), GUILD_A, MESSAGE_ID);
  assert.equal(result.ok, false);
  assert.equal(svc.shutdownGiveawayTimers(), 1, "B's giveaway still ends on time");
});
