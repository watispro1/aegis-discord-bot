/**
 * Bot review fixes (4.5.0): the optional /metrics endpoint, command
 * localisation, the no-client-template-literals lint rule and the rotating
 * presence.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { existsSync } from "node:fs";
import path from "node:path";
import type { AddressInfo } from "node:net";
import express from "express";
import { ActivityType, Locale } from "discord.js";
import {
  METRICS_SECRET_MIN_LENGTH,
  metricsSecret,
  metricsSnapshot,
  presentedMetricsSecret,
  prometheusText,
  registerMetricsRoute,
} from "../src/web/metricsRoute";
import { BotMetrics } from "../src/services/botMetrics";
import { loadCommands } from "../src/commands/loader";
import { slashCommandRegistrationData } from "../src/commands/registration";
import {
  COMMAND_LOCALIZATIONS,
  localizationProblems,
  localizeCommand,
} from "../src/commands/localizations";
import {
  PRESENCE_ROTATE_MS,
  presenceActivity,
  shortLink,
  startPresenceRotation,
} from "../src/bot/presence";

before(async () => {
  await loadCommands();
});

const SECRET = "s".repeat(METRICS_SECRET_MIN_LENGTH);
const stats = { guilds: 3, users: 120, ping: 42, commands: 80 } as never;

// ── /metrics ─────────────────────────────────────────────────────────────

test("metrics secret: off unless set and long enough; read from either header", () => {
  assert.equal(metricsSecret({}), "");
  assert.equal(metricsSecret({ METRICS_SECRET: "short" }), "");
  assert.equal(metricsSecret({ METRICS_SECRET: ` ${SECRET} ` }), SECRET);
  assert.equal(presentedMetricsSecret({ authorization: `Bearer ${SECRET}` }), SECRET);
  assert.equal(presentedMetricsSecret({ "x-metrics-secret": SECRET }), SECRET);
  assert.equal(presentedMetricsSecret({ authorization: `Basic ${SECRET}` }), "");
});

test("metrics counters: totals, per command, refusals and errors", () => {
  const m = new BotMetrics();
  m.recordCommand("ban", "ok");
  m.recordCommand("ban", "error");
  m.recordCommand("warn", "refused");
  m.recordComponentError();
  assert.deepEqual(m.totals(), { runs: 3, refused: 1, errors: 1, componentErrors: 1 });
  assert.deepEqual(m.commands()[0], { name: "ban", runs: 2, refused: 0, errors: 1 });
  m.reset();
  assert.equal(m.totals().runs, 0);
});

test("metrics formats: JSON snapshot and Prometheus text, counts only", () => {
  const m = new BotMetrics();
  m.recordCommand("ban", "ok");
  const snap = metricsSnapshot({
    stats,
    shards: 0,
    version: "4.5.0",
    startedAt: 0,
    now: 61_500,
    metrics: m,
  });
  assert.equal(snap.uptimeSeconds, 61);
  assert.equal(snap.shards, 1, "at least one shard");
  assert.deepEqual(snap.commands, { registered: 80, runs: 1, refused: 0, errors: 0 });
  const text = prometheusText(snap);
  assert.match(text, /^# HELP thalor_info/m);
  assert.match(text, /^thalor_info\{version="4\.5\.0"\} 1$/m);
  assert.match(text, /^# TYPE thalor_command_runs_total counter$/m);
  assert.match(text, /^thalor_guilds 3$/m);
  assert.match(text, /^thalor_command_runs\{command="ban"\} 1$/m);
  assert.ok(text.endsWith("\n"));
});

async function withMetricsServer(env: NodeJS.ProcessEnv, fn: (base: string) => Promise<void>) {
  const app = express();
  registerMetricsRoute(app, {
    client: undefined,
    stats: () => stats,
    startedAt: Date.now(),
    version: "4.5.0",
    env,
  });
  app.use((_req, res) => void res.status(404).send("not found page"));
  const server = app.listen(0);
  try {
    await fn(`http://127.0.0.1:${(server.address() as AddressInfo).port}`);
  } finally {
    server.close();
  }
}

test("/metrics: 404 when off, 401 without the secret, data with it", async () => {
  await withMetricsServer({}, async (base) => {
    assert.equal((await fetch(`${base}/metrics`)).status, 404);
  });
  await withMetricsServer({ METRICS_SECRET: SECRET }, async (base) => {
    const anon = await fetch(`${base}/metrics`);
    assert.equal(anon.status, 401);
    assert.equal(anon.headers.get("cache-control"), "no-store");
    assert.equal(
      (await fetch(`${base}/metrics`, { headers: { authorization: "Bearer wrong-wrong-wrong-1" } }))
        .status,
      401,
    );
    const json = await fetch(`${base}/metrics`, { headers: { authorization: `Bearer ${SECRET}` } });
    assert.equal(json.status, 200);
    assert.equal(json.headers.get("x-robots-tag"), "noindex");
    const body = (await json.json()) as { guilds: number; version: string };
    assert.equal(body.guilds, 3);
    assert.equal(body.version, "4.5.0");
    const prom = await fetch(`${base}/metrics?format=prometheus`, {
      headers: { "x-metrics-secret": SECRET },
    });
    assert.match(prom.headers.get("content-type") ?? "", /text\/plain/);
    assert.match(await prom.text(), /thalor_members 120/);
  });
});

// ── Localisation ─────────────────────────────────────────────────────────

test("the translation tables are valid against the registered commands", () => {
  assert.deepEqual(localizationProblems(slashCommandRegistrationData()), []);
  assert.ok(COMMAND_LOCALIZATIONS[Locale.SpanishES]);
  assert.equal(COMMAND_LOCALIZATIONS[Locale.SpanishES], COMMAND_LOCALIZATIONS[Locale.SpanishLATAM]);
});

test("localisation adds translations and keeps English canonical (backward compatible)", () => {
  const ban = slashCommandRegistrationData().find((c) => c.name === "ban")!;
  assert.equal(ban.name, "ban");
  assert.equal(ban.name_localizations?.[Locale.SpanishES], "banear");
  assert.ok(ban.description_localizations?.[Locale.SpanishLATAM]);
  const user = ban.options!.find((o) => o.name === "user")!;
  assert.ok(user.description_localizations?.[Locale.SpanishES]);
  const plain = { name: "zzz", description: "untouched" } as never;
  assert.equal(
    localizeCommand(plain),
    plain,
    "commands without translations are returned as they are",
  );
});

test("localisation problems are reported", () => {
  const table = {
    [Locale.SpanishES]: {
      ban: { name: "Banear", options: { nope: "x" } },
      kick: { name: "ban" },
      ghost: {},
    },
  } as never;
  const problems = localizationProblems(
    [{ name: "ban", options: [{ name: "user" }] }, { name: "kick" }],
    table,
  );
  assert.ok(problems.some((p) => /not a valid command name/.test(p)));
  assert.ok(problems.some((p) => /has no option "nope"/.test(p)));
  assert.ok(problems.some((p) => /clashes with \/ban/.test(p)));
  assert.ok(problems.some((p) => /\/ghost is not a registered command/.test(p)));
});

// ── Lint rule ────────────────────────────────────────────────────────────

const rule = createRequire(__filename)("../tools/eslint-rules/no-client-template-literals.cjs");

/** Runs the rule's visitor on a minimal TaggedTemplateExpression and returns the reported message IDs. */
function reports(
  raws: string[],
  expressions: Array<{ type: string; name?: string }>,
  tag = {
    type: "MemberExpression",
    object: { type: "Identifier", name: "String" },
    property: { type: "Identifier", name: "raw" },
  },
) {
  const ids: string[] = [];
  const visitor = rule.create({ report: (r: { messageId: string }) => ids.push(r.messageId) });
  visitor.TaggedTemplateExpression({
    tag,
    quasi: { quasis: raws.map((raw) => ({ value: { raw } })), expressions },
  });
  return ids;
}

