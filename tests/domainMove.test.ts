import { test } from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import { FLY_LEGACY_HOST, legacyHostRedirect, legacyHosts } from "../src/web/legacyHost";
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

test("legacy hosts: off by default, custom list and an empty value", () => {
  assert.deepEqual(legacyHosts(undefined), []);
  assert.deepEqual(legacyHosts(" Old.Example:443 , aegis-bot-live.fly.dev "), ["old.example", "aegis-bot-live.fly.dev"]);
  assert.deepEqual(legacyHosts(""), []);
});

const NEW = "https://aegis-d7af.fadehost.app";

test("the old Fly address redirects to the FadeHost URL once LEGACY_HOSTS names it", async () => {
  assert.deepEqual(legacyHosts(FLY_LEGACY_HOST), ["aegisdeno.fly.dev"]);
  const app = express();
  app.use(legacyHostRedirect(legacyHosts("aegisdeno.fly.dev"), () => NEW));
  app.get(/.*/, (_req, res) => { res.send("ok"); });
  const srv = await listen(app);
  try {
    const moved = await get(srv.port, "/dashboard?tab=1", "aegisdeno.fly.dev");
    assert.equal(moved.status, 301);
    assert.equal(moved.location, `${NEW}/dashboard?tab=1`);
    assert.equal((await get(srv.port, "/", "aegis-d7af.fadehost.app")).status, 200);
  } finally {
    srv.close();
  }
});

test("legacy host middleware sends old hosts to SITE_URL and leaves the current host alone", async () => {
  const app = express();
  app.use(legacyHostRedirect(["old.example"], () => NEW));
  app.get(/.*/, (_req, res) => { res.send("ok"); });
  const srv = await listen(app);
  try {
    const moved = await get(srv.port, "/changelog?x=1", "old.example");
    assert.equal(moved.status, 301);
    assert.equal(moved.location, `${NEW}/changelog?x=1`);
    const tricky = await get(srv.port, "//evil.example/", "old.example");
    assert.equal(tricky.location, `${NEW}/evil.example/`);
    assert.equal((await get(srv.port, "/health", "old.example")).status, 200, "health checks are not redirected");
    assert.equal((await get(srv.port, "/changelog", "aegis-d7af.fadehost.app")).status, 200);
  } finally {
    srv.close();
  }
});

test("legacy host middleware never redirects a host to itself", async () => {
  const app = express();
  app.use(legacyHostRedirect(["aegis-d7af.fadehost.app"], () => NEW));
  app.get(/.*/, (_req, res) => { res.send("ok"); });
  const srv = await listen(app);
  try {
    assert.equal((await get(srv.port, "/", "aegis-d7af.fadehost.app")).status, 200);
    assert.equal((await get(srv.port, "/changelog", "Thalor-D7AF.fadehost.app:443")).status, 200);
  } finally {
    srv.close();
  }
});

test("legacy host middleware is a no-op with the default list", async () => {
  const app = express();
  app.use(legacyHostRedirect(legacyHosts(undefined), () => NEW));
  app.get(/.*/, (_req, res) => { res.send("ok"); });
  const srv = await listen(app);
  try {
    assert.equal((await get(srv.port, "/", "aegisdeno.fly.dev")).status, 200, "the old Fly address is not redirected unless configured");
    assert.equal((await get(srv.port, "/", "aegis-bot-live.fly.dev")).status, 200);
  } finally {
    srv.close();
  }
});

test("dashboard redirect URI follows SITE_URL when DASHBOARD_REDIRECT_URI is unset", () => {
  const base = { DISCORD_APPLICATION_ID: "1", DISCORD_CLIENT_SECRET: "s", DASHBOARD_SESSION_SECRET: SECRET } as NodeJS.ProcessEnv;
  assert.equal(readDashboardConfig(base)?.redirectUri, "https://aegis-d7af.fadehost.app/dashboard/callback");
  assert.equal(readDashboardConfig({ ...base, SITE_URL: "https://staging.example/" })?.redirectUri, "https://staging.example/dashboard/callback");
  assert.equal(readDashboardConfig({ ...base, SITE_URL: "https://staging.example", DASHBOARD_REDIRECT_URI: "http://localhost:3000/dashboard/callback" })?.redirectUri, "http://localhost:3000/dashboard/callback");
});
