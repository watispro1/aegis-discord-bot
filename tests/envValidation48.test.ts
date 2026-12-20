/** 4.8.0: optional env rules (top.gg, metrics, join welcome, contact email, guild lists, AegisDB path) and the new startup warnings. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  DEFAULT_BOT_OWNER_ID,
  ENV_SCHEMA,
  EnvValidationError,
  METRICS_SECRET_MIN_LENGTH,
  envProblems,
  envWarnings,
  hasConfiguredOwner,
  validateEnv,
} from "../src/config/env";
import { METRICS_SECRET_MIN_LENGTH as ROUTE_MIN } from "../src/web/metricsRoute";

const BASE = {
  DISCORD_TOKEN: "t",
  DISCORD_APPLICATION_ID: "123456789012345678",
  MONGO_URI: "mongodb+srv://u:p@cluster/db",
  BOT_ENV: "development",
};
const NEW_RULES = [
  "TOPGG_TOKEN",
  "TOPGG_WEBHOOK_AUTH",
  "METRICS_SECRET",
  "DISCORD_CLEAR_GUILD_IDS",
  "JOIN_WELCOME",
  "CONTACT_EMAIL",
  "AEGIS_DB_PATH",
  "BETA_GUILD_ID",
];

test("the new rules are in ENV_SCHEMA and optional: missing is fine", () => {
  const names = ENV_SCHEMA.map((r) => r.name);
  for (const n of NEW_RULES) {
    assert.ok(names.includes(n), `${n} is validated`);
    assert.equal(ENV_SCHEMA.find((r) => r.name === n)!.required, undefined, `${n} is optional`);
  }
  assert.deepEqual(envProblems(BASE), []);
});

test("well-formed values pass", () => {
  assert.deepEqual(
    envProblems({
      ...BASE,
      TOPGG_TOKEN: "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6IjEifQ.abc-_123",
      TOPGG_WEBHOOK_AUTH: "a long shared secret with spaces",
      METRICS_SECRET: "m".repeat(32),
      DISCORD_CLEAR_GUILD_IDS: "123456789012345678, 223456789012345678",
      JOIN_WELCOME: "OFF",
      CONTACT_EMAIL: "legal@example.com",
      AEGIS_DB_PATH: "/data/aegis-db",
      BETA_GUILD_ID: "1554633956966539385",
    }),
    [],
  );
  for (const v of ["on", "off", "true", "false", "1", "0", "yes", "no", "enabled", "disabled"]) {
    assert.deepEqual(envProblems({ ...BASE, JOIN_WELCOME: v }), [], v);
  }
  assert.deepEqual(envProblems({ ...BASE, AEGIS_DB_PATH: "./data/aegis-db" }), []);
});

test("malformed values are all reported in one EnvValidationError", () => {
  const bad = {
    ...BASE,
    TOPGG_TOKEN: "two words",
    TOPGG_WEBHOOK_AUTH: '"quoted-secret-value"',
    METRICS_SECRET: "line\nbreak-in-the-secret",
    DISCORD_CLEAR_GUILD_IDS: "123456789012345678,abc",
    JOIN_WELCOME: "of",
    CONTACT_EMAIL: "not-an-email",
    AEGIS_DB_PATH: "mongodb://host/db",
    BETA_GUILD_ID: "beta",
  };
  const problems = envProblems(bad);
  for (const n of NEW_RULES)
    assert.ok(
      problems.some((p) => p.startsWith(`${n} (`)),
      `${n} is reported`,
    );
  assert.throws(
    () => validateEnv(bad),
    (err: unknown) => {
      assert.ok(err instanceof EnvValidationError);
      assert.equal(err.problems.length, NEW_RULES.length);
      return true;
    },
  );
  // Values are never echoed back.
  for (const p of problems)
    assert.ok(!p.includes("two words") && !p.includes("quoted-secret-value"), p);
});

test("METRICS_SECRET min length matches the /metrics route, and short secrets warn loudly (not fatal)", () => {
  assert.equal(METRICS_SECRET_MIN_LENGTH, ROUTE_MIN);
  assert.equal(METRICS_SECRET_MIN_LENGTH, 16);
  const env = { ...BASE, METRICS_SECRET: "tiny-val" };
  assert.deepEqual(envProblems(env), [], "not fatal: /metrics just stays off");
  assert.match(
    envWarnings(env).join("\n"),
    /^SECURITY: METRICS_SECRET is shorter than 16 characters, so \/metrics stays OFF/m,
  );
  assert.ok(!envWarnings(env).join().includes("tiny-val"), "the value is not logged");
  assert.ok(
    !envWarnings({ ...BASE, METRICS_SECRET: "x".repeat(16) })
      .join()
      .includes("METRICS_SECRET"),
  );
});

test("a short TOPGG_WEBHOOK_AUTH warns", () => {
  assert.match(
    envWarnings({ ...BASE, TOPGG_WEBHOOK_AUTH: "abc" }).join(),
    /SECURITY: TOPGG_WEBHOOK_AUTH is shorter than 16/,
  );
  assert.ok(
    !envWarnings({ ...BASE, TOPGG_WEBHOOK_AUTH: "y".repeat(24) })
      .join()
      .includes("TOPGG_WEBHOOK_AUTH"),
  );
});

test("production with no owner set warns that the built-in owner is in use (and keeps the fallback)", () => {
  const prod = { ...BASE, BOT_ENV: "production" };
  assert.equal(hasConfiguredOwner(prod), false);
  const w = envWarnings(prod).join("\n");
  assert.match(w, /BOT_OWNER_IDS and DISCORD_OWNER_ID are not set/);
  assert.ok(w.includes(DEFAULT_BOT_OWNER_ID));
  assert.deepEqual(
    validateEnv(prod).BOT_OWNER_IDS,
    new Set([DEFAULT_BOT_OWNER_ID]),
    "the fallback still applies",
  );
  for (const owner of [
    { BOT_OWNER_IDS: "123456789012345678" },
    { DISCORD_OWNER_ID: "123456789012345678" },
  ]) {
    assert.ok(
      !envWarnings({ ...prod, ...owner })
        .join()
        .includes("BOT_OWNER_IDS and DISCORD_OWNER_ID"),
    );
  }
  assert.ok(
    !envWarnings(BASE).join().includes("BOT_OWNER_IDS and DISCORD_OWNER_ID"),
    "development: no warning",
  );
  assert.equal(
    hasConfiguredOwner({ ...prod, BOT_OWNER_IDS: "not-an-id" }),
    false,
    "an invalid ID does not count",
  );
});

test("the live FadeHost variable set (names and shapes, 2026-12-19) still validates", () => {
  // FadeHost: no owner, top.gg, metrics, join welcome or contact variables; AegisDB off with a path set.
  const live = {
    ...BASE,
    BOT_ENV: "production",
    NODE_ENV: "production",
    AEGIS_DB_ENABLED: "false",
    AEGIS_DB_PATH: "/data/aegis-db",
    PORT: "8080",
  };
  assert.deepEqual(envProblems(live), []);
});

test("stale Fly.io comments are gone from the files this release cleaned", () => {
  for (const f of [
    "src/config/env.ts",
    "src/utils/logger.ts",
    "src/web/health.ts",
    "src/web/serverMiddleware.ts",
    "docker/entrypoint.sh",
  ]) {
    assert.doesNotMatch(readFileSync(join(__dirname, "..", f), "utf8"), /\bFly(\.io)?\b/, f);
  }
});
