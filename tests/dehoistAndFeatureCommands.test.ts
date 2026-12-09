/**
 * Nickname cleanup (dehoist) and the definitions of the new commands
 * (/sticky, /autochannel, /dehoist): help text, permissions, data purge and
 * the off-by-default guarantees.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { PermissionFlagsBits } from "discord.js";
import { loadCommands, commands } from "../src/commands/loader";
import { CURATED_EXAMPLES, checkExample, parseExample } from "../src/web/commandExamples";
import { buildCatalog, clearCatalogCache } from "../src/web/catalog";
import {
  DEFAULT_FALLBACK_NAME,
  cleanFallback,
  dehoistName,
  isHoisted,
  planDehoist,
  type DehoistTarget,
} from "../src/services/dehoistLogic";
import {
  DEHOIST_OFF,
  DehoistService,
  type DehoistSettings,
  type DehoistStore,
} from "../src/services/dehoistService";
import { DehoistConfigModel } from "../src/database/featureModels";
import { MEMORY_GUILD_STORES, MONGO_GUILD_STORES } from "../src/services/guildData/registry";
import { OPTIONAL_BOT_PERMISSIONS } from "../src/permissions/botPermissionGuide";
import { stickyBotProblem } from "../src/commands/community/sticky";
import { autoChannelBotMissing } from "../src/commands/automation/autochannel";
import { previewText } from "../src/commands/moderation/dehoist";
import { forgetChannelFeatures } from "../src/services/channelFeatureMemory";

const G = "100000000000000001";
const NEW_COMMANDS = ["sticky", "autochannel", "dehoist"] as const;

before(async () => {
  await loadCommands();
  clearCatalogCache();
});

// ── Dehoist: pure rules ─────────────────────────────────────────────────────

test("hoisted names: leading punctuation and invisible characters, not letters, digits or emoji", () => {
  for (const name of [
    "!Aaron",
    ".bob",
    "  carl",
    "\u200bdave",
    "\u3164\u3164",
    "(eve)",
    "-x-",
    "\u2800z",
  ])
    assert.equal(isHoisted(name), true, JSON.stringify(name));
  for (const name of ["Aaron", "2pac", "émilie", "🔥fire", "Zed!", "", null])
    assert.equal(isHoisted(name), false, JSON.stringify(name));
});

test("dehoisting strips only the prefix, falls back when nothing is left, and caps at 32", () => {
  assert.equal(dehoistName("!!!Aaron"), "Aaron");
  assert.equal(dehoistName(". . Bob the builder!"), "Bob the builder!");
  assert.equal(dehoistName("\u200b\u200b🔥Fire"), "🔥Fire");
  assert.equal(dehoistName("!!!"), DEFAULT_FALLBACK_NAME);
  assert.equal(dehoistName("!!!", "Guest"), "Guest");
  assert.equal(
    dehoistName("!!!", "!!!"),
    DEFAULT_FALLBACK_NAME,
    "a hoisted fallback is cleaned too",
  );
  assert.equal([...dehoistName("!" + "a".repeat(40))].length, 32);
});

test("fallback names are cleaned: never hoisted, never empty", () => {
  assert.equal(cleanFallback("  !Guest "), "Guest");
  assert.equal(cleanFallback(""), DEFAULT_FALLBACK_NAME);
  assert.equal(cleanFallback(null), DEFAULT_FALLBACK_NAME);
});

const target = (extra: Partial<DehoistTarget> = {}): DehoistTarget => ({
  isBot: false,
  isOwner: false,
  canManageNicknames: false,
  manageable: true,
  displayName: "!Aaron",
  ...extra,
});

test("who is renamed: hoisted members Thalor can manage; never bots, the owner or staff", () => {
  assert.deepEqual(planDehoist(target()), { change: true, nickname: "Aaron" });
  assert.equal(planDehoist(target({ isBot: true })).change, false);
  assert.equal(planDehoist(target({ isOwner: true })).change, false);
  assert.equal(planDehoist(target({ canManageNicknames: true })).change, false);
  assert.equal(planDehoist(target({ displayName: "Aaron" })).change, false);
  const above = planDehoist(target({ manageable: false }));
  assert.equal(above.change, false);
  assert.match((above as { why: string }).why, /highest role/);
});

// ── Dehoist: settings ───────────────────────────────────────────────────────

test("dehoist is off unless a server turns it on, and settings are cached until saved", async () => {
  const saved = new Map<string, DehoistSettings>();
  let reads = 0;
  const store: DehoistStore = {
    async get(g) {
      reads++;
      return saved.get(g) ?? DEHOIST_OFF;
    },
    async set(g, s) {
      saved.set(g, s);
    },
  };
  const svc = new DehoistService(store);
  assert.deepEqual(await svc.settings(G), { enabled: false, fallbackName: DEFAULT_FALLBACK_NAME });
  await svc.settings(G);
  assert.equal(reads, 1, "second read comes from the cache");
  await svc.save(G, { enabled: true, fallbackName: "Guest" });
  assert.equal((await svc.settings(G)).enabled, true, "a save is visible at once");
  svc.forgetGuild(G);
  assert.equal(svc.cacheSize, 0);
  assert.equal(new DehoistConfigModel({ guildId: G }).enabled, false, "a new settings row is off");
});

test("dehoist preview text", () => {
  assert.match(previewText("!!!Aaron"), /would become `Aaron`/);
  assert.match(previewText("Aaron"), /isn't hoisted/);
});

// ── New commands ────────────────────────────────────────────────────────────

test("new commands are registered, server-only and staff-only by default", () => {
  const expect = {
    sticky: PermissionFlagsBits.ManageMessages,
    autochannel: PermissionFlagsBits.ManageChannels,
    dehoist: PermissionFlagsBits.ManageGuild,
  };
  for (const name of NEW_COMMANDS) {
    const cmd = commands.get(name);
    assert.ok(cmd, `/${name} loaded`);
    assert.equal(cmd.guildOnly, true);
    const json = cmd.data.toJSON() as { default_member_permissions?: string | null };
    assert.equal(
      json.default_member_permissions,
      String(expect[name]),
      `/${name} default permissions`,
    );
  }
});

type Opt = { name: string; description: string; type: number; options?: Opt[] };

test("every new command, subcommand and option has help text within Discord's limits", () => {
  for (const name of NEW_COMMANDS) {
    const json = commands.get(name)!.data.toJSON() as { description: string; options?: Opt[] };
    assert.ok(
      json.description.length >= 20 && json.description.length <= 100,
      `/${name} description`,
    );
    const walk = (opts: Opt[] | undefined, path: string) => {
      for (const o of opts ?? []) {
        assert.ok(
          o.description.length > 0 && o.description.length <= 100,
          `${path} ${o.name}: "${o.description}"`,
        );
        walk(o.options, `${path} ${o.name}`);
      }
    };
    walk(json.options, `/${name}`);
  }
});

test("each new command has worked examples that match its definition", () => {
  const catalog = buildCatalog();
  for (const name of NEW_COMMANDS) {
    const list = CURATED_EXAMPLES[name];
    assert.ok(list && list.length >= 3, `/${name} examples`);
    for (const ex of list) {
      assert.ok(parseExample(ex), ex);
      assert.equal(checkExample(ex, catalog), null, ex);
    }
  }
});

test("permission checks name exactly what Thalor is missing", () => {
  const none = { has: () => false };
  const all = { has: () => true };
  assert.match(stickyBotProblem(none, "1", true)!, /View Channel.*Send Messages.*Embed Links/);
  assert.doesNotMatch(stickyBotProblem(none, "1", false)!, /Embed Links/);
  assert.equal(stickyBotProblem(all, "1", true), null);
  assert.deepEqual(autoChannelBotMissing(none, "thread"), [
    "View Channel",
    "Read Message History",
    "Create Public Threads",
  ]);
  assert.deepEqual(autoChannelBotMissing(none, "publish"), [
    "View Channel",
    "Send Messages",
    "Manage Messages",
  ]);
  assert.deepEqual(autoChannelBotMissing(all, "thread"), []);
});

test("Create Public Threads is optional: documented, not on the invite", () => {
  const opt = OPTIONAL_BOT_PERMISSIONS.find(
    (o) => o.flag === PermissionFlagsBits.CreatePublicThreads,
  );
  assert.ok(opt);
  assert.match(opt.why, /autochannel thread/);
});

test("new settings are deleted with the rest of a server's data", () => {
  const models = MONGO_GUILD_STORES.map((s) => s.model);
  for (const m of ["StickyMessage", "AutoChannel", "DehoistConfig"])
    assert.ok(models.includes(m), m);
  assert.ok(MEMORY_GUILD_STORES.some((s) => s.name === "channelFeatureCache"));
  assert.equal(forgetChannelFeatures(G), 0, "nothing in memory for a server that never used them");
});
