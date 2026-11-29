/**
 * Concurrent actions on one member: two bans at once record one ban, and a
 * storm of economy transfers, bets, staff takes and bank moves on one account
 * never overdraws it, never double-spends and conserves coins. The economy
 * store is wrapped so every call yields a random number of turns first,
 * interleaving the flows as much as possible; each store call stays atomic,
 * as Mongo's findOneAndUpdate is.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { banOnce } from "../src/services/banOnce";
import { EconomyService } from "../src/services/economyService";
import { memoryEconomyStore, withBounds, type EconomyStore } from "../src/services/economyStore";
import { accountFilter } from "../src/services/economyMongo";
import { DEFAULT_ECONOMY_CONFIG } from "../src/services/economyLogic";
import { MAX_BALANCE } from "../src/services/economyConfig";

const G = "800000000000000001";
const A = "500000000000000001", B = "500000000000000002", C = "500000000000000003";

/* Moderation */

function fakeGuild(fetchDelay = 5) {
  const banned = new Set<string>();
  const calls: string[] = [];
  return {
    id: G, banned, calls,
    bans: { fetch: async (id: string) => { await new Promise(r => setTimeout(r, fetchDelay)); return banned.has(id) ? { user: { id } } : null; } },
    ban: async (id: string) => { await new Promise(r => setTimeout(r, 5)); calls.push(`ban ${id}`); banned.add(id); },
  };
}

test("two moderators confirming a ban at the same moment: one ban, one case", async () => {
  const guild = fakeGuild();
  let cases = 0;
  const confirm = () => banOnce(guild, A, async () => { await guild.ban(A); cases++; return "case"; });
  const results = await Promise.all([confirm(), confirm(), confirm()]);
  assert.equal(results.filter(r => r.ok).length, 1);
  assert.deepEqual(results.filter(r => !r.ok).map(r => !r.ok && r.reason), ["already_banned", "already_banned"]);
  assert.deepEqual(guild.calls, [`ban ${A}`]);
  assert.equal(cases, 1);
});

test("bans of different members, or the same member in another server, don't wait on each other", async () => {
  const guild = fakeGuild();
  const other = { ...fakeGuild(), id: "800000000000000002" };
  const started: string[] = [];
  const slow = (g: typeof guild, id: string) => banOnce(g, id, async () => { started.push(`${g.id}:${id}`); await new Promise(r => setTimeout(r, 30)); await g.ban(id); });
  const t0 = Date.now();
  const results = await Promise.all([slow(guild, A), slow(guild, B), slow(other, A)]);
  assert.ok(results.every(r => r.ok));
  assert.ok(Date.now() - t0 < 80, "ran in parallel");
});

test("a ban that fails lets the next attempt try again", async () => {
  const guild = fakeGuild(0);
  const first = banOnce(guild, A, async () => { throw new Error("Missing Permissions"); });
  await assert.rejects(first, /Missing Permissions/);
  const second = await banOnce(guild, A, () => guild.ban(A));
  assert.equal(second.ok, true);
});

