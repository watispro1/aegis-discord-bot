/**
 * Bot and backend fixes after 4.3.0: the five items left open by the 4.3.0
 * review (page-cache keys, batched shared rate-limit writes, encrypted OAuth
 * tokens in sessions, bulk ban in /massban, timeout extension cases on undo).
 * Items 4 and 5 are in botBackendModeration.test.ts and the follow-up review
 * of src/ in backendReview.test.ts.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { HtmlCache, cacheQuery, htmlCacheKey } from "../src/web/pageCache";
import { HtmlCache as ReexportedHtmlCache } from "../src/web/serverMiddleware";
import { mongoRateLimitStore, type CounterIncrement } from "../src/web/dashboard/rateLimitStore";
import { RateLimiter } from "../src/web/dashboard/security";
import {
  isSealedToken,
  openToken,
  sealToken,
  SEALED_TOKEN_PREFIX,
} from "../src/web/dashboard/tokenCrypto";
import {
  memorySessionStore,
  mongoSessionStore,
  type SessionData,
} from "../src/web/dashboard/sessions";
import { DashboardSessionModel } from "../src/database/mongo";

const src = (...p: string[]) => readFileSync(join(__dirname, "..", "src", ...p), "utf8");

/* 1. Page cache keys */

test("cacheQuery keeps only the parameters a page reads, first value, trimmed and capped", () => {
  const allowed = { q: 5, cat: 10 };
  assert.deepEqual(cacheQuery({ q: "  ban  ", utm_source: "x", fbclid: "y" }, allowed), {
    q: "ban",
  });
  assert.deepEqual(
    cacheQuery({ q: ["kick", "ban"] }, allowed),
    { q: "kick" },
    "a repeated parameter counts once",
  );
  assert.deepEqual(
    cacheQuery({ q: "abcdefgh" }, allowed),
    { q: "abcde" },
    "cut to its maximum length",
  );
  assert.deepEqual(
    cacheQuery({ q: { nested: "1" }, cat: "" }, allowed),
    {},
    "objects and empty values are dropped",
  );
  assert.deepEqual(cacheQuery(undefined, allowed), {});
  assert.deepEqual(
    cacheQuery({ q: "x" }, {}),
    {},
    "a page that reads nothing ignores every parameter",
  );
});

test("tracking tags and junk parameters share one page-cache entry", () => {
  const allowed = { q: 100 };
  const a = htmlCacheKey("/commands", cacheQuery({ q: "ban", utm_source: "news" }, allowed));
  const b = htmlCacheKey(
    "/commands",
    cacheQuery({ q: "ban", fbclid: "abc", r: String(Math.random()) }, allowed),
  );
  assert.equal(a, b);
  assert.notEqual(a, htmlCacheKey("/commands", cacheQuery({ q: "kick" }, allowed)));
  assert.equal(htmlCacheKey("/docs", cacheQuery({ x: "1" }, {})), htmlCacheKey("/docs", {}));
});

test("server.ts keys and renders public pages from cacheQuery, and /commands lists its filters (siteRouteTable.ts)", () => {
  const server = src("web", "server.ts");
  assert.match(server, /const query = cacheQuery\(req\.query \?\? \{\}, route\.query \?\? \{\}\);/);
  // The route table moved to siteRouteTable.ts in 4.5.0.
  const table = src("web", "siteRouteTable.ts");
  assert.match(table, /path: "\/commands",[^}]*query: COMMANDS_QUERY/);
  for (const name of ["q", "cat", "access", "subs", "auto", "premium"])
    assert.match(table, new RegExp(`COMMANDS_QUERY = \\{[^}]*\\b${name}:`));
  assert.equal(ReexportedHtmlCache, HtmlCache, "serverMiddleware still exports the cache");
});

test("HtmlCache is bounded by bytes and sweeps expired entries on writes", () => {
  let now = 1_000;
  const cache = new HtmlCache(1_000, 100, () => now, 100);
  cache.set("a", "x".repeat(20)); // 40 bytes
  cache.set("b", "y".repeat(20)); // 80 bytes
  cache.set("c", "z".repeat(20)); // 120 > 100: "a" goes
  assert.equal(cache.get("a"), undefined);
  assert.ok(cache.get("b") && cache.get("c"));
  assert.ok(cache.bytes <= 100);
  cache.set("huge", "h".repeat(80)); // 160 bytes alone: served but never stored
  assert.equal(cache.get("huge"), undefined);
  cache.setGzip("c", "z".repeat(20), Buffer.alloc(30));
  assert.ok(cache.bytes <= 100, "gzip bytes count toward the budget");

  now += 2_000;
  cache.set("d", "d");
  assert.equal(cache.size, 1, "expired entries were swept by the write, not left until read");
  assert.equal(cache.bytes, 2);
});

