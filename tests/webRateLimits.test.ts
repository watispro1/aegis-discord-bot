import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { registerStripeWebhook, STRIPE_WEBHOOK_PATH } from "../src/web/stripeWebhook";
import { registerTopggWebhook, TOPGG_LEGACY_WEBHOOK_PATH, TOPGG_WEBHOOK_PATH } from "../src/web/topggWebhook";
import { API_RATE_MAX_CLIENTS, apiRateLimit, apiRateLimitSize, resetApiRateLimit, sweepApiRateLimits } from "../src/web/serverMiddleware";
import { rateLimitKey } from "../src/web/clientIp";

async function withApp(app: express.Express, run: (url: string) => Promise<void>): Promise<void> {
  const server = app.listen(0);
  await new Promise<void>(r => server.once("listening", () => r()));
  try {
    await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    await new Promise<void>(r => server.close(() => r()));
  }
}

test("server.ts registers the Stripe webhook before the /api rate limiter", () => {
  const src = readFileSync(join(__dirname, "..", "src", "web", "server.ts"), "utf8");
  const webhook = src.indexOf("registerStripeWebhook(app)");
  const limiter = src.indexOf('app.use("/api"');
  assert.ok(webhook > 0 && limiter > 0, "both are registered");
  assert.ok(webhook < limiter, "the webhook is matched before the limiter runs");
  assert.equal(src.split("registerStripeWebhook(app)").length, 2, "registered once");
});

