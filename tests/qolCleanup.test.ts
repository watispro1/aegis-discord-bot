/**
 * 4.2.0 cleanup and reliability QoL: the AegisDB client rename, the package
 * name, todo.md, startup hints, env warnings, graceful web shutdown, shutdown
 * timing, retention sweep logging and /health fields.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { EventEmitter } from "node:events";
import express from "express";
import { envProblems, envWarnings, EnvValidationError, validateEnv } from "../src/config/env";
import {
  commandRegistrationHint, discordLoginHint, formatStartupSummary, listenErrorHint, mongoConnectHint,
} from "../src/utils/startupHints";
import { describeSweep, nextIntervalTick, retentionSweepStatus, RETENTION_SWEEP_INTERVAL_MS } from "../src/services/guildData/retention";
import { createShutdown, SLOW_STEP_MS } from "../src/utils/shutdown";
import { closeServer } from "../src/web/closeServer";
import { markStopping, registerApiRoutes } from "../src/web/apiRoutes";
import { watchConnection } from "../src/database/mongo";
import { redactSecrets, SECRET_ENV_KEYS } from "../src/utils/logger";

const root = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

const BASE = {
  DISCORD_TOKEN: "t",
  DISCORD_APPLICATION_ID: "123456789012345678",
  MONGO_URI: "mongodb+srv://u:p@cluster/db",
  BOT_ENV: "production",
  // An owner is set, so the 4.8.0 "default owner in production" warning stays out of these tests.
  BOT_OWNER_IDS: "123456789012345678",
};

function walk(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

// ── Renames ─────────────────────────────────────────────────────────────────

test("rename: the AegisDB client no longer says Rust anywhere in src", () => {
  assert.ok(fs.existsSync(path.join(root, "src/database/aegisDbClient.ts")));
  assert.ok(!fs.existsSync(path.join(root, "src/database/rustClient.ts")));
  for (const f of walk(path.join(root, "src")).filter(f => f.endsWith(".ts"))) {
    const text = fs.readFileSync(f, "utf8");
    assert.doesNotMatch(text, /rustClient|RustClient|getRustClient|Rust(Health|Case|Economy)/, f);
  }
});

test("rename: package name is thalor-discord-bot in package.json and package-lock.json", () => {
  const pkg = JSON.parse(read("package.json")) as { name: string };
  const lock = JSON.parse(read("package-lock.json")) as { name: string; packages: Record<string, { name?: string }> };
  assert.equal(pkg.name, "thalor-discord-bot");
  assert.equal(lock.name, "thalor-discord-bot");
  assert.equal(lock.packages[""].name, "thalor-discord-bot");
  assert.doesNotMatch(read("README.md"), /still the package name/);
});

test("internal notes are gone (4.5.0); CONTRIBUTING.md has proprietary contributor terms instead of a DCO sign-off (#106, 4.8.0)", () => {
  for (const f of ["todo.md", "QOL_NOTES_SITE.md", "QOL_NOTES_DASHBOARD.md", "fly.toml"]) {
    assert.equal(fs.existsSync(path.join(root, f)), false, `${f} removed`);
  }
  const contributing = read("CONTRIBUTING.md");
  assert.match(contributing, /github\.com\/watispro1\/aegis-discord-bot\/issues\/106/);
  assert.match(contributing, /## Contributor terms/);
  assert.match(contributing, /You have the right to submit it/);
  assert.match(contributing, /You license it to the owner/);
  assert.match(contributing, /There is no open-source grant/);
  assert.doesNotMatch(contributing, /## Sign-off \(DCO\)|Every commit needs a `Signed-off-by:`|git commit -s/);
  assert.doesNotMatch(read(".github/pull_request_template.md"), /Signed-off-by/);
});

test("Paddle is gone from code, env checks and the env example", () => {
  for (const f of walk(path.join(root, "src"))) assert.doesNotMatch(fs.readFileSync(f, "utf8"), /paddle/i, f);
  assert.doesNotMatch(read(".env.example"), /paddle/i);
});

// ── Env checks ──────────────────────────────────────────────────────────────

test("env: the startup error lists one problem per line and says where the variables are documented", () => {
  let err: unknown;
  try { validateEnv({ DISCORD_APPLICATION_ID: "nope", MONGO_URI: "x" }); } catch (e) { err = e; }
  assert.ok(err instanceof EnvValidationError);
  const lines = (err as Error).message.split("\n");
  assert.match(lines[0], /^Invalid environment \(3 problems\); fix all of them before restarting:$/);
  assert.ok(lines.includes("  - DISCORD_TOKEN (missing: bot token)"));
  assert.match(lines[lines.length - 1], /DEPLOYMENT\.md/);
});

test("env: AEGIS_BACKEND_URL and AEGIS_DB_PORT are checked only while AegisDB is on", () => {
  const on = { ...BASE, AEGIS_DB_ENABLED: "true", AEGIS_BACKEND_SECRET: "s".repeat(32) };
  const bad = { AEGIS_BACKEND_URL: "other-host:4000", AEGIS_DB_PORT: "abc" };
  const problems = envProblems({ ...on, ...bad }).join("\n");
  assert.match(problems, /AEGIS_BACKEND_URL \(must be an http\(s\) URL/);
  assert.match(problems, /AEGIS_DB_PORT \(must be a port number/);
  assert.deepEqual(envProblems({ ...on, AEGIS_BACKEND_URL: "http://other-host:4000", AEGIS_DB_PORT: "4001" }), []);
  assert.deepEqual(envProblems({ ...BASE, ...bad }), [], "off: ignored, so not fatal");
});

test("env warnings: fallbacks and ignored settings are named, without secrets", () => {
  assert.deepEqual(envWarnings(BASE), []);
  const w = envWarnings({
    ...BASE, BOT_ENV: "staging", RATE_LIMIT_STORE: "redis", SUPPORT_SERVER_URL: "discord.gg/x",
    BOT_INVITE_URL: "http://example.com/invite", LEGACY_HOSTS: "aegisdeno.fly.dev, https://old.example/x",
    AEGIS_BACKEND_URL: "http://x:4000", AEGIS_DB_PATH: "/data/aegis-db",
  }).join("\n");
  assert.match(w, /BOT_ENV is "staging"/);
  assert.match(w, /RATE_LIMIT_STORE is "redis".*using memory/);
  assert.match(w, /SUPPORT_SERVER_URL is not an http\(s\) URL/);
  assert.match(w, /BOT_INVITE_URL must be https/);
  assert.match(w, /LEGACY_HOSTS: ignoring 1 entry/);
  assert.match(w, /AEGIS_BACKEND_URL, AEGIS_DB_PATH set but AegisDB is off/);
  assert.match(envWarnings({ ...BASE, NODE_ENV: "production", BOT_ENV: "development" }).join(), /development rules apply/);
  assert.deepEqual(envWarnings({ ...BASE, AEGIS_DB_ENABLED: "true", AEGIS_DB_PATH: "/data/aegis-db" }), [], "on: AegisDB settings are used");
});

// ── Startup hints ───────────────────────────────────────────────────────────

test("startup hints: Discord login, command registration, MongoDB and the web port", () => {
  const tokenErr = Object.assign(new Error("An invalid token was provided."), { code: "TokenInvalid" });
  assert.match(discordLoginHint(tokenErr) ?? "", /Reset Token/);
  assert.match(discordLoginHint(new Error("Used disallowed intents")) ?? "", /Privileged Gateway Intents/);
  assert.equal(discordLoginHint(new Error("socket hang up")), null);

  assert.match(commandRegistrationHint({ status: 401 }) ?? "", /DISCORD_TOKEN/);
  assert.match(commandRegistrationHint({ status: 404 }) ?? "", /DISCORD_APPLICATION_ID/);
  assert.equal(commandRegistrationHint(new Error("x")), null);

  assert.match(mongoConnectHint(new Error("bad auth : authentication failed")) ?? "", /username or password/);
  assert.match(mongoConnectHint(new Error("querySrv ENOTFOUND _mongodb._tcp.x")) ?? "", /could not be resolved/);
  assert.match(mongoConnectHint(Object.assign(new Error("Server selection timed out after 30000 ms"), { name: "MongoServerSelectionError" })) ?? "", /Network Access/);
  assert.equal(mongoConnectHint(new Error("something else")), null);

  assert.match(listenErrorHint(Object.assign(new Error("in use"), { code: "EADDRINUSE" }), 8080) ?? "", /Port 8080 is already in use/);
  assert.equal(listenErrorHint(new Error("x"), 80), null);
});

test("startup summary names the version, Node and every optional feature", () => {
  const line = formatStartupSummary({ version: "4.2.0", node: "v22.1.0", mode: "production", dashboard: true, aegisDb: false, webCheckout: false, discordPremium: true });
  assert.equal(line, "starting aegis 4.2.0 (Node 22.1.0, production): dashboard on, AegisDB mirror off, Stripe checkout off, Discord Premium on");
  assert.match(read("src/main.ts"), /formatStartupSummary\(/);
  assert.match(read("src/main.ts"), /for \(const warning of envWarnings\(\)\)/);
});

test("AEGIS_BACKEND_SECRET is redacted from log lines", () => {
  assert.ok((SECRET_ENV_KEYS as readonly string[]).includes("AEGIS_BACKEND_SECRET"));
  const secret = "a".repeat(40);
  assert.equal(redactSecrets(`header ${secret}`, { AEGIS_BACKEND_SECRET: secret }), "header [redacted:AEGIS_BACKEND_SECRET]");
});

// ── Shutdown ────────────────────────────────────────────────────────────────

function captureLog() {
  const lines: string[] = [];
  const add = (m: string) => { lines.push(m); };
  return { lines, info: add, warn: add, error: add };
}

test("shutdown: logs the total time, names failed steps, and on timeout names the stuck step", async () => {
  const ok = captureLog();
  await createShutdown({ log: ok, exit: () => {}, steps: [{ name: "a", run: () => {} }] })("SIGTERM");
  assert.match(ok.lines[0], /received SIGTERM, shutting down \(1 steps, 10000ms deadline\)/);
  assert.match(ok.lines.at(-1) ?? "", /^shutdown finished cleanly in \d+ms$/);

  const bad = captureLog();
  await createShutdown({ log: bad, exit: () => {}, steps: [{ name: "db", run: () => { throw new Error("x"); } }] })("SIGINT");
  assert.match(bad.lines.at(-1) ?? "", /1 failed step\(s\): db/);

  const stuck = captureLog();
  const exits: number[] = [];
  const result = await createShutdown({ log: stuck, exit: c => exits.push(c), timeoutMs: 30, steps: [{ name: "hang", run: () => new Promise(() => {}) }] })("SIGTERM");
  assert.equal(result, "timeout");
  assert.deepEqual(exits, [1]);
  assert.match(stuck.lines.at(-1) ?? "", /stuck at "hang"/);
  assert.ok(SLOW_STEP_MS >= 1000);
});

test("main: the web server is the first shutdown step", () => {
  const main = read("src/main.ts");
  const steps = main.slice(main.indexOf("steps: ["));
  assert.ok(steps.indexOf('name: "web server"') < steps.indexOf('name: "scheduler"'));
});

test("closeServer: waits for an in-flight request, then cuts what is still open after the drain time", async () => {
  // A request that finishes inside the drain window completes normally.
  let enteredQuick!: () => void;
  const quickEntered = new Promise<void>(r => { enteredQuick = r; });
  const quick = http.createServer((_req, res) => { enteredQuick(); setTimeout(() => res.end("done"), 30); });
  await new Promise<void>(r => quick.listen(0, "127.0.0.1", () => r()));
  const port = (quick.address() as { port: number }).port;
  const body = fetch(`http://127.0.0.1:${port}/`).then(r => r.text());
  await quickEntered;
  await closeServer(quick, 1_000);
  assert.equal(await body, "done");
  assert.equal(quick.listening, false);

  // A request that never ends is cut after the drain window.
  let enteredSlow!: () => void;
  const slowEntered = new Promise<void>(r => { enteredSlow = r; });
  const slow = http.createServer(() => { enteredSlow(); /* never answers */ });
  await new Promise<void>(r => slow.listen(0, "127.0.0.1", () => r()));
  const slowPort = (slow.address() as { port: number }).port;
  const hung = fetch(`http://127.0.0.1:${slowPort}/`).catch(() => "cut");
  await slowEntered;
  const started = Date.now();
  await closeServer(slow, 50);
  assert.ok(Date.now() - started < 2_000);
  assert.equal(await hung, "cut");
  await closeServer(slow, 50); // already closed: no-op
});