/* 2. Batched shared rate-limit writes */

function fakeCounter() {
  const totals = new Map<string, number>();
  const calls: Array<{ id: string; by: number }> = [];
  let fail = false;
  const inc: CounterIncrement = async (id, by) => {
    calls.push({ id, by });
    if (fail) throw new Error("db down");
    const total = (totals.get(id) ?? 0) + by;
    totals.set(id, total);
    return total;
  };
  return {
    inc,
    calls,
    totals,
    setFail: (v: boolean) => {
      fail = v;
    },
  };
}

test("shared rate limits: reads far below the limit are written in batches, not one upsert each", async () => {
  const c = fakeCounter();
  const store = mongoRateLimitStore({ inc: c.inc, flushMs: 0 });
  const now = 1_700_000_000_000;
  for (let i = 0; i < 100; i++)
    assert.equal((await store.hit("page", "1.2.3.4", 240, 60_000, now)).allowed, true);
  await store.flush(now);
  assert.ok(c.calls.length <= 5, `100 hits took ${c.calls.length} writes`);
  assert.equal([...c.totals.values()][0], 100, "every hit is still counted");
  store.stop();
});

test("shared rate limits: the cap holds, near the limit every hit is checked, then refused without writes", async () => {
  const c = fakeCounter();
  const store = mongoRateLimitStore({ inc: c.inc, flushMs: 0 });
  const now = 1_700_000_000_000;
  const results = [];
  for (let i = 0; i < 25; i++)
    results.push((await store.hit("auth", "k", 20, 60_000, now)).allowed);
  assert.equal(results.filter(Boolean).length, 20);
  assert.deepEqual(results.slice(20), [false, false, false, false, false]);
  const writes = c.calls.length;
  const denied = await store.hit("auth", "k", 20, 60_000, now);
  assert.equal(denied.allowed, false);
  assert.ok(denied.retryAfterSeconds >= 1);
  assert.equal(c.calls.length, writes, "a blocked window answers from memory");
  store.stop();
});

test("shared rate limits: another instance's hits count, and a database failure falls back to memory", async () => {
  const c = fakeCounter();
  const a = mongoRateLimitStore({ inc: c.inc, flushMs: 0 });
  const b = mongoRateLimitStore({ inc: c.inc, flushMs: 0 });
  const now = 1_700_000_000_000;
  for (let i = 0; i < 10; i++) await a.hit("post", "k", 10, 60_000, now);
  await a.flush(now);
  // B lets through at most one batch (here one hit) before its write shows it A's ten.
  await b.hit("post", "k", 10, 60_000, now);
  await b.flush(now);
  assert.equal(
    (await b.hit("post", "k", 10, 60_000, now)).allowed,
    false,
    "instance B sees A's ten",
  );

  const d = fakeCounter();
  d.setFail(true);
  const s = mongoRateLimitStore({ inc: d.inc, flushMs: 0 });
  const r = [];
  for (let i = 0; i < 4; i++) r.push((await s.hit("export", "k", 3, 60_000, now)).allowed);
  assert.deepEqual(r, [true, true, true, false], "the in-memory fallback still enforces the limit");
  a.stop();
  b.stop();
  s.stop();
});

test("shared rate limits: windows that ended are dropped and the map is bounded", async () => {
  const c = fakeCounter();
  const store = mongoRateLimitStore({ inc: c.inc, flushMs: 0, maxWindows: 3 });
  const now = 1_700_000_000_000;
  for (let i = 0; i < 10; i++) await store.hit("page", `ip${i}`, 240, 60_000, now);
  assert.ok(store.size() <= 3);
  await store.flush(now);
  await store.hit("page", "x", 240, 60_000, now + 120_000);
  await store.flush(now + 120_000);
  assert.equal(store.size(), 1);
  store.stop();
});