test("the Stripe webhook is never rate limited; other /api routes still are", async () => {
  const app = express();
  app.set("trust proxy", false);
  // Same order as server.ts: the webhook first, then the /api limiter.
  registerStripeWebhook(app, { secret: () => null });
  app.use("/api", apiRateLimit);
  app.get("/api/ping", (_req, res) => { res.json({ ok: true }); });
  await withApp(app, async url => {
    for (let i = 0; i < 130; i++) {
      const res = await fetch(url + STRIPE_WEBHOOK_PATH, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
      assert.notEqual(res.status, 429, `webhook request ${i + 1}`);
      await res.arrayBuffer();
    }
    let limited = false;
    for (let i = 0; i < 130 && !limited; i++) {
      const res = await fetch(url + "/api/ping");
      limited = res.status === 429;
      await res.arrayBuffer();
    }
    assert.ok(limited, "the rest of /api keeps its limit");
  });
});

/* IPv6 /64 keys and the bounded in-memory limiter */

test("rateLimitKey: IPv4 as is, IPv6 by /64, IPv4-mapped as IPv4", () => {
  assert.equal(rateLimitKey("203.0.113.9"), "203.0.113.9");
  assert.equal(rateLimitKey("2001:db8:1:2:3:4:5:6"), "2001:db8:1:2::/64");
  assert.equal(rateLimitKey("2001:0db8:0001:0002:ffff:0:0:1"), "2001:db8:1:2::/64", "leading zeros dropped");
  assert.equal(rateLimitKey("2001:DB8:1:2::abcd"), "2001:db8:1:2::/64", "case folded");
  assert.equal(rateLimitKey("2001:db8::1"), "2001:db8:0:0::/64", ":: expanded");
  assert.equal(rateLimitKey("2001:db8:1::"), "2001:db8:1:0::/64");
  assert.equal(rateLimitKey("::1"), "0:0:0:0::/64");
  assert.equal(rateLimitKey("fe80::1%eth0"), "fe80:0:0:0::/64", "zone dropped");
  assert.equal(rateLimitKey("::ffff:198.51.100.7"), "198.51.100.7");
  assert.equal(rateLimitKey("2001:db8:1:2::1.2.3.4"), "2001:db8:1:2::/64");
  assert.equal(rateLimitKey("unknown"), "unknown");
  // Two addresses in one /64 share a bucket; the next /64 does not.
  assert.equal(rateLimitKey("2001:db8:1:2::1"), rateLimitKey("2001:db8:1:2:ffff::9"));
  assert.notEqual(rateLimitKey("2001:db8:1:2::1"), rateLimitKey("2001:db8:1:3::1"));
});

type FakeRes = { statusCode: number; headers: Record<string, string>; setHeader(k: string, v: string): void; status(c: number): FakeRes; json(b: unknown): FakeRes };
function hit(ip: string): number {
  const res: FakeRes = { statusCode: 200, headers: {}, setHeader(k, v) { this.headers[k] = v; }, status(c) { this.statusCode = c; return this; }, json() { return this; } };
  let passed = false;
  apiRateLimit({ headers: {}, ip } as never, res as never, () => { passed = true; });
  return passed ? 200 : res.statusCode;
}

test("apiRateLimit: rotating IPv6 addresses inside one /64 share the 120-a-minute limit", () => {
  resetApiRateLimit();
  try {
    let status = 200;
    for (let i = 1; i <= 121; i++) status = hit(`2001:db8:aa:bb::${i.toString(16)}`);
    assert.equal(status, 429, "the 121st request from the /64 is refused");
    assert.equal(hit("2001:db8:aa:bc::1"), 200, "a different /64 is its own client");
    assert.equal(hit("203.0.113.1"), 200, "IPv4 unaffected");
  } finally {
    resetApiRateLimit();
  }
});

test("apiRateLimit: the client map is LRU-bounded and swept by time, not per request", () => {
  resetApiRateLimit();
  try {
    for (let i = 0; i < API_RATE_MAX_CLIENTS + 50; i++) hit(`10.${(i >> 16) & 255}.${(i >> 8) & 255}.${i & 255}`);
    assert.equal(apiRateLimitSize(), API_RATE_MAX_CLIENTS, "never more than the cap");
    // The first clients were evicted, so they start a fresh window.
    for (let i = 0; i < 120; i++) hit("10.0.0.0");
    assert.equal(hit("10.0.0.0"), 429, "a recently seen client keeps its count");
    sweepApiRateLimits(Date.now() + 61_000);
    assert.equal(apiRateLimitSize(), 0, "the sweep drops every expired window");
    const src = readFileSync(join(__dirname, "..", "src", "web", "serverMiddleware.ts"), "utf8");
    const handler = src.slice(src.indexOf("export function apiRateLimit("), src.indexOf("export function sharedApiRateLimit"));
    assert.doesNotMatch(handler, /for \(const \[/, "no full-map loop on the request path");
  } finally {
    resetApiRateLimit();
  }
});

test("server.ts registers the top.gg webhook next to the Stripe webhook, before the /api rate limiter", () => {
  const src = readFileSync(join(__dirname, "..", "src", "web", "server.ts"), "utf8");
  const stripe = src.indexOf("registerStripeWebhook(app)");
  const topgg = src.indexOf("registerTopggWebhook(app");
  const limiter = src.indexOf('app.use("/api"');
  assert.ok(stripe > 0 && topgg > 0 && limiter > 0, "all three are registered");
  assert.ok(stripe < topgg && topgg < limiter, "the top.gg webhook is matched before the limiter runs");
  assert.equal(src.split("registerTopggWebhook(app").length, 2, "registered once");
});

test("the top.gg webhook (both paths): 503 without TOPGG_WEBHOOK_AUTH, 401 on bad auth, never rate limited", async () => {
  resetApiRateLimit();
  const before = process.env.TOPGG_WEBHOOK_AUTH;
  try {
    let secret: string | undefined;
    const app = express();
    app.set("trust proxy", false);
    // Same order as server.ts: the webhooks first, then the /api limiter.
    registerTopggWebhook(app, { secret: () => secret, warn: () => {} });
    app.use("/api", apiRateLimit);
    app.get("/api/ping", (_req, res) => { res.json({ ok: true }); });
    const vote = JSON.stringify({ user: "123456789012345678", type: "upvote" });
    const post = (url: string, auth?: string) =>
      fetch(url, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}) }, body: vote });
    await withApp(app, async url => {
      // Unset (the default handler reads process.env.TOPGG_WEBHOOK_AUTH): 503 on both paths.
      delete process.env.TOPGG_WEBHOOK_AUTH;
      const defaults = express();
      registerTopggWebhook(defaults, { warn: () => {} });
      await withApp(defaults, async plain => {
        for (const path of [TOPGG_WEBHOOK_PATH, TOPGG_LEGACY_WEBHOOK_PATH]) {
          const res = await post(plain + path, "anything");
          assert.equal(res.status, 503, path);
          assert.deepEqual(await res.json(), { error: "webhook_not_configured" });
        }
      });
      secret = "a-long-enough-webhook-secret";
      for (const path of [TOPGG_WEBHOOK_PATH, TOPGG_LEGACY_WEBHOOK_PATH]) {
        assert.equal((await post(url + path)).status, 401, `${path} without a header`);
        assert.equal((await post(url + path, "wrong-secret")).status, 401, `${path} with a wrong header`);
      }
      // 130 deliveries from one address, more than the /api limit of 120 a minute: none is throttled.
      for (let i = 0; i < 130; i++) {
        const path = i % 2 ? TOPGG_LEGACY_WEBHOOK_PATH : TOPGG_WEBHOOK_PATH;
        const res = await post(url + path, "wrong-secret");
        assert.equal(res.status, 401, `webhook request ${i + 1} (${path}) is answered by the webhook, not the limiter`);
        await res.arrayBuffer();
      }
      let limited = false;
      for (let i = 0; i < 130 && !limited; i++) {
        const res = await fetch(url + "/api/ping");
        limited = res.status === 429;
        await res.arrayBuffer();
      }
      assert.ok(limited, "the rest of /api keeps its limit");
    });
  } finally {
    if (before === undefined) delete process.env.TOPGG_WEBHOOK_AUTH;
    else process.env.TOPGG_WEBHOOK_AUTH = before;
    resetApiRateLimit();
  }
});