// ── /health ─────────────────────────────────────────────────────────────────

test("/health: startedAt, memoryMb and retention fields; 503 \"stopping\" once shutdown begins", async () => {
  const app = express();
  const startedAt = Date.now() - 5_000;
  registerApiRoutes(app, {
    online: () => true,
    databaseReady: () => true,
    stats: () => ({ guilds: 1, users: 2, commands: 3, ping: 4, uptime: 5_000 }),
    version: "4.2.0",
    startedAt,
  });
  const server = app.listen(0);
  const port = (server.address() as { port: number }).port;
  try {
    const res = await fetch(`http://127.0.0.1:${port}/health`);
    const body = await res.json() as Record<string, unknown>;
    assert.equal(res.status, 200);
    assert.equal(body.startedAt, new Date(startedAt).toISOString());
    assert.equal(typeof body.memoryMb, "number");
    assert.deepEqual(Object.keys(body.retention as object).sort(), ["deleted", "durationMs", "failedStores", "lastRunAt", "nextRunAt"]);

    markStopping();
    const stopping = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(stopping.status, 503);
    assert.equal((await stopping.json() as { status: string }).status, "stopping");
  } finally {
    markStopping(false);
    server.close();
  }
});

// ── Retention sweep ─────────────────────────────────────────────────────────