test("the in-memory RateLimiter evicts the least recently seen key instead of scanning when full", () => {
  const rl = new RateLimiter(5, 60_000, 3);
  rl.hit("a", 0);
  rl.hit("b", 1);
  rl.hit("c", 2);
  rl.hit("a", 3); // a is now the most recent
  rl.hit("d", 4); // evicts b
  assert.equal(rl.size, 3);
  for (let i = 0; i < 4; i++) rl.hit("a", 5);
  assert.equal(rl.hit("a", 6).allowed, false, "a kept its count");
  assert.equal(rl.hit("b", 7).allowed, true, "b started over");
});

/* 3. Encrypted OAuth tokens */

const SID = "s".repeat(43);
const SECRET = "x".repeat(40);

test("tokens are sealed with AES-GCM under the session, and only that session and secret open them", () => {
  const sealed = sealToken("discord-token-123", SID, SECRET);
  assert.ok(sealed.startsWith(SEALED_TOKEN_PREFIX) && isSealedToken(sealed));
  assert.ok(!sealed.includes("discord-token-123"));
  assert.notEqual(sealed, sealToken("discord-token-123", SID, SECRET), "a fresh IV every time");
  assert.equal(openToken(sealed, SID, SECRET), "discord-token-123");
  assert.equal(openToken(sealed, "t".repeat(43), SECRET), null, "another session's key");
  assert.equal(openToken(sealed, SID, "y".repeat(40)), null, "a rotated secret");
  const raw = Buffer.from(sealed.slice(SEALED_TOKEN_PREFIX.length), "base64url");
  raw[raw.length - 1] ^= 1;
  assert.equal(
    openToken(SEALED_TOKEN_PREFIX + raw.toString("base64url"), SID, SECRET),
    null,
    "tampering is detected",
  );
  assert.equal(openToken(`${SEALED_TOKEN_PREFIX}abc`, SID, SECRET), null, "truncated");
  assert.equal(
    openToken("legacy-plain-token", SID, SECRET),
    "legacy-plain-token",
    "sessions saved before this still work",
  );
  assert.equal(openToken("", SID, SECRET), null);
});

function sessionData(): SessionData {
  const now = new Date(1_700_000_000_000);
  return {
    userId: "100000000000000001",
    username: "mod",
    globalName: null,
    avatar: null,
    accessToken: "plain-access-token",
    tokenExpiresAt: new Date(now.getTime() + 3_600_000),
    guilds: [],
    guildsFetchedAt: now,
    createdAt: now,
    expiresAt: new Date(now.getTime() + 86_400_000),
    lastSeenAt: now,
  };
}

test("the memory session store keeps the token sealed and hands it back opened", async () => {
  const store = memorySessionStore({ secret: SECRET });
  await store.create(SID, sessionData());
  assert.ok(isSealedToken(store.storedToken(SID)));
  assert.ok(!String(store.storedToken(SID)).includes("plain-access-token"));
  assert.equal((await store.get(SID, 1_700_000_000_000))?.accessToken, "plain-access-token");
});

test("the Mongo session store writes the sealed token and treats one that will not open as signed out", async () => {
  const model = DashboardSessionModel as unknown as Record<string, unknown>;
  const savedCreate = model.create;
  const savedFindOne = model.findOne;
  let stored: Record<string, unknown> | null = null;
  model.create = async (doc: Record<string, unknown>) => {
    stored = { ...doc };
    return doc;
  };
  model.findOne = () => ({ lean: async () => stored });
  try {
    const store = mongoSessionStore({ secret: SECRET });
    await store.create(SID, sessionData());
    const doc = stored as unknown as Record<string, unknown>;
    assert.ok(isSealedToken(doc.accessToken), "never written in plain text");
    assert.equal(typeof doc.sidHash, "string");
    assert.equal((await store.get(SID, 1_700_000_000_000))?.accessToken, "plain-access-token");
    assert.equal(
      await mongoSessionStore({ secret: "z".repeat(40) }).get(SID, 1_700_000_000_000),
      null,
    );
    doc.accessToken = "legacy-token";
    assert.equal((await store.get(SID, 1_700_000_000_000))?.accessToken, "legacy-token");
  } finally {
    model.create = savedCreate;
    model.findOne = savedFindOne;
  }
  assert.match(
    src("web", "server.ts"),
    /mongoSessionStore\(\{ secret: dashboardConfig\?\.sessionSecret \}\)/,
  );
});
