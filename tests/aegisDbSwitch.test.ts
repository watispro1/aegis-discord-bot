/**
 * AEGIS_DB_ENABLED: added in 4.0.1 (on unless "false"); since 4.2.0 off
 * unless set to true/1/on/yes. When off, the in-process AegisDB mirror is skipped entirely and
 * every caller copes, since MongoDB stays authoritative.
 */
import { afterEach, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import express from "express";
import { aegisDbEnabled, aegisDbEnabledProblem } from "../src/config/aegisDbSwitch";
import { envProblems } from "../src/config/env";
import { externalBackendUrl, getAegisDbEngine, startAegisBackend } from "../src/database/aegisDb";
import { AegisDbClient } from "../src/database/aegisDbClient";
import { describeMirrorHealth, mirrorQueueStats, mirrorToAegis, resetMirrorQueue } from "../src/services/aegisMirror";
import { configuredAegisRemote } from "../src/services/guildData/purge";
import { backendHealthy, registerApiRoutes, startBackendProbe, stopBackendProbe } from "../src/web/apiRoutes";
import { buildStatusPayload } from "../src/web/statusData";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const saved = { enabled: process.env.AEGIS_DB_ENABLED, url: process.env.AEGIS_BACKEND_URL };

function restoreEnv(): void {
  if (saved.enabled === undefined) delete process.env.AEGIS_DB_ENABLED;
  else process.env.AEGIS_DB_ENABLED = saved.enabled;
  if (saved.url === undefined) delete process.env.AEGIS_BACKEND_URL;
  else process.env.AEGIS_BACKEND_URL = saved.url;
}

afterEach(() => {
  restoreEnv();
  resetMirrorQueue();
  stopBackendProbe();
});

const BASE_ENV = {
  DISCORD_TOKEN: "t",
  DISCORD_APPLICATION_ID: "100000000000000001",
  MONGO_URI: "mongodb://localhost/aegis",
  NODE_ENV: "production",
};

test("AEGIS_DB_ENABLED: off by default, on only for an explicit on value", () => {
  assert.equal(aegisDbEnabled({}), false, "unset → off");
  assert.equal(aegisDbEnabled({ AEGIS_DB_ENABLED: "" }), false);
  assert.equal(aegisDbEnabled({ AEGIS_DB_ENABLED: "maybe" }), false, "junk is off (and rejected at startup)");
  for (const on of ["true", "TRUE", "1", "yes", "on", " true "]) assert.equal(aegisDbEnabled({ AEGIS_DB_ENABLED: on }), true, on);
  for (const off of ["false", "FALSE", " false ", "0", "off", "no"]) assert.equal(aegisDbEnabled({ AEGIS_DB_ENABLED: off }), false, off);
});

test("AEGIS_DB_ENABLED: validated at startup; with it off the AegisDB secret is no longer required", () => {
  assert.equal(aegisDbEnabledProblem("false"), null);
  assert.equal(aegisDbEnabledProblem("maybe"), "must be true or false (also accepted: 1/0, on/off, yes/no)");
  assert.ok(envProblems({ ...BASE_ENV, AEGIS_DB_ENABLED: "maybe", AEGIS_BACKEND_SECRET: "s" }).some(p => p.startsWith("AEGIS_DB_ENABLED (")));
  // On: production still needs the secret.
  assert.ok(envProblems({ ...BASE_ENV, AEGIS_DB_ENABLED: "true" }).some(p => p.startsWith("AEGIS_BACKEND_SECRET (missing")));
  // Off (explicitly or by default): no secret needed.
  assert.ok(!envProblems({ ...BASE_ENV, AEGIS_DB_ENABLED: "false" }).some(p => p.startsWith("AEGIS_BACKEND_SECRET")));
  assert.ok(!envProblems({ ...BASE_ENV }).some(p => p.startsWith("AEGIS_BACKEND_SECRET")));
});

test("AEGIS_DB_ENABLED: documented in env.ts, README, DEPLOYMENT.md and .env.example", () => {
  assert.match(read("src/config/env.ts"), /name: "AEGIS_DB_ENABLED"/);
  assert.match(read("README.md"), /AEGIS_DB_ENABLED=true/);
  assert.match(read("DEPLOYMENT.md"), /`AEGIS_DB_ENABLED`/);
  assert.match(read(".env.example"), /^AEGIS_DB_ENABLED=$/m);
});

test("off: the in-process engine is not started and an external URL is ignored", async () => {
  process.env.AEGIS_DB_ENABLED = "false";
  process.env.AEGIS_BACKEND_URL = "http://127.0.0.1:1";
  assert.equal(await startAegisBackend(), null);
  assert.equal(getAegisDbEngine(), null);
  assert.equal(externalBackendUrl(), "");
  assert.equal(configuredAegisRemote(), null, "server deletion and retention skip AegisDB");
  assert.match(read("src/main.ts"), /if \(aegisDbEnabled\(\)\)[\s\S]*await startAegisBackend\(\)/);
});

test("off: mirror writes are skipped (not run, not queued) and the health line says so", async () => {
  process.env.AEGIS_DB_ENABLED = "false";
  let ran = 0;
  await mirrorToAegis({ key: "case:g", label: "createCase", run: () => { ran++; return Promise.resolve(); } });
  await mirrorToAegis({ key: "cfg:g", label: "saveGuildConfig", run: () => { ran++; return Promise.reject(new Error("would retry")); }, supersedes: true });
  const stats = mirrorQueueStats();
  assert.equal(ran, 0);
  assert.equal(stats.pending, 0);
  assert.equal(stats.failedAttempts, 0);
  assert.equal(stats.skipped, 2);
  assert.equal(stats.enabled, false);
  assert.match(describeMirrorHealth(stats), /^off \(AEGIS_DB_ENABLED is not true\)/);
});

test("unset (default): mirror writes are skipped", async () => {
  delete process.env.AEGIS_DB_ENABLED;
  let ran = 0;
  await mirrorToAegis({ key: "case:g", label: "createCase", run: () => { ran++; return Promise.resolve(); } });
  assert.equal(ran, 0);
  assert.equal(mirrorQueueStats().enabled, false);
});

test("on (AEGIS_DB_ENABLED=true): mirror writes run", async () => {
  process.env.AEGIS_DB_ENABLED = "true";
  let ran = 0;
  await mirrorToAegis({ key: "case:g", label: "createCase", run: () => { ran++; return Promise.resolve(); } });
  assert.equal(ran, 1);
  assert.equal(mirrorQueueStats().enabled, true);
  assert.equal(mirrorQueueStats().skipped, 0);
});

test("off: a direct client call explains that AegisDB is turned off", async () => {
  process.env.AEGIS_DB_ENABLED = "false";
  await assert.rejects(new AegisDbClient().health(), /turned off \(set AEGIS_DB_ENABLED=true to use it\)/);
});

test("off: /health, /api/stats and /api/backend/stats report it as off, not as down; status page drops the component", async () => {
  process.env.AEGIS_DB_ENABLED = "false";
  startBackendProbe();
  assert.equal(backendHealthy(), false);
  const app = express();
  registerApiRoutes(app, {
    online: () => true,
    databaseReady: () => true,
    stats: () => ({ guilds: 1, users: 2, commands: 3, ping: 4, uptime: 5_000 }),
    version: "4.0.1",
    startedAt: Date.now() - 5_000,
  });
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json() as Record<string, unknown>;
    assert.equal(health.status, "ok");
    assert.equal(health.aegisDbEnabled, false);
    assert.ok(!("aegisDb" in health), "no aegisDb reading for a store that is off");
    assert.ok(!("rustBackend" in health), "nor its old rustBackend alias");
    const stats = await (await fetch(`http://127.0.0.1:${port}/api/stats`)).json() as { aegisDb: { healthy: boolean; enabled: boolean }; rustBackend: unknown };
    assert.deepEqual(stats.aegisDb, { healthy: false, enabled: false });
    assert.deepEqual(stats.rustBackend, stats.aegisDb, "old key kept as an alias");
    const backend = await (await fetch(`http://127.0.0.1:${port}/api/backend/stats`)).json() as Record<string, unknown>;
    assert.deepEqual(backend, { ok: true, healthy: false, enabled: false });
  } finally {
    server.close();
  }
  assert.match(read("src/web/server.ts"), /aegisDbHealthy: aegisDbEnabled\(\) \? backendHealthy : undefined/);
  const payload = buildStatusPayload({
    online: true, ping: 10, dbConnected: true, dbLatency: 5, registration: { ok: true, count: 1, at: Date.now() },
    notices: [], nowMs: Date.now(), startedAt: Date.now() - 1000, guilds: 1, users: 1, shards: 1,
    memoryRss: 1, version: "4.0.1", commands: 1, samples: [],
  });
  assert.ok(!payload.components.some(c => c.id === "aegisdb"), "no AegisDB component without aegisDbHealthy");
  assert.equal(payload.status, "operational");
});
