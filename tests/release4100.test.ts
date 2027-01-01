/**
 * 4.10.0: memory guard cooldown and registered trims, heap readings on
 * /health, the page and changelog caches under memory pressure, MongoDB pool
 * options, /voice (voice moderation), retired AegisDB variable warnings,
 * dashboard form fields and /favicon.ico.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import { PermissionFlagsBits } from "discord.js";
import {
  createMemoryGuard,
  memorySnapshot,
  registerMemoryTrim,
  registeredMemoryTrims,
  MEMORY_HARD_RATIO,
  MEMORY_SOFT_RATIO,
  TRIM_COOLDOWN_MS,
} from "../src/utils/memoryGuard";
import { HtmlCache } from "../src/web/pageCache";
import { clearChangelogCache, loadChangelog } from "../src/web/changelog";
import { heapReading } from "../src/web/apiRoutes";
import { MONGO_CONNECT_OPTIONS, connectDatabase, closeDatabase } from "../src/database/mongo";
import {
  MOVE_ALL_MAX,
  moveAllPlan,
  moveAllSummary,
  voiceActionVerb,
  voicePermission,
  voicePlan,
  VOICE_ACTIONS,
  type VoiceTarget,
} from "../src/commands/moderation/voice/logic";
import { command as voiceCommand } from "../src/commands/moderation/voice";
import { VOICE_REASON_PRESETS, presetSuggestions } from "../src/commands/moderation/lib/presets";
import { OPTIONAL_BOT_PERMISSIONS } from "../src/permissions/botPermissionGuide";
import { CURATED_EXAMPLES } from "../src/web/commandExamples";
import { SHIPPED } from "../src/web/pages/roadmap";
import { RETIRED_AEGIS_DB_VARS, envProblems, envWarnings } from "../src/config/env";
import { field } from "../src/web/dashboard/formFields";

const MB = 1_048_576;
const root = path.join(__dirname, "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel), "utf8");

// ── Memory guard ────────────────────────────────────────────────────────────

test("memory guard: after a trim it waits TRIM_COOLDOWN_MS before trimming again below the hard ratio", () => {
  let t = 0;
  let rss = Math.ceil(256 * MB * MEMORY_SOFT_RATIO);
  const runs: number[] = [];
  const guard = createMemoryGuard({
    limitBytes: 256 * MB,
    rss: () => rss,
    now: () => t,
    log: { warn: () => {} },
    trims: [{ name: "own", run: () => runs.push(t) }],
  });
  assert.equal(guard.check().trimmed, true);
  t += 60_000;
  assert.equal(guard.check().trimmed, false, "a minute later, still above soft: no second trim");
  t += TRIM_COOLDOWN_MS;
  assert.equal(guard.check().trimmed, true, "after the cooldown it trims again");
  t += 60_000;
  rss = Math.ceil(256 * MB * MEMORY_HARD_RATIO);
  assert.equal(guard.check().trimmed, true, "past the hard ratio the cooldown is skipped");
  assert.equal(runs.length, 3);
  rss = 10 * MB;
  assert.equal(guard.check().trimmed, false);
});

test("memory guard: registered trims run after the guard's own, once per name, and can be removed", () => {
  const order: string[] = [];
  const off = registerMemoryTrim({ name: "test-extra", run: () => order.push("extra") });
  const offDup = registerMemoryTrim({ name: "own", run: () => order.push("duplicate of own") });
  try {
    assert.ok(registeredMemoryTrims().includes("test-extra"));
    const warnings: string[] = [];
    const guard = createMemoryGuard({
      limitBytes: 100 * MB,
      rss: () => 99 * MB,
      log: { warn: (m) => warnings.push(m) },
      trims: [{ name: "own", run: () => order.push("own") }],
    });
    guard.check();
    assert.deepEqual(
      order,
      ["own", "extra"],
      "a registered trim with the guard's own name is skipped",
    );
    assert.match(warnings[0], /trimmed own, .*test-extra/);
  } finally {
    off();
    offDup();
  }
  assert.ok(!registeredMemoryTrims().includes("test-extra"));
});

test("memory guard: unregistering a replaced trim keeps the newer one", () => {
  const offOld = registerMemoryTrim({ name: "test-replace", run: () => {} });
  const offNew = registerMemoryTrim({ name: "test-replace", run: () => {} });
  offOld();
  assert.ok(registeredMemoryTrims().includes("test-replace"));
  offNew();
  assert.ok(!registeredMemoryTrims().includes("test-replace"));
});

test("memorySnapshot and the /health heap reading report MB", () => {
  const snap = memorySnapshot(
    { rss: 200 * MB, heapUsed: 61.4 * MB, heapTotal: 90 * MB, external: 20.6 * MB },
    192 * MB,
  );
  assert.deepEqual(snap, {
    rssMb: 200,
    heapUsedMb: 61,
    heapTotalMb: 90,
    heapLimitMb: 192,
    externalMb: 21,
  });
  assert.deepEqual(heapReading(snap), { usedMb: 61, totalMb: 90, limitMb: 192, externalMb: 21 });
  const live = heapReading();
  assert.ok(live.usedMb > 0 && live.limitMb >= live.usedMb);
});

test("/health includes the heap reading next to memoryMb", () => {
  const src = read("src/web/apiRoutes.ts");
  assert.match(src, /memoryMb: Math\.round\(process\.memoryUsage\(\)\.rss/);
  assert.match(src, /heap: heapReading\(\)/);
});

test("the page cache empties on clear() and the server registers it as a memory trim", () => {
  const cache = new HtmlCache(60_000);
  cache.set("a", "<p>a</p>");
  cache.setGzip("a", "<p>a</p>", Buffer.from("gz"));
  cache.set("b", "<p>b</p>");
  assert.equal(cache.size, 2);
  assert.ok(cache.bytes > 0);
  cache.clear();
  assert.equal(cache.size, 0);
  assert.equal(cache.bytes, 0);
  assert.equal(cache.get("a"), undefined);
  cache.set("c", "<p>c</p>");
  assert.equal(cache.bytes, "<p>c</p>".length * 2, "byte accounting restarts from zero");
  assert.match(
    read("src/web/server.ts"),
    /registerMemoryTrim\(\{ name: "page cache", run: \(\) => htmlCache\.clear\(\) \}\)/,
  );
});

test("parsed changelogs are a registered memory trim and parse again after clearing", () => {
  assert.match(
    read("src/web/server.ts"),
    /registerMemoryTrim\(\{ name: "changelogs", run: clearChangelogCache \}\)/,
  );
  const first = loadChangelog("CHANGELOG.md");
  assert.equal(loadChangelog("CHANGELOG.md"), first, "cached");
  clearChangelogCache();
  const again = loadChangelog("CHANGELOG.md");
  assert.notEqual(again, first, "parsed again");
  assert.equal(again.releases[0]?.version, first.releases[0]?.version);
});

// ── MongoDB pool ────────────────────────────────────────────────────────────

test("MONGO_CONNECT_OPTIONS keep the pool small and fail fast", () => {
  assert.equal(MONGO_CONNECT_OPTIONS.maxPoolSize, 10);
  assert.equal(MONGO_CONNECT_OPTIONS.minPoolSize, 0);
  assert.equal(MONGO_CONNECT_OPTIONS.maxIdleTimeMS, 60_000);
  assert.equal(MONGO_CONNECT_OPTIONS.serverSelectionTimeoutMS, 15_000);
  assert.ok(Object.isFrozen(MONGO_CONNECT_OPTIONS));
});

test("connectDatabase passes the pool options to mongoose.connect by default", async () => {
  const original = mongoose.connect;
  const originalDisconnect = mongoose.disconnect;
  let seen: unknown = null;
  (mongoose as unknown as { connect: unknown }).connect = (_uri: string, opts: unknown) => {
    seen = opts;
    return Promise.resolve(mongoose);
  };
  (mongoose as unknown as { disconnect: unknown }).disconnect = () => Promise.resolve();
  try {
    await connectDatabase("mongodb://127.0.0.1:1/test");
    assert.deepEqual(seen, { ...MONGO_CONNECT_OPTIONS });
    await closeDatabase();
  } finally {
    (mongoose as unknown as { connect: unknown }).connect = original;
    (mongoose as unknown as { disconnect: unknown }).disconnect = originalDisconnect;
  }
});

// ── /voice ──────────────────────────────────────────────────────────────────

const MOD = "100000000000000001";
const USER = "200000000000000002";
const inVoice = (over: Partial<VoiceTarget> = {}): VoiceTarget => ({
  id: USER,
  channelId: "300000000000000003",
  serverMute: false,
  serverDeaf: false,
  ...over,
});

test("voicePermission: each subcommand needs its own Discord permission", () => {
  assert.equal(voicePermission("mute").flag, PermissionFlagsBits.MuteMembers);
  assert.equal(voicePermission("unmute").flag, PermissionFlagsBits.MuteMembers);
  assert.equal(voicePermission("deafen").flag, PermissionFlagsBits.DeafenMembers);
  assert.equal(voicePermission("undeafen").flag, PermissionFlagsBits.DeafenMembers);
  for (const a of ["disconnect", "move", "moveall"] as const)
    assert.equal(voicePermission(a).flag, PermissionFlagsBits.MoveMembers);
  assert.equal(voicePermission("mute").label, "Mute Members");
});

test("voicePlan: members must be in voice; no-ops and self-punishment are refused", () => {
  assert.deepEqual(voicePlan({ action: "mute", moderatorId: MOD, target: inVoice() }), {
    ok: true,
  });
  const gone = voicePlan({
    action: "disconnect",
    moderatorId: MOD,
    target: inVoice({ channelId: null }),
  });
  assert.equal(gone.ok, false);
  assert.match(!gone.ok ? gone.message : "", /isn't in a voice channel/);
  for (const action of ["disconnect", "mute", "deafen"] as const) {
    const self = voicePlan({ action, moderatorId: USER, target: inVoice() });
    assert.equal(self.ok, false, action);
  }
  assert.deepEqual(
    voicePlan({ action: "unmute", moderatorId: USER, target: inVoice({ serverMute: true }) }),
    { ok: true },
    "undoing on yourself is fine",
  );
  const muted = voicePlan({
    action: "mute",
    moderatorId: MOD,
    target: inVoice({ serverMute: true }),
  });
  assert.deepEqual(muted, { ok: false, kind: "noop", message: "They are already server-muted." });
  assert.equal(voicePlan({ action: "unmute", moderatorId: MOD, target: inVoice() }).ok, false);
  assert.equal(
    voicePlan({ action: "deafen", moderatorId: MOD, target: inVoice({ serverDeaf: true }) }).ok,
    false,
  );
  assert.deepEqual(
    voicePlan({ action: "undeafen", moderatorId: MOD, target: inVoice({ serverDeaf: true }) }),
    { ok: true },
  );
});

test("voicePlan: move needs a different destination", () => {
  const t = inVoice();
  assert.equal(voicePlan({ action: "move", moderatorId: MOD, target: t }).ok, false);
  const same = voicePlan({
    action: "move",
    moderatorId: MOD,
    target: t,
    destinationId: t.channelId,
  });
  assert.deepEqual(same, { ok: false, kind: "noop", message: "They are already in that channel." });
  assert.deepEqual(
    voicePlan({ action: "move", moderatorId: MOD, target: t, destinationId: "400000000000000004" }),
    { ok: true },
  );
  assert.deepEqual(
    voicePlan({
      action: "move",
      moderatorId: USER,
      target: t,
      destinationId: "400000000000000004",
    }),
    { ok: true },
    "moving yourself is allowed",
  );
});

test("voiceActionVerb covers every action", () => {
  for (const a of VOICE_ACTIONS) assert.ok(voiceActionVerb(a).length > 0);
  assert.equal(voiceActionVerb("mute"), "Server-muted");
});

test("moveAllPlan: skips bots and members the moderator doesn't outrank, caps at MOVE_ALL_MAX", () => {
  const members = [
    { id: "a", isBot: false, topRolePosition: 1 },
    { id: "bot", isBot: true, topRolePosition: 1 },
    { id: "senior", isBot: false, topRolePosition: 9 },
    { id: "peer", isBot: false, topRolePosition: 5 },
    { id: MOD, isBot: false, topRolePosition: 5 },
  ];
  const plan = moveAllPlan({
    members,
    ownerId: "owner",
    moderatorId: MOD,
    moderatorTopPosition: 5,
  });
  assert.deepEqual(plan.move, ["a", MOD], "the moderator moves along with the channel");
  assert.deepEqual(plan.outranked, ["senior", "peer"]);
  assert.deepEqual(plan.bots, ["bot"]);
  assert.equal(plan.overLimit, 0);
  const withBots = moveAllPlan({
    members,
    ownerId: "owner",
    moderatorId: MOD,
    moderatorTopPosition: 5,
    skipBots: false,
  });
  assert.ok(withBots.move.includes("bot"));
  const owner = moveAllPlan({ members, ownerId: MOD, moderatorId: MOD, moderatorTopPosition: 0 });
  assert.equal(owner.outranked.length, 0, "the owner outranks everyone");
  const many = Array.from({ length: MOVE_ALL_MAX + 7 }, (_, i) => ({
    id: `m${i}`,
    isBot: false,
    topRolePosition: 0,
  }));
  const capped = moveAllPlan({
    members: many,
    ownerId: "owner",
    moderatorId: MOD,
    moderatorTopPosition: 5,
  });
  assert.equal(capped.move.length, MOVE_ALL_MAX);
  assert.equal(capped.overLimit, 7);
});

test("moveAllSummary reads naturally", () => {
  assert.equal(moveAllSummary(1, 0, { outranked: [], bots: [], overLimit: 0 }), "Moved 1 member.");
  const s = moveAllSummary(12, 1, { outranked: ["x", "y"], bots: ["b"], overLimit: 3 });
  assert.match(
    s,
    /^Moved 12 members\. Skipped 2 you don't outrank and 1 bot\. 1 couldn't be moved/,
  );
  assert.match(s, /3 more are still there: run it again to move the next 50\./);
});

test("/voice: guild-only, subcommands and options as documented, no invite permission added", () => {
  const json = voiceCommand.data.toJSON() as {
    name: string;
    default_member_permissions?: string;
    options: {
      name: string;
      options?: { name: string; required?: boolean; autocomplete?: boolean }[];
    }[];
  };
  assert.equal(json.name, "voice");
  assert.equal(voiceCommand.guildOnly, true);
  assert.equal(json.default_member_permissions, String(PermissionFlagsBits.MoveMembers));
  assert.deepEqual(
    json.options.map((o) => o.name),
    ["disconnect", "move", "mute", "unmute", "deafen", "undeafen", "moveall"],
  );
  for (const sub of json.options) {
    const reason = sub.options?.find((o) => o.name === "reason");
    assert.ok(reason?.autocomplete, `${sub.name} reason has suggestions`);
    assert.notEqual(reason?.required, true);
  }
  assert.deepEqual(
    json.options.find((o) => o.name === "moveall")!.options!.map((o) => o.name),
    ["from", "to", "include_bots", "reason"],
  );
  assert.equal(voiceCommand.botPermissions, undefined, "checked per subcommand instead");
  assert.equal(voiceCommand.featurePermissions, undefined, "not on the invite");
  for (const flag of [
    PermissionFlagsBits.MoveMembers,
    PermissionFlagsBits.MuteMembers,
    PermissionFlagsBits.DeafenMembers,
  ]) {
    assert.ok(OPTIONAL_BOT_PERMISSIONS.some((o) => o.flag === flag && /\/voice/.test(o.why)));
  }
});

test("/voice reason suggestions, examples and the roadmap entry", () => {
  assert.ok(VOICE_REASON_PRESETS.length >= 3);
  const choices = presetSuggestions("mic", VOICE_REASON_PRESETS);
  assert.equal(choices[0].value, "mic", "what the moderator typed comes first");
  assert.ok(choices.some((c) => c.value === "Mic spam or soundboard abuse"));
  assert.ok((CURATED_EXAMPLES.voice ?? []).length >= 3);
  const shipped = SHIPPED.find((s) => s.command === "/voice");
  assert.equal(shipped?.version, "4.10.0");
});

// ── Retired AegisDB variables ───────────────────────────────────────────────

const BASE = {
  DISCORD_TOKEN: "t",
  DISCORD_APPLICATION_ID: "123456789012345678",
  MONGO_URI: "mongodb+srv://u:p@cluster/db",
  BOT_ENV: "development",
};

test("startup warns about leftover AegisDB variables without failing", () => {
  assert.ok(!envWarnings(BASE).some((w) => /AegisDB/.test(w)));
  const w = envWarnings({
    ...BASE,
    AEGIS_DB_ENABLED: "false",
    AEGIS_BACKEND_SECRET: "s3cr3t-value-that-must-not-appear",
  }).join("\n");
  assert.match(
    w,
    /AEGIS_DB_ENABLED, AEGIS_BACKEND_SECRET are set but do nothing: AegisDB was removed in 4\.9\.0/,
  );
  assert.ok(!w.includes("s3cr3t"), "values are never logged");
  assert.match(
    envWarnings({ ...BASE, AEGIS_DB_PORT: "4000" }).join(),
    /AEGIS_DB_PORT is set but does nothing: AegisDB was removed in 4\.9\.0.*delete it from the host/,
  );
  assert.ok(
    !envWarnings({ ...BASE, AEGIS_DB_PATH: "/data/aegis-db" }).some((w) => /AegisDB/.test(w)),
    "the Docker image's path is not warned about",
  );
  assert.deepEqual(
    envProblems({ ...BASE, AEGIS_DB_ENABLED: "false", AEGIS_DB_PATH: "/data/aegis-db" }),
    [],
  );
  assert.ok(!(RETIRED_AEGIS_DB_VARS as readonly string[]).includes("AEGIS_DB_PATH"));
});

test("docs no longer tell anyone to turn AegisDB on", () => {
  for (const f of [
    "README.md",
    "DEPLOYMENT.md",
    ".env.example",
    "src/web/pages/docs.ts",
    "src/web/pages/troubleshooting.ts",
  ]) {
    const text = read(f);
    assert.doesNotMatch(
      text,
      /AEGIS_DB_ENABLED=true|AEGIS_DB_ENABLED="true"|AEGIS_DB_ENABLED=false<\/code>/,
      f,
    );
    assert.doesNotMatch(text, /src\/database\/aegisDb/, f);
  }
  assert.match(read("src/web/pages/troubleshooting.ts"), /heap\.usedMb/);
});

// ── Dashboard form fields and the website ───────────────────────────────────

test("dashboard routes read posted fields with field(), never String() of the raw body", () => {
  assert.equal(field({ reason: ["first", " last "] }, "reason"), "last");
  assert.equal(field({ reason: { nested: "x" } }, "reason"), "", "an object is not text");
  assert.equal(field({}, "reason"), "");
  for (const f of ["cases", "economy", "plus", "incident", "insights", "members"]) {
    const src = read(`src/web/dashboard/routes/${f}.ts`);
    assert.doesNotMatch(src, /String\(\(req\.body as FormBody\)/, f);
    assert.doesNotMatch(src, /String\(body\.(action|reason|minutes) \?\? ""\)/, f);
  }
});

test("/favicon.ico redirects to the SVG favicon", () => {
  assert.match(
    read("src/web/server.ts"),
    /app\.get\("\/favicon\.ico"[\s\S]{0,160}res\.redirect\(301, "\/assets\/favicon\.svg"\)/,
  );
});

test("@types/node follows the Node 22 runtime, and Dependabot keeps it there", () => {
  const pkg = JSON.parse(read("package.json")) as {
    devDependencies: Record<string, string>;
    engines: { node: string };
  };
  assert.match(pkg.devDependencies["@types/node"], /^\^22\./);
  assert.match(
    read(".github/dependabot.yml"),
    /dependency-name: "@types\/node"\n\s+update-types: \["version-update:semver-major"\]/,
  );
});
