/** Framework integration: djs-plugin 0.9.x from npm, plugin health & metrics on /health and /developer stats, and the user cache sweeper. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import express from "express";
import { MemoryConfigStore, createFramework, definePlugin, formatHealth, formatMetrics } from "djs-plugin";
import { aegisFramework, publicPluginHealth } from "../src/framework/aegis";
import { infoPlugin } from "../src/plugins/info";
import { registerApiRoutes } from "../src/web/apiRoutes";
import { BOT_SWEEPERS, USER_SWEEP_INTERVAL_SECONDS, sweepableUser } from "../src/bot/cacheOptions";

test("the framework is djs-plugin 0.9.x from npm, locked in package-lock.json", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as {
    dependencies: Record<string, string>;
  };
  assert.equal(pkg.dependencies["djs-plugin"], "^0.9.0");
  assert.equal(pkg.dependencies.mythicalpluginmk3, undefined, "legacy mythicalpluginmk3 dependency removed");
  const installed = JSON.parse(
    fs.readFileSync("node_modules/djs-plugin/package.json", "utf8"),
  ) as { version: string; dependencies?: Record<string, string> };
  assert.match(installed.version, /^0\.9\.\d+$/);
  assert.equal(
    Object.keys(installed.dependencies ?? {}).length,
    0,
    "the framework brings no dependencies of its own",
  );
  const lock = JSON.parse(fs.readFileSync("package-lock.json", "utf8")) as {
    packages: Record<string, { version?: string; resolved?: string; integrity?: string }>;
  };
  const entry = lock.packages["node_modules/djs-plugin"];
  assert.match(entry.version ?? "", /^0\.9\.\d+$/);
  assert.match(entry.resolved ?? "", /^https:\/\/registry\.npmjs\.org\/djs-plugin\//);
  assert.ok(entry.integrity, "an integrity hash, so installs are repeatable");
});

test("no hot reload in Thalor's code paths", () => {
  for (const f of ["src/framework/aegis.ts", "src/framework/bridge.ts", "src/main.ts"]) {
    assert.doesNotMatch(fs.readFileSync(f, "utf8"), /reloadPlugin|loadPlugin\(|unloadPlugin\(/, f);
  }
});

test("plugin health and metrics: counts only, ok before and after load", async () => {
  const fw = createFramework({
    branding: { name: "Thalor" },
    customIdPrefix: "aegis",
    store: new MemoryConfigStore(),
    plugins: [infoPlugin],
  });
  await fw.load();
  const h = publicPluginHealth(fw.health());
  assert.deepEqual(h, { ok: true, total: 1, loaded: 1, failed: 0, errors: 0 });
  assert.match(formatHealth(fw.health()), /info/);
  assert.equal(typeof formatMetrics(fw.metrics()), "string");
  await fw.unload();
  // Thalor's own instance before startFramework: registered, nothing failed.
  const own = publicPluginHealth(aegisFramework.health());
  assert.equal(own.total, 1);
  assert.equal(own.failed, 0);
});

test("plugin health: a plugin whose onLoad throws shows as failed, with no error text", async () => {
  const broken = definePlugin({
    name: "broken",
    onLoad: () => {
      throw new Error("secret detail");
    },
  });
  const fw = createFramework({
    branding: { name: "Thalor" },
    customIdPrefix: "aegis",
    store: new MemoryConfigStore(),
    plugins: [broken],
    logger: { info() {}, warn() {}, error() {}, debug() {} },
  });
  await fw.load().catch(() => null);
  const h = publicPluginHealth(fw.health());
  assert.equal(h.ok, false);
  assert.equal(h.failed, 1);
  assert.doesNotMatch(JSON.stringify(h), /secret detail|broken/);
});

test("GET /health includes the plugins reading when given one", async () => {
  const app = express();
  registerApiRoutes(app, {
    online: () => true,
    databaseReady: () => true,
    stats: () => ({ guilds: 1, users: 2, commands: 3, ping: 4, uptime: 5_000 }),
    version: "4.8.0",
    startedAt: Date.now() - 5_000,
    plugins: () => ({ ok: true, total: 1, loaded: 1, failed: 0, errors: 0 }),
  });
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const health = (await (await fetch(`http://127.0.0.1:${port}/health`)).json()) as Record<
      string,
      unknown
    >;
    assert.deepEqual(health.plugins, { ok: true, total: 1, loaded: 1, failed: 0, errors: 0 });
  } finally {
    await new Promise((r) => server.close(r));
  }
  assert.match(
    fs.readFileSync("src/web/server.ts", "utf8"),
    /plugins: \(\) => publicPluginHealth\(\)/,
  );
  const devSrc = fs.readFileSync("src/commands/developer/developer.ts", "utf8");
  assert.match(devSrc, /formatHealth\(aegisFramework\.health\(\)\)/);
  assert.match(devSrc, /formatMetrics\(aegisFramework\.metrics\(\)\)/);
});

test("memory: cached users are swept every 30 minutes, except Thalor's own", () => {
  assert.equal(USER_SWEEP_INTERVAL_SECONDS, 1800);
  const users = BOT_SWEEPERS.users as { interval: number; filter: () => (u: unknown) => boolean };
  assert.equal(users.interval, USER_SWEEP_INTERVAL_SECONDS);
  const client = { user: { id: "bot" } };
  const filter = users.filter();
  assert.equal(filter({ id: "bot", client }), false);
  assert.equal(filter({ id: "someone", client }), true);
  assert.equal(sweepableUser({ id: "someone", client: { user: null } } as never), true);
  assert.match(
    fs.readFileSync("src/main.ts", "utf8"),
    /name: "cached users"/,
    "the memory guard clears them too",
  );
});