test("/ban and the dashboard ban go through banOnce", async () => {
  const fs = await import("node:fs");
  assert.match(fs.readFileSync("src/commands/moderation/ban.ts", "utf8"), /banOnce\(guild, target\.id,/);
  assert.match(fs.readFileSync("src/web/dashboard/extrasMongo.ts", "utf8"), /banOnce\(g, userId,/);
});

/* Economy */

/** Every store call waits 0-3 turns first; tracks whether any account ever went negative. */
function interleaved(store: ReturnType<typeof memoryEconomyStore>, seed = 7) {
  let s = seed;
  const rand = () => { s = (s * 1103515245 + 12345) & 0x7fffffff; return s % 4; };
  const negatives: string[] = [];
  const wrapped = new Proxy(store, {
    get(target, key, receiver) {
      const value = Reflect.get(target, key, receiver) as unknown;
      if (typeof value !== "function") return value;
      return async (...args: unknown[]) => {
        for (let i = rand(); i > 0; i--) await new Promise(r => setImmediate(r));
        const out = await (value as (...a: unknown[]) => unknown).apply(target, args);
        for (const acct of store.accounts.values()) if (acct.balance < 0 || acct.bank < 0) negatives.push(`${acct.userId} ${acct.balance}/${acct.bank} after ${String(key)}`);
        return out;
      };
    },
  }) as EconomyStore;
  return { wrapped, negatives };
}

function economy(config = {}, randomInt = (_max: number) => 1) {
  const store = memoryEconomyStore({ config: { ...DEFAULT_ECONOMY_CONFIG, enabled: true, payTaxPercent: 0, payDailyLimit: 0, gamblingEnabled: true, gambleCooldownSeconds: 0, gambleDailyLossCap: 0, gambleMaxBet: 10_000, ...config } });
  const { wrapped, negatives } = interleaved(store);
  return { store, negatives, service: new EconomyService(wrapped, { randomInt }) };
}

const total = (store: ReturnType<typeof memoryEconomyStore>, ...ids: string[]) =>
  ids.reduce((n, id) => { const a = store.accounts.get(`${G}:${id}`); return n + (a ? a.balance + a.bank : 0); }, 0);

test("pay ring: 60 concurrent transfers between three members conserve every coin and never overdraw", async () => {
  const { store, service, negatives } = economy();
  for (const id of [A, B, C]) await store.setBalance(G, id, 500);
  const pairs: Array<[string, string]> = [[A, B], [B, C], [C, A], [B, A], [C, B], [A, C]];
  const amounts = Array.from({ length: 60 }, (_, i) => 37 + ((i * 53) % 260));
  const outcomes = await Promise.all(amounts.map((amt, i) => service.pay(G, pairs[i % 6][0], pairs[i % 6][1], amt).then(r => ({ r, from: pairs[i % 6][0], to: pairs[i % 6][1], amt }))));
  assert.deepEqual(negatives, []);
  assert.equal(total(store, A, B, C), 1500, "no coins created or lost");
  const expected = new Map([[A, 500], [B, 500], [C, 500]]);
  for (const { r, from, to, amt } of outcomes) if (r.ok) { expected.set(from, expected.get(from)! - amt); expected.set(to, expected.get(to)! + amt); }
  for (const id of [A, B, C]) assert.equal(store.accounts.get(`${G}:${id}`)!.balance, expected.get(id), `balance of ${id} matches the successful transfers`);
  assert.ok(outcomes.some(o => !o.r.ok), "some transfers were refused for lack of funds (the race was real)");
});

test("one account under a storm of pays, bets, staff takes and bank moves: no overdraft, no double-spend", async () => {
  const { store, service, negatives } = economy();
  await store.setBalance(G, A, 1000, 0);
  await store.setBalance(G, B, 0);
  const ops: Array<Promise<{ kind: string; amount: number; ok: boolean }>> = [];
  for (let i = 0; i < 12; i++) ops.push(service.pay(G, A, B, 150).then(r => ({ kind: "pay", amount: 150, ok: r.ok })));
  for (let i = 0; i < 12; i++) ops.push(service.gamble(G, A, 100, { game: "coinflip", call: "heads" }).then(r => ({ kind: "bet", amount: r.ok ? r.bet - r.result.payout : 0, ok: r.ok })));
  for (let i = 0; i < 6; i++) ops.push(service.adjust(G, A, "take", 120, B, null).then(r => ({ kind: "take", amount: 120, ok: r.ok })));
  for (let i = 0; i < 6; i++) ops.push(service.deposit(G, A, 200).then(r => ({ kind: "deposit", amount: 0, ok: r.ok })));
  for (let i = 0; i < 6; i++) ops.push(service.withdraw(G, A, 200).then(r => ({ kind: "withdraw", amount: 0, ok: r.ok })));
  const done = await Promise.all(ops);
  assert.deepEqual(negatives, [], "no account was ever negative, even for a moment");
  const spent = done.filter(d => d.ok).reduce((n, d) => n + d.amount, 0);
  assert.ok(spent <= 1000, `spent ${spent} out of 1000`);
  assert.equal(total(store, A), 1000 - spent, "what A has left is exactly what the successful actions say");
  const paid = done.filter(d => d.kind === "pay" && d.ok).length * 150;
  assert.equal(total(store, B), paid, "B received exactly the successful payments");
  assert.ok(done.some(d => !d.ok), "some actions were refused");
});

test("mongo: every debit and negative update carries a balance guard in the query filter", () => {
  assert.deepEqual(accountFilter(G, A, withBounds({ inc: { balance: -150, payTotal: 150 } })), { guildId: G, userId: A, balance: { $gte: 150 } });
  assert.deepEqual(accountFilter(G, A, withBounds({ inc: { balance: -200, bank: 200 } })), { guildId: G, userId: A, balance: { $gte: 200 }, bank: { $not: { $gt: MAX_BALANCE - 200 } } });
});

