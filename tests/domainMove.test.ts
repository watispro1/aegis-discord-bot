import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import express from "express";
import { legacyHostRedirect, legacyHosts } from "../src/web/legacyHost";
import { readDashboardConfig } from "../src/web/dashboard/config";

const SECRET = "x".repeat(40);

function listen(handler: http.RequestListener): Promise<{ port: number; close: () => void }> {
  return new Promise(resolve => {
    const server = http.createServer(handler);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address();
      resolve({ port: typeof addr === "object" && addr ? addr.port : 0, close: () => server.close() });
    });
  });
}

function get(port: number, urlPath: string, host: string): Promise<{ status: number; location?: string }> {
  return new Promise((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: urlPath, headers: { host } }, res => {
      res.resume();
      resolve({ status: res.statusCode ?? 0, location: res.headers.location });
    }).on("error", reject);
  });
}

test("legacy hosts: default list, custom list and an empty value", () => {
  assert.deepEqual(legacyHosts(undefined), ["aegisdeno.fly.dev"]);
  assert.deepEqual(legacyHosts(" Old.Example:443 , aegisdeno.fly.dev "), ["old.example", "aegisdeno.fly.dev"]);
  assert.deepEqual(legacyHosts(""), []);
});

test("legacy host middleware sends old hosts to SITE_URL and leaves the current host alone", async () => {
  const app = express();
  app.use(legacyHostRedirect(["aegisdeno.fly.dev"], () => "https://aegis-bot-live.fly.dev"));
  app.get(/.*/, (_req, res) => { res.send("ok"); });
  const srv = await listen(app);
  try {
    const moved = await get(srv.port, "/changelog?x=1", "aegisdeno.fly.dev");
    assert.equal(moved.status, 301);
    assert.equal(moved.location, "https://aegis-bot-live.fly.dev/changelog?x=1");
    const tricky = await get(srv.port, "//evil.example/", "aegisdeno.fly.dev");
    assert.equal(tricky.location, "https://aegis-bot-live.fly.dev/evil.example/");
    assert.equal((await get(srv.port, "/health", "aegisdeno.fly.dev")).status, 200, "health checks are not redirected");
    assert.equal((await get(srv.port, "/changelog", "aegis-bot-live.fly.dev")).status, 200);
  } finally {
    srv.close();
  }
});

test("standalone redirect app: every path 301s with query kept, /healthz is 200", async () => {
  const require = createRequire(__filename);
  const { createHandler, targetOrigin } = require(path.join(__dirname, "..", "deploy", "redirect-aegisdeno", "server.js")) as {
    createHandler: (target?: string) => http.RequestListener;
    targetOrigin: (raw?: string) => string;
  };
  assert.equal(targetOrigin("javascript:alert(1)"), "https://aegis-bot-live.fly.dev");
  const srv = await listen(createHandler("https://aegis-bot-live.fly.dev"));
  try {
    const r = await get(srv.port, "/dashboard/callback?code=a&state=b", "aegisdeno.fly.dev");
    assert.equal(r.status, 301);
    assert.equal(r.location, "https://aegis-bot-live.fly.dev/dashboard/callback?code=a&state=b");
    assert.equal((await get(srv.port, "/", "aegisdeno.fly.dev")).location, "https://aegis-bot-live.fly.dev/");
    assert.equal((await get(srv.port, "/healthz", "aegisdeno.fly.dev")).status, 200);
  } finally {
    srv.close();
  }
});

test("dashboard redirect URI follows SITE_URL when DASHBOARD_REDIRECT_URI is unset", () => {
  const base = { DISCORD_APPLICATION_ID: "1", DISCORD_CLIENT_SECRET: "s", DASHBOARD_SESSION_SECRET: SECRET } as NodeJS.ProcessEnv;
  assert.equal(readDashboardConfig(base)?.redirectUri, "https://aegis-bot-live.fly.dev/dashboard/callback");
  assert.equal(readDashboardConfig({ ...base, SITE_URL: "https://staging.example/" })?.redirectUri, "https://staging.example/dashboard/callback");
  assert.equal(readDashboardConfig({ ...base, SITE_URL: "https://staging.example", DASHBOARD_REDIRECT_URI: "http://localhost:3000/dashboard/callback" })?.redirectUri, "http://localhost:3000/dashboard/callback");
});
