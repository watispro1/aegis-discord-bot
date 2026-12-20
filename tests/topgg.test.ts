/** top.gg: stats poster (mocked fetch), vote webhook auth, idempotency, the thank-you DM and the legacy alias. No network, no Mongo. Claims, /vote, reminders and streaks are in topggVoteClaim, topggReminders and topggStreaks tests. */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import {
  POST_INTERVAL_MS,
  nextDelay,
  postStats,
  retryAfterMs,
  startStatsPoster,
  statsPayload,
} from "../src/services/topgg";
import {
  VOTE_COOLDOWN_MS,
  memoryVoteStore,
  parseWebhookVote,
  perkAmount,
  votePerkConfig,
  votePerkEnvProblem,
  voteUrl,
} from "../src/services/topggVotes";
import { memoryReminderStore } from "../src/services/topggReminders";
import {
  TOPGG_WEBHOOK_PATHS,
  registerTopggWebhook,
  resetLegacyWebhookWarning,
} from "../src/web/topggWebhook";

type Call = {
  url: string;
  init: { method: string; headers: Record<string, string>; body: string };
};
const headers = (h: Record<string, string> = {}) => ({
  get: (n: string) => h[n.toLowerCase()] ?? null,
});
function mockFetch(responses: Array<{ status: number; h?: Record<string, string> } | Error>) {
  const calls: Call[] = [];
  const fn = async (url: string, init: Call["init"]) => {
    calls.push({ url, init });
    const next = responses.shift() ?? { status: 200 };
    if (next instanceof Error) throw next;
    return {
      ok: next.status >= 200 && next.status < 300,
      status: next.status,
      headers: headers(next.h),
    };
  };
  return { fn, calls };
}

/* Stats poster */

test("stats: payload has server_count, and shard fields only when sharded", () => {
  assert.deepEqual(statsPayload(42), { server_count: 42 });
  assert.deepEqual(statsPayload(42, { id: 0, count: 1 }), { server_count: 42 });
  assert.deepEqual(statsPayload(7, { id: 1, count: 4 }), {
    server_count: 7,
    shard_id: 1,
    shard_count: 4,
  });
});

test("stats: POSTs to top.gg with the token and JSON body", async () => {
  const f = mockFetch([{ status: 200 }]);
  const r = await postStats(f.fn, "tok", "123456789012345678", { server_count: 5 });
  assert.deepEqual(r, { ok: true });
  assert.equal(f.calls[0]!.url, "https://top.gg/api/bots/123456789012345678/stats");
  assert.equal(f.calls[0]!.init.method, "POST");
  assert.equal(f.calls[0]!.init.headers.Authorization, "tok");
  assert.deepEqual(JSON.parse(f.calls[0]!.init.body), { server_count: 5 });
});

test("stats: 429 waits for Retry-After, errors back off, never throws", async () => {
  const f = mockFetch([
    { status: 429, h: { "retry-after": "120" } },
    new Error("boom"),
    { status: 500 },
  ]);
  const limited = await postStats(f.fn, "t", "1", { server_count: 1 });
  assert.deepEqual(limited, { ok: false, status: 429, retryAfterMs: 120_000 });
  assert.equal(nextDelay(limited, 1), 120_000);
  const network = await postStats(f.fn, "t", "1", { server_count: 1 });
  assert.equal(network.ok, false);
  assert.equal(nextDelay(network, 1), 60_000);
  assert.equal(nextDelay(network, 2), 120_000);
  assert.equal(
    nextDelay(network, 10),
    POST_INTERVAL_MS,
    "backoff is capped at the normal interval",
  );
  const server = await postStats(f.fn, "t", "1", { server_count: 1 });
  assert.equal(server.ok, false);
  assert.equal(nextDelay({ ok: true }, 0), POST_INTERVAL_MS);
  assert.equal(nextDelay({ ok: false, status: 401, retryAfterMs: null }, 1), POST_INTERVAL_MS);
  assert.equal(retryAfterMs(null), null);
  assert.equal(retryAfterMs("abc"), null);
  assert.equal(retryAfterMs("999999"), 2 * 60 * 60 * 1000, "capped at two hours");
});

test("stats poster: off without a token; posts on start and schedules the next run", async () => {
  assert.equal(startStatsPoster({ token: "  ", botId: () => "1", serverCount: () => 1 }), null);
  const f = mockFetch([{ status: 200 }, { status: 429, h: { "retry-after": "90" } }]);
  const timers: number[] = [];
  const poster = startStatsPoster({
    token: "tok",
    botId: () => "1",
    serverCount: () => 3,
    fetchImpl: f.fn,
    setTimer: (_fn, ms) => {
      timers.push(ms);
      return {};
    },
    clearTimer: () => undefined,
  });
  assert.ok(poster);
  await new Promise((r) => setImmediate(r));
  assert.equal(f.calls.length, 1);
  assert.deepEqual(timers, [POST_INTERVAL_MS]);
  const again = await poster.runOnce();
  assert.deepEqual(again, { ok: false, status: 429, retryAfterMs: 90_000 });
  poster.stop();
});

