import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { registerStripeWebhook, STRIPE_WEBHOOK_PATH } from "../src/web/stripeWebhook";
import { apiRateLimit } from "../src/web/serverMiddleware";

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
