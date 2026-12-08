import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { automodData } from "../src/commands/automod/automod/builder";
import { outcomeText } from "../src/commands/automod/automod/discord";
import { command as developer } from "../src/commands/developer/developer";
import { statsLines } from "../src/commands/developer/parts/automodStats";
import { BADGE_TARGET, countAegisRules, summarizeCounts } from "../src/services/discordAutomod/status";
import { BOT_OWNER_IDS } from "../src/config/env";
import { discordAutomodCard } from "../src/web/dashboard/views/discordAutomodCard";
import { discordAutomodHint } from "../src/web/dashboard/views/gettingStarted";
import { outcomeLines } from "../src/web/dashboard/discordAutomod";
import { BOT_PERMISSION_WHY, OPTIONAL_BOT_PERMISSIONS } from "../src/permissions/botPermissionGuide";
import { MANAGE_SERVER_HELP } from "../src/services/discordAutomod/discordApi";
import { PermissionFlagsBits, type Client } from "discord.js";
import { BOT_ID, fakeApi, humanRule } from "./helpers/fakeAutomodApi";
import { GUILD_A, USER, form, startHarness, type Harness } from "./support/dashboardHarness";
import type { GuildContext } from "../src/web/dashboard/views";

test("/automod discord has setup, status, sync and remove, each described within Discord's limits", () => {
  const json = automodData.toJSON() as { options: Array<{ name: string; description: string; options?: Array<{ name: string; description: string; options?: Array<{ name: string; description: string }> }> }> };
  const group = json.options.find(o => o.name === "discord")!;
  assert.ok(group, "discord group exists");
  assert.deepEqual(group.options!.map(o => o.name), ["setup", "status", "sync", "remove"]);
  const setup = group.options!.find(o => o.name === "setup")!;
  assert.deepEqual(setup.options!.map(o => o.name), ["member_names", "message"]);
  for (const o of [group, ...group.options!, ...setup.options!]) assert.ok(o.description.length <= 100, o.name);
  assert.ok(json.options.length <= 25);
});