test("stats poster: skips posting until the bot ID is known", async () => {
  const f = mockFetch([]);
  const poster = startStatsPoster({
    token: "t",
    botId: () => null,
    serverCount: () => 1,
    fetchImpl: f.fn,
    setTimer: () => ({}),
    clearTimer: () => undefined,
  });
  assert.equal(await poster!.runOnce(), null);
  assert.equal(f.calls.length, 0);
  poster!.stop();
});

/* Perk config and parsing */

test("perk config: defaults, off switch, bad values fall back", () => {
  assert.deepEqual(votePerkConfig({}), { coins: 200, weekendMultiplier: 2 });
  assert.deepEqual(votePerkConfig({ TOPGG_VOTE_COINS: "0", TOPGG_VOTE_WEEKEND_MULTIPLIER: "1" }), {
    coins: 0,
    weekendMultiplier: 1,
  });
  assert.deepEqual(
    votePerkConfig({ TOPGG_VOTE_COINS: "-5", TOPGG_VOTE_WEEKEND_MULTIPLIER: "99" }),
    { coins: 200, weekendMultiplier: 2 },
  );
  assert.equal(perkAmount({ coins: 200, weekendMultiplier: 2 }, true), 400);
  assert.equal(perkAmount({ coins: 0, weekendMultiplier: 2 }, true), 0);
  assert.equal(votePerkEnvProblem("TOPGG_VOTE_COINS", "abc"), "must be a whole number");
  assert.equal(votePerkEnvProblem("TOPGG_VOTE_WEEKEND_MULTIPLIER", "0"), "must be between 1 and 5");
  assert.equal(votePerkEnvProblem("TOPGG_VOTE_COINS", "250"), null);
});

test("webhook body: upvote, test, and invalid shapes", () => {
  const user = "123456789012345678";
  assert.deepEqual(parseWebhookVote({ bot: "1", user, type: "upvote", isWeekend: true }), {
    kind: "upvote",
    userId: user,
    weekend: true,
  });
  assert.deepEqual(parseWebhookVote({ user, type: "test" }), { kind: "test", userId: user });
  assert.equal(parseWebhookVote({ user: "abc", type: "upvote" }).kind, "invalid");
  assert.equal(parseWebhookVote({ user, type: "downvote" }).kind, "invalid");
  assert.equal(parseWebhookVote(["x"]).kind, "invalid");
  assert.equal(voteUrl("42"), "https://top.gg/bot/42/vote");
});

/* Webhook route */

async function webhookServer(
  opts: { secret?: string; failStore?: boolean; now?: () => number } = {},
) {
  const store = memoryVoteStore();
  const reminders = memoryReminderStore();
  const dms: Array<{ userId: string; content: string }> = [];
  const warnings: string[] = [];
  const app = express();
  resetLegacyWebhookWarning();
  registerTopggWebhook(app, {
    reminders: () => reminders,
    warn: (m) => warnings.push(m),
    store: () =>
      opts.failStore
        ? {
            ...store,
            record: async () => {
              throw new Error("db down");
            },
          }
        : store,
    perk: () => ({ coins: 200, weekendMultiplier: 2 }),
    secret: () => opts.secret,
    now: opts.now,
    sendDm: async (userId, content) => {
      dms.push({ userId, content });
    },
  });
  const server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  const origin = "http://127.0.0.1:" + (server.address() as AddressInfo).port;
  const post = (path: string, body: unknown, auth?: string) =>
    fetch(origin + path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth === undefined ? {} : { Authorization: auth }),
      },
      body: JSON.stringify(body),
    });
  return {
    store,
    reminders,
    dms,
    warnings,
    post,
    close: () => new Promise((r) => server.close(r)),
  };
}

const USER = "123456789012345678";
/** Lets the after-response work (reminder update, thank-you DM) finish. */
const settle = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

test("webhook auth: 503 without a secret, 401 on a wrong or missing header, 200 on the right one", async () => {
  const off = await webhookServer({});
  assert.equal(
    (await off.post("/webhooks/topgg", { user: USER, type: "upvote" }, "x")).status,
    503,
  );
  await off.close();
  const s = await webhookServer({ secret: "s3cret-value" });
  assert.equal((await s.post("/webhooks/topgg", { user: USER, type: "upvote" })).status, 401);
  assert.equal(
    (await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "s3cret-valuX")).status,
    401,
  );
  assert.equal(
    (await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "short")).status,
    401,
  );
  assert.equal(s.store.rows.size, 0, "nothing stored before auth");
  for (const path of TOPGG_WEBHOOK_PATHS)
    assert.equal(
      (await s.post(path, { user: USER, type: "upvote" }, "s3cret-value")).status,
      200,
      path,
    );
  await s.close();
});

