/**
 * /antinuke (4.5.0): definition, permissions, the Administrator gate, the
 * settings edits and the replies. The settings service is swapped for an
 * in-memory one on the shared instance.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { PermissionFlagsBits } from "discord.js";
import { loadCommands, commands } from "../src/commands/loader";
import { ADMIN_ONLY } from "../src/commands/automod/antinuke";
import {
  actionLine,
  applyOptions,
  editWhitelist,
  enabledText,
  missingForAntiNuke,
  permissionWarning,
  whitelistLine,
} from "../src/commands/automod/antinuke/views";
import {
  ANTINUKE_LIMITS,
  ANTINUKE_OFF,
  normalizeAntiNuke,
  type AntiNukeSettings,
} from "../src/services/antiNukeLogic";
import { antiNukeService } from "../src/services/antiNukeService";
import { CURATED_EXAMPLES, checkExample, parseExample } from "../src/web/commandExamples";
import { buildCatalog, clearCatalogCache } from "../src/web/catalog";

const G = "100000000000000001";
const USER = "400000000000000004";
const ROLE = "500000000000000005";

const saved = new Map<string, AntiNukeSettings>();
const original = { settings: antiNukeService.settings, save: antiNukeService.save };

before(async () => {
  await loadCommands();
  clearCatalogCache();
  antiNukeService.settings = async (g: string) => saved.get(g) ?? ANTINUKE_OFF;
  antiNukeService.save = async (g: string, s: AntiNukeSettings) =>
    void saved.set(g, normalizeAntiNuke(s));
});
after(() => Object.assign(antiNukeService, original));

type Opt = { name: string; description: string; type: number; required?: boolean; options?: Opt[] };

test("/antinuke is registered, server-only, Manage Server by default, and needs only invite permissions", () => {
  const cmd = commands.get("antinuke");
  assert.ok(cmd);
  assert.equal(cmd.guildOnly, true);
  const json = cmd.data.toJSON() as {
    description: string;
    default_member_permissions?: string;
    options?: Opt[];
  };
  assert.equal(json.default_member_permissions, String(PermissionFlagsBits.ManageGuild));
  assert.deepEqual(cmd.botPermissions ?? [], []);
  assert.deepEqual(cmd.featurePermissions, [
    PermissionFlagsBits.ManageRoles,
    PermissionFlagsBits.ModerateMembers,
  ]);
  const subs = (json.options ?? []).map((o) => o.name).sort();
  assert.deepEqual(subs, ["action", "disable", "enable", "limits", "status", "whitelist"]);
  assert.ok(json.description.length >= 20 && json.description.length <= 100);
  const walk = (opts: Opt[] | undefined, path: string) => {
    for (const o of opts ?? []) {
      assert.ok(o.description.length > 0 && o.description.length <= 100, `${path} ${o.name}`);
      walk(o.options, `${path} ${o.name}`);
    }
  };
  walk(json.options, "/antinuke");
});

test("/antinuke examples match the definition", () => {
  const catalog = buildCatalog();
  const list = CURATED_EXAMPLES.antinuke;
  assert.ok(list && list.length >= 3);
  for (const ex of list) {
    assert.ok(parseExample(ex), ex);
    assert.equal(checkExample(ex, catalog), null, ex);
  }
});

// ── Pure helpers ──────────────────────────────────────────────────────────

test("whitelist edits: add, duplicate, remove, missing and full", () => {
  const a = editWhitelist(ANTINUKE_OFF, "user", USER, true);
  assert.equal(a.changed, true);
  assert.deepEqual(a.settings.whitelistUsers, [USER]);
  assert.equal(editWhitelist(a.settings, "user", USER, true).changed, false);
  const r = editWhitelist(a.settings, "user", USER, false);
  assert.deepEqual(r.settings.whitelistUsers, []);
  assert.match(editWhitelist(ANTINUKE_OFF, "role", ROLE, false).message, /isn't on/);
  const full = normalizeAntiNuke({
    whitelistRoles: Array.from({ length: ANTINUKE_LIMITS.whitelist }, (_, i) =>
      String(600000000000000000n + BigInt(i)),
    ),
  });
  const f = editWhitelist(full, "role", ROLE, true);
  assert.equal(f.changed, false);
  assert.match(f.message, /full/);
});

test("options keep what was not given and are clamped", () => {
  const s = applyOptions(ANTINUKE_OFF, { threshold: 5, windowSeconds: null });
  assert.equal(s.threshold, 5);
  assert.equal(s.windowSeconds, ANTINUKE_LIMITS.windowSeconds.default);
  const t = applyOptions(s, { action: "timeout", timeoutMinutes: 999_999 });
  assert.equal(t.action, "timeout");
  assert.equal(t.timeoutMinutes, ANTINUKE_LIMITS.timeoutMinutes.max);
  assert.equal(t.threshold, 5);
  assert.match(actionLine(t), /Time them out/);
  assert.match(actionLine(s), /falls back to a 60-minute timeout/);
});

test("replies name missing permissions and the whitelist", () => {
  assert.deepEqual(missingForAntiNuke({ has: () => true }), []);
  assert.deepEqual(missingForAntiNuke(null), [
    "View Audit Log",
    "Manage Roles",
    "Moderate Members",
  ]);
  assert.match(permissionWarning(["View Audit Log"]), /cannot trigger/);
  assert.equal(permissionWarning([]), "");
  assert.match(whitelistLine(ANTINUKE_OFF), /owner and Thalor are always exempt/);
  assert.match(
    enabledText({ ...ANTINUKE_OFF, enabled: true }, []),
    /3 destructive actions by one account within 10 seconds/,
  );
});

// ── Execute ───────────────────────────────────────────────────────────────

function fakeInteraction(o: {
  sub: string;
  group?: string | null;
  admin?: boolean;
  options?: Record<string, unknown>;
}) {
  const replies: Array<string | { content?: string; embeds?: unknown[] }> = [];
  const opts = o.options ?? {};
  const interaction = {
    guildId: G,
    user: { id: USER },
    client: {},
    guild: { members: { me: { permissions: { has: () => true } } } },
    memberPermissions: {
      has: (f: bigint) => (f === PermissionFlagsBits.Administrator ? (o.admin ?? true) : true),
    },
    deferReply: async () => undefined,
    editReply: async (r: string | { content?: string }) => void replies.push(r),
    options: {
      getSubcommand: () => o.sub,
      getSubcommandGroup: () => o.group ?? null,
      getInteger: (n: string) => (opts[n] as number | undefined) ?? null,
      getString: (n: string) => (opts[n] as string | undefined) ?? null,
      getUser: (n: string) => (opts[n] as { id: string } | undefined) ?? null,
      getRole: (n: string) => (opts[n] as { id: string } | undefined) ?? null,
    },
  };
  return { interaction: interaction as never, replies };
}

const text = (r: unknown) =>
  typeof r === "string" ? r : ((r as { content?: string }).content ?? "");

test("changing anti-nuke needs Administrator; status does not", async () => {
  saved.clear();
  const cmd = commands.get("antinuke")!;
  const denied = fakeInteraction({ sub: "enable", admin: false });
  await cmd.execute(denied.interaction);
  assert.equal(text(denied.replies[0]), ADMIN_ONLY);
  assert.equal(saved.size, 0, "nothing saved");
  const status = fakeInteraction({ sub: "status", admin: false });
  await cmd.execute(status.interaction);
  assert.ok((status.replies[0] as { embeds?: unknown[] }).embeds?.length);
});

test("enable, limits, action, whitelist and disable save what they say", async () => {
  saved.clear();
  const cmd = commands.get("antinuke")!;
  const run = async (
    sub: string,
    options: Record<string, unknown> = {},
    group: string | null = null,
  ) => {
    const f = fakeInteraction({ sub, options, group });
    await cmd.execute(f.interaction);
    return text(f.replies[0]);
  };
  assert.match(await run("enable"), /Anti-nuke is on/);
  assert.equal(saved.get(G)!.enabled, true);
  await run("limits", { threshold: 4, window: 20 });
  assert.equal(saved.get(G)!.threshold, 4);
  assert.equal(saved.get(G)!.windowSeconds, 20);
  await run("action", { type: "timeout", timeout_minutes: 15 });
  assert.equal(saved.get(G)!.action, "timeout");
  assert.equal(saved.get(G)!.timeoutMinutes, 15);
  assert.match(await run("add", { role: { id: ROLE } }, "whitelist"), /whitelisted/);
  assert.deepEqual(saved.get(G)!.whitelistRoles, [ROLE]);
  assert.match(await run("add", {}, "whitelist"), /Pick a \*\*user\*\* or a \*\*role\*\*/);
  assert.match(
    await run("add", { user: { id: USER }, role: { id: ROLE } }, "whitelist"),
    /one at a time/,
  );
  assert.match(await run("remove", { role: { id: ROLE } }, "whitelist"), /Removed/);
  assert.match(await run("disable"), /Anti-nuke is off/);
  const s = saved.get(G)!;
  assert.equal(s.enabled, false);
  assert.equal(s.threshold, 4, "settings are kept when turned off");
});