test("lint rule: flags backticks, escaped splices and value splices in String.raw scripts", () => {
  assert.deepEqual(reports(["var a = 'x' + b;"], []), []);
  assert.deepEqual(reports(["var a = \\`x\\`;"], []), ["backtick"]);
  assert.deepEqual(reports(["var a = '\\${b}';"], []), ["backtick"]);
  assert.deepEqual(
    reports(["var i = ", ";"], [{ type: "Identifier", name: "DOCS_INDEX_JSON" }]),
    [],
    "*_JSON splices are allowed",
  );
  assert.deepEqual(reports(["var v = ", ";"], [{ type: "Identifier", name: "VERSION" }]), [
    "splice",
  ]);
  assert.deepEqual(
    reports(["`"], [], { type: "Identifier", name: "html" } as never),
    [],
    "other tagged templates are ignored",
  );
});

const eslintPath = path.join(__dirname, "..", "tools", "lint", "node_modules", "eslint");
test(
  "lint rule: wired into the ESLint config for the browser scripts",
  { skip: !existsSync(eslintPath) && "lint tools not installed" },
  async () => {
    const { Linter } = createRequire(__filename)(eslintPath);
    const linter = new Linter({ configType: "flat" });
    const config = [
      {
        plugins: { thalor: { rules: { "no-client-template-literals": rule } } },
        rules: { "thalor/no-client-template-literals": "error" },
      },
    ];
    const bad = linter.verify("const s = String.raw`var a = \\`x\\`;`;", config);
    assert.equal(bad.length, 1);
    assert.match(bad[0].message, /No template literals/);
    assert.deepEqual(linter.verify("const s = String.raw`var a = 'x';`;", config), []);
    const { readFileSync } = await import("node:fs");
    const cfgText = readFileSync(path.join(__dirname, "..", "eslint.config.mjs"), "utf8");
    assert.match(cfgText, /"thalor\/no-client-template-literals": "error"/);
    assert.match(cfgText, /src\/web\/client\/\*\*\/\*\.ts/);
  },
);