test("webhook: test votes are acknowledged without storing or DMing", async () => {
  const s = await webhookServer({ secret: "k" });
  const res = await s.post("/webhooks/topgg", { bot: "1", user: USER, type: "test" }, "k");
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: "ok", test: true });
  assert.equal(s.store.rows.size, 0);
  assert.equal(s.dms.length, 0);
  assert.equal((await s.post("/webhooks/topgg", { user: USER, type: "nope" }, "k")).status, 400);
  await s.close();
});

test("webhook idempotency: a redelivered vote is recorded once, DMs once; a vote 12 h later counts", async () => {
  let now = Date.UTC(2026, 11, 13, 12);
  const s = await webhookServer({ secret: "k", now: () => now });
  const first = await (
    await s.post("/webhooks/topgg", { user: USER, type: "upvote", isWeekend: true }, "k")
  ).json();
  now += 60_000;
  const repeat = await (
    await s.post("/api/topgg/webhook", { user: USER, type: "upvote", isWeekend: true }, "k")
  ).json();
  assert.deepEqual(first, { status: "ok", duplicate: false });
  assert.deepEqual(repeat, { status: "ok", duplicate: true });
  await settle();
  assert.equal(s.dms.length, 1);
  assert.match(s.dms[0]!.content, /400 coin/);
  const rec = s.store.rows.get(USER)!;
  assert.equal(rec.votes, 1);
  assert.equal(rec.perkAmount, 400);
  now += VOTE_COOLDOWN_MS;
  assert.equal(
    (
      await (
        await s.post("/webhooks/topgg", { user: USER, type: "upvote", isWeekend: false }, "k")
      ).json()
    ).duplicate,
    false,
  );
  assert.equal(s.store.rows.get(USER)!.votes, 2);
  assert.equal(
    s.store.rows.get(USER)!.perkAmount,
    220,
    "a new vote replaces the bonus (here 200 plus a 10% streak bonus), it does not stack",
  );
  await s.close();
});

test("webhook: a storage failure answers 500 so top.gg retries", async () => {
  const s = await webhookServer({ secret: "k", failStore: true });
  assert.equal((await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "k")).status, 500);
  assert.equal(s.dms.length, 0);
  await s.close();
});

test("webhook: the thank-you DM has the claim hint, the streak and the reminder state", async () => {
  let now = Date.UTC(2026, 11, 14, 12);
  const s = await webhookServer({ secret: "k", now: () => now });
  await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "k");
  await settle();
  assert.match(s.dms[0]!.content, /press \*\*Claim here\*\*/);
  assert.doesNotMatch(s.dms[0]!.content, /Vote streak/, "no streak line for a first vote");
  assert.match(s.dms[0]!.content, /\/vote reminder:on/);
  await s.reminders.enable(USER, null, new Date(now));
  now += VOTE_COOLDOWN_MS + 60 * 60 * 1000;
  await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "k");
  await settle();
  const second = s.dms[1]!.content;
  assert.match(second, /Vote streak: \*\*2\*\* in a row/);
  assert.match(second, /\*\*220 coin\*\*/, "200 + 10% streak bonus");
  assert.doesNotMatch(second, /reminder:on/, "reminders are already on");
  assert.equal(
    s.reminders.rows.get(USER)!.remindAt!.getTime(),
    now + VOTE_COOLDOWN_MS,
    "the vote scheduled the next reminder",
  );
  await s.close();
});

test("webhook: the legacy path still works and logs one deprecation warning", async () => {
  const s = await webhookServer({ secret: "k", now: () => Date.UTC(2026, 11, 14) });
  assert.equal((await s.post("/webhooks/topgg", { user: USER, type: "test" }, "k")).status, 200);
  assert.equal(s.warnings.length, 0, "the current path does not warn");
  for (let i = 0; i < 3; i++)
    assert.equal(
      (await s.post("/api/topgg/webhook", { user: USER, type: "test" }, "k")).status,
      200,
    );
  assert.equal(s.warnings.length, 1);
  assert.match(s.warnings[0]!, /deprecated \/api\/topgg\/webhook[\s\S]*\/webhooks\/topgg/);
  await s.close();
});

test("initTopGG starts the poster and the vote-reminder scan; stopTopGG (exported for shutdown) stops both and is safe twice", async () => {
  const { initTopGG, stopTopGG } = await import("../src/services/topgg");
  const before = process.env.TOPGG_TOKEN;
  delete process.env.TOPGG_TOKEN;
  try {
    const client = {
      user: { id: "123456789012345678" },
      guilds: { cache: new Map() },
      users: { send: async () => undefined },
    };
    initTopGG(client as never);
    initTopGG(client as never);
    stopTopGG();
    stopTopGG();
  } finally {
    if (before !== undefined) process.env.TOPGG_TOKEN = before;
  }
});