test("retention sweep log: totals and time in one info line, failures in a separate warning", () => {
  const quiet = describeSweep([{ store: "Warning", deleted: 0 }, { store: "Case", deleted: 0 }], 12);
  assert.equal(quiet.info, "Retention sweep: nothing past its retention window across 2 stores in 12ms");
  assert.equal(quiet.warn, null);

  const mixed = describeSweep([{ store: "Warning", deleted: 3 }, { store: "Case", deleted: 1 }, { store: "Note", deleted: 0, error: "timeout" }], 40);
  assert.equal(mixed.info, "Retention sweep: deleted 4 rows (Warning 3, Case 1) across 3 stores in 40ms; 1 failed");
  assert.equal(mixed.warn, "Retention sweep: Note failed (timeout); retrying on the next sweep");
});

test("retention sweep: next run follows the six-hour interval; status starts empty", () => {
  const anchor = 1_000_000;
  assert.equal(nextIntervalTick(anchor, anchor + 120_000), anchor + RETENTION_SWEEP_INTERVAL_MS);
  assert.equal(nextIntervalTick(anchor, anchor + RETENTION_SWEEP_INTERVAL_MS), anchor + 2 * RETENTION_SWEEP_INTERVAL_MS);
  assert.deepEqual(retentionSweepStatus(), { lastRunAt: null, durationMs: null, deleted: 0, failedStores: 0, nextRunAt: null });
});

// ── MongoDB connection events ───────────────────────────────────────────────

test("MongoDB: a lost connection is logged once, its return with the outage length, and unwatch stops both", () => {
  const conn = new EventEmitter();
  const log = captureLog();
  const unwatch = watchConnection(conn as never, log);
  conn.emit("disconnected");
  conn.emit("disconnected");
  conn.emit("reconnected");
  assert.equal(log.lines.length, 2);
  assert.match(log.lines[0], /MongoDB connection lost/);
  assert.match(log.lines[1], /MongoDB connection restored after \d+s\./);
  unwatch();
  conn.emit("disconnected");
  assert.equal(log.lines.length, 2);
});