test("Manage Server is on the invite for Discord AutoMod rules and no longer called optional", () => {
  assert.equal(OPTIONAL_BOT_PERMISSIONS.find(o => o.flag === PermissionFlagsBits.ManageGuild), undefined);
  assert.match(BOT_PERMISSION_WHY.ManageGuild, /Discord AutoMod rules/);
  assert.notEqual(1460691659830n & PermissionFlagsBits.ManageGuild, 0n, "the invite asks for Manage Server");
  assert.doesNotMatch(MANAGE_SERVER_HELP, /take it away later|doesn't ask/);
});

test("reply text: counts, notes and partial failures", () => {
  const result = { created: 4, updated: 0, deleted: 0, unchanged: 1, ruleIds: { a: "1", b: "2", c: "3", d: "4", e: "5" }, notes: ["No log channel is set"], failure: null };
  const ok = outcomeText({ ok: true, result }, "set up");
  assert.match(ok, /Thalor now has \*\*5\*\* rules here/);
  assert.match(ok, /Created 4 · updated 0 · removed 0 · unchanged 1/);
  assert.match(ok, /• No log channel/);
  assert.match(outcomeText({ ok: false, refused: "missing_permission", message: "Thalor needs Manage Server" }, "set up"), /^❌ Thalor needs Manage Server/);
  assert.match(outcomeText({ ok: false, message: "rate limited", result: { ...result, failure: { kind: "rate_limited", message: "rate limited" } } }, "synced"), /only in part: rate limited/);
  assert.deepEqual(outcomeLines({ ok: true, result }, "remove").slice(0, 2), ["Removed Thalor's Discord AutoMod rules.", "Created 4, updated 0, removed 0, unchanged 1."]);
});

test("/developer automod-stats exists and is owner-only", async () => {
  const json = developer.data.toJSON() as { options: Array<{ name: string; description: string }> };
  assert.ok(json.options.some(o => o.name === "automod-stats"));
  const stranger = "123";
  assert.ok(!BOT_OWNER_IDS.has(stranger));
  let replied: { content?: string } | null = null;
  let deferred = false;
  const interaction = {
    user: { id: stranger },
    options: { getSubcommand: () => "automod-stats" },
    reply: async (o: { content?: string }) => { replied = o; },
    deferReply: async () => { deferred = true; },
  };
  await developer.execute(interaction as never);
  assert.match(replied!.content!, /do not have permission/);
  assert.equal(deferred, false, "nothing was read for a non-owner");
});

function fakeClient(guilds: Array<{ id: string; name: string; manage: boolean }>): Client {
  const cache = new Map(guilds.map(g => [g.id, {
    id: g.id, name: g.name,
    members: { me: { permissions: { has: (bit: bigint) => bit === PermissionFlagsBits.ManageGuild && g.manage } } },
  }]));
  return { user: { id: BOT_ID }, guilds: { cache } } as unknown as Client;
}

test("automod-stats counts enabled rules Thalor created, per server, and the badge progress", async () => {
  const mine = (id: string, enabled = true) => ({ ...humanRule(id, "Thalor: x", 1), creator_id: BOT_ID, enabled });
  const apis: Record<string, ReturnType<typeof fakeApi>> = {
    "1": fakeApi([mine("11"), mine("12"), mine("13", false), humanRule("14", "theirs", 3)]),
    "3": fakeApi(),
  };
  apis["3"].failList = new (await import("../src/services/discordAutomod/sync")).RuleApiError("rate_limited", "slow");
  const client = fakeClient([{ id: "1", name: "One", manage: true }, { id: "2", name: "Two", manage: false }, { id: "3", name: "Three", manage: true }]);
  const rows = await countAegisRules(client, id => apis[id]);
  assert.deepEqual(rows.map(r => [r.guildId, r.count]), [["1", 2], ["2", null], ["3", null]]);
  assert.equal(rows[1].note, "no Manage Server");
  const s = summarizeCounts(rows);
  assert.deepEqual([s.total, s.servers, s.unreadable], [2, 1, 2]);
  assert.match(s.progress, new RegExp(`^2/${BADGE_TARGET}: 98 more`));
  assert.match(summarizeCounts([{ guildId: "1", name: "x", count: 100 }]).progress, /enough for Discord's AutoMod badge/);
  assert.match(statsLines(rows)[0], /`1` \*\*One\*\*: 2/);
});

const ctx = { guild: { id: GUILD_A, name: "Alpha" }, viewer: { userId: USER, username: "u", csrf: "tok" } } as unknown as GuildContext;

test("dashboard card: permission help, set up, and the active state with Sync and a confirmed Remove", () => {
  const base = { botCanManage: true, active: false, ruleCount: 0, kinds: [], lastSyncAt: null, lastError: null };
  const needs = discordAutomodCard(ctx, { ...base, botCanManage: false });
  assert.match(needs, /Needs Manage Server/);
  assert.match(needs, /Server Settings → Roles/);
  assert.doesNotMatch(needs, /<form/);
  const fresh = discordAutomodCard(ctx, base);
  assert.match(fresh, /keep blocking messages even when Thalor is offline/);
  assert.match(fresh, /action="\/dashboard\/800000000000000001\/settings\/automod\/discord\/setup"/);
  assert.doesNotMatch(fresh, /discord\/sync|discord\/remove/);
  const on = discordAutomodCard(ctx, { ...base, active: true, ruleCount: 5, kinds: ["Suspected spam"], lastSyncAt: new Date(0) });
  assert.match(on, /5 rules active/);
  assert.match(on, /discord\/sync/);
  assert.match(on, /<input type="checkbox" name="confirm" value="yes" required>/);
  for (const html of [needs, fresh, on]) {
    assert.doesNotMatch(html, /<script|style=|onclick=/i);
    if (html.includes("<form")) assert.equal((html.match(/<form/g) ?? []).length, (html.match(/name="_csrf"/g) ?? []).length, "every form has a CSRF field");
  }
  assert.equal(discordAutomodCard(ctx, null), "");
  assert.match(discordAutomodHint(ctx), /settings\/automod#discord-automod/);
});

let h: Harness;
before(async () => { h = await startHarness(); });
after(async () => { await h.close(); });

test("dashboard routes: the Automod page shows the card; Remove needs the tick box; unknown actions are 404", async () => {
  const s = await h.session(USER);
  const page = await fetch(`${h.base}/dashboard/${GUILD_A}/settings/automod`, { headers: { Cookie: s.cookie } });
  assert.equal(page.status, 200);
  assert.match(await page.text(), /id="discord-automod"/);

  const before = h.calls.length;
  const unconfirmed = await fetch(`${h.base}/dashboard/${GUILD_A}/settings/automod/discord/remove`, form({ _csrf: s.csrf }, s.cookie));
  assert.equal(unconfirmed.status, 400);
  assert.match(await unconfirmed.text(), /Nothing was removed/);
  assert.ok(!h.calls.slice(before).some(c => c.path === "native.run"), "no run without the tick box");

  const sync = await fetch(`${h.base}/dashboard/${GUILD_A}/settings/automod/discord/sync`, form({ _csrf: s.csrf }, s.cookie));
  assert.equal(sync.status, 200);
  assert.match(await sync.text(), /Discord AutoMod rules synced/);
  const run = h.calls.slice(before).find(c => c.path === "native.run")!;
  assert.deepEqual(run.args.slice(0, 2), [GUILD_A, "sync"]);

  const unknown = await fetch(`${h.base}/dashboard/${GUILD_A}/settings/automod/discord/nuke`, form({ _csrf: s.csrf }, s.cookie));
  assert.equal(unknown.status, 404);
});