// ── Presence ─────────────────────────────────────────────────────────────

test("presence alternates counts and the help line every minute", () => {
  assert.equal(PRESENCE_ROTATE_MS, 60_000);
  const counts = presenceActivity(0, { guilds: 1234, members: 56789 }, "https://discord.gg/abc");
  assert.equal(counts.type, ActivityType.Watching);
  assert.equal(counts.name, "1,234 servers · 56,789 members");
  assert.equal(presenceActivity(2, { guilds: 1, members: 0 }, "x").name, "1 server");
  const help = presenceActivity(1, { guilds: 1, members: 0 }, "https://discord.gg/abc/");
  assert.equal(help.type, ActivityType.Custom);
  assert.equal(help.state, "Use /help · Support: discord.gg/abc");
  assert.equal(shortLink("http://Example.com//"), "Example.com");
});

test("presence rotation sends one activity per tick and stops cleanly", async () => {
  const sent: string[] = [];
  const guilds = new Map([["1", { memberCount: 10 }]]) as unknown as {
    size: number;
    reduce: unknown;
  };
  const cache = Object.assign(guilds, {
    reduce: (fn: (a: number, g: { memberCount: number }) => number, init: number) =>
      fn(init, { memberCount: 10 }),
  });
  const client = {
    isReady: () => true,
    guilds: { cache },
    user: {
      setPresence: (p: { activities: Array<{ name: string; state?: string }> }) =>
        void sent.push(
          p.activities.length === 1 ? (p.activities[0].state ?? p.activities[0].name) : "many",
        ),
    },
  };
  const stop = startPresenceRotation(client as never, 5);
  await new Promise((r) => setTimeout(r, 30));
  stop();
  const n = sent.length;
  await new Promise((r) => setTimeout(r, 20));
  assert.equal(sent.length, n, "no more updates after stop");
  assert.ok(n >= 2);
  assert.equal(sent[0], "1 server · 10 members");
  assert.match(sent[1], /^Use \/help · Support: /);
  assert.ok(!sent.includes("many"));
});
