/** top.gg: stats poster (mocked fetch), vote webhook auth and idempotency, the voter perk and /vote. No network, no Mongo. */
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
  claimVotePerk,
  memoryVoteStore,
  parseWebhookVote,
  perkAmount,
  setVoteStore,
  voteStatusLines,
  votePerkConfig,
  votePerkEnvProblem,
  voteUrl,
} from "../src/services/topggVotes";
import { TOPGG_WEBHOOK_PATHS, registerTopggWebhook } from "../src/web/topggWebhook";
import { memoryEconomy } from "../src/services/economyService";
import { command as voteCommand, setVotePerkEconomy } from "../src/commands/general/vote";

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
  const dms: Array<{ userId: string; content: string }> = [];
  const app = express();
  registerTopggWebhook(app, {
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
  return { store, dms, post, close: () => new Promise((r) => server.close(r)) };
}

const USER = "123456789012345678";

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
  await new Promise((r) => setImmediate(r));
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
    200,
    "a new vote replaces the bonus, it does not stack",
  );
  await s.close();
});

test("webhook: a storage failure answers 500 so top.gg retries", async () => {
  const s = await webhookServer({ secret: "k", failStore: true });
  assert.equal((await s.post("/webhooks/topgg", { user: USER, type: "upvote" }, "k")).status, 500);
  assert.equal(s.dms.length, 0);
  await s.close();
});

/* Perk claim */

test("perk claim: pays once into a server with the economy on, logged as a vote", async () => {
  const votes = memoryVoteStore();
  const { service } = memoryEconomy();
  const perk = { coins: 200, weekendMultiplier: 2 };
  assert.equal((await claimVotePerk(votes, service, perk, USER, "g1")).status, "none");
  await votes.record(USER, new Date(1_000), false, 200, 0);
  assert.equal((await claimVotePerk(votes, service, perk, USER, null)).status, "not_here");
  assert.equal(
    (await claimVotePerk(votes, service, { coins: 0, weekendMultiplier: 2 }, USER, "g1")).status,
    "off",
  );
  const claimed = await claimVotePerk(votes, service, perk, USER, "g1");
  assert.deepEqual(claimed, { status: "claimed", amount: 200, balance: 200 });
  assert.equal(
    (await claimVotePerk(votes, service, perk, USER, "g2")).status,
    "none",
    "one claim per vote",
  );
  const history = await service.history("g1", USER);
  assert.equal(history[0]!.type, "vote");
  assert.equal(history[0]!.amount, 200);
});

test("perk claim: economy off keeps the bonus; a failed credit gives it back", async () => {
  const votes = memoryVoteStore();
  const perk = { coins: 200, weekendMultiplier: 2 };
  await votes.record(USER, new Date(1_000), false, 200, 0);
  const off = { config: async () => ({ enabled: false }), grant: async () => ({ balance: 0 }) };
  assert.equal((await claimVotePerk(votes, off, perk, USER, "g1")).status, "economy_off");
  const full = { config: async () => ({ enabled: true }), grant: async () => null };
  assert.equal((await claimVotePerk(votes, full, perk, USER, "g1")).status, "failed");
  assert.equal(votes.rows.get(USER)!.perkPending, true, "bonus is still waiting");
});

/* /vote */

function fakeInteraction(guildId: string | null) {
  const replies: Array<{
    embeds: Array<{ toJSON(): { description?: string } }>;
    components: Array<{ toJSON(): { components: Array<{ url?: string }> } }>;
    flags?: unknown;
  }> = [];
  return {
    replies,
    interaction: {
      guildId,
      user: { id: USER },
      client: { user: { id: "987654321098765432" } },
      reply: async (payload: (typeof replies)[number]) => {
        replies.push(payload);
      },
    },
  };
}

test("/vote: shows the vote link, cooldown and perk, and claims the bonus in the server", async () => {
  const votes = memoryVoteStore();
  setVoteStore(votes);
  const { service } = memoryEconomy();
  setVotePerkEconomy(() => service);
  try {
    assert.equal(voteCommand.data.name, "vote");
    const fresh = fakeInteraction(null);
    await voteCommand.execute(fresh.interaction as never);
    const freshText = fresh.replies[0]!.embeds[0]!.toJSON().description!;
    assert.match(freshText, /You can vote now/);
    assert.match(freshText, /Voter perk/);
    assert.equal(
      fresh.replies[0]!.components[0]!.toJSON().components[0]!.url,
      "https://top.gg/bot/987654321098765432/vote",
    );

    await votes.record(USER, new Date(Date.now() - 60_000), false, 200, 0);
    const dm = fakeInteraction(null);
    await voteCommand.execute(dm.interaction as never);
    assert.match(
      dm.replies[0]!.embeds[0]!.toJSON().description!,
      /You can vote again <t:\d+:R>[\s\S]*unclaimed bonus/,
    );

    const inGuild = fakeInteraction("g1");
    await voteCommand.execute(inGuild.interaction as never);
    assert.match(inGuild.replies[0]!.embeds[0]!.toJSON().description!, /Added \*\*200 coins\*\*/);
    assert.equal((await service.balance("g1", USER)).balance, 200);
  } finally {
    setVoteStore(null);
    setVotePerkEconomy(null);
  }
});

test("/vote status lines: perk off hides the perk", () => {
  const lines = voteStatusLines(null, { coins: 0, weekendMultiplier: 2 }, { status: "off" }, 0);
  assert.deepEqual(lines, ["✅ You can vote now."]);
});
