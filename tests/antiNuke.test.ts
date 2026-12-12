/**
 * Anti-nuke (4.5.0): the pure rules, the settings cache, the audit-log
 * handler and its response, with Discord and Mongo replaced by small fakes.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { AuditLogEvent, Collection, PermissionFlagsBits } from "discord.js";
import {
  ANTINUKE_LIMITS,
  ANTINUKE_OFF,
  NukeTracker,
  burstSummary,
  exemptReason,
  isDangerous,
  normalizeAntiNuke,
  nukeKindFor,
  planStrip,
  type AntiNukeSettings,
} from "../src/services/antiNukeLogic";
import {
  AntiNukeService,
  alertEmbed,
  antiNukeOnAuditEntry,
  respondToNuke,
  type AntiNukeStore,
} from "../src/services/antiNukeService";
import { AntiNukeConfigModel } from "../src/database/featureModels";
import { MONGO_GUILD_STORES } from "../src/services/guildData/registry";
import { botIntents } from "../src/bot/cacheOptions";
import { GatewayIntentBits } from "discord.js";

const G = "100000000000000001";
const OWNER = "200000000000000002";
const BOT = "300000000000000003";
const MOD = "400000000000000004";
const ROLE_ADMIN = "500000000000000005";
const ROLE_PLAIN = "500000000000000006";
const ROLE_HIGH = "500000000000000007";

const on = (extra: Partial<AntiNukeSettings> = {}): AntiNukeSettings =>
  normalizeAntiNuke({ ...ANTINUKE_OFF, enabled: true, ...extra });

// ── Pure rules ────────────────────────────────────────────────────────────

test("off by default: no settings, a new row and junk input all mean off", () => {
  assert.equal(normalizeAntiNuke(null).enabled, false);
  assert.equal(
    normalizeAntiNuke({ enabled: "yes" }).enabled,
    false,
    "only a real true turns it on",
  );
  assert.equal(new AntiNukeConfigModel({ guildId: G }).enabled, false);
  assert.equal(ANTINUKE_OFF.enabled, false);
});

test("settings are clamped, IDs checked and unknown actions replaced", () => {
  const s = normalizeAntiNuke({
    enabled: true,
    threshold: 999,
    windowSeconds: 1,
    action: "ban",
    timeoutMinutes: "abc",
    whitelistUsers: [MOD, MOD, "not-an-id", 12],
    whitelistRoles: Array.from({ length: 40 }, (_, i) => String(600000000000000000n + BigInt(i))),
  });
  assert.equal(s.threshold, ANTINUKE_LIMITS.threshold.max);
  assert.equal(s.windowSeconds, ANTINUKE_LIMITS.windowSeconds.min);
  assert.equal(s.action, "strip");
  assert.equal(s.timeoutMinutes, ANTINUKE_LIMITS.timeoutMinutes.default);
  assert.deepEqual(s.whitelistUsers, [MOD]);
  assert.equal(s.whitelistRoles.length, ANTINUKE_LIMITS.whitelist);
  assert.equal(normalizeAntiNuke({ action: "timeout" }).action, "timeout");
});

test("only channel deletes, role deletes, bans and kicks count", () => {
  assert.equal(nukeKindFor(AuditLogEvent.ChannelDelete), "channelDelete");
  assert.equal(nukeKindFor(AuditLogEvent.RoleDelete), "roleDelete");
  assert.equal(nukeKindFor(AuditLogEvent.MemberBanAdd), "ban");
  assert.equal(nukeKindFor(AuditLogEvent.MemberKick), "kick");
  assert.equal(nukeKindFor(AuditLogEvent.ChannelCreate), null);
  assert.equal(nukeKindFor(AuditLogEvent.MessageDelete), null);
});

test("the owner, Thalor and whitelisted members and roles are exempt", () => {
  const s = on({ whitelistUsers: [MOD], whitelistRoles: [ROLE_PLAIN] });
  const facts = (executorId: string, roleIds: string[] = []) => ({
    executorId,
    botUserId: BOT,
    ownerId: OWNER,
    roleIds,
  });
  assert.equal(exemptReason(facts(BOT), s), "Thalor itself");
  assert.equal(exemptReason(facts(OWNER), s), "the server owner");
  assert.equal(exemptReason(facts(MOD), s), "whitelisted member");
  assert.equal(exemptReason(facts("400000000000000009", [ROLE_PLAIN]), s), "whitelisted role");
  assert.equal(exemptReason(facts("400000000000000009", [ROLE_ADMIN]), s), null);
});

test("tracker: sliding window, one trigger per cooldown, bounded and forgettable", () => {
  const t = new NukeTracker(3, 60_000);
  assert.equal(t.record(G, MOD, "channelDelete", 0, 10_000).total, 1);
  assert.equal(t.record(G, MOD, "roleDelete", 5_000, 10_000).total, 2);
  const burst = t.record(G, MOD, "ban", 9_000, 10_000);
  assert.deepEqual(burst, { total: 3, byKind: { channelDelete: 1, roleDelete: 1, ban: 1 } });
  assert.equal(t.record(G, MOD, "ban", 30_000, 10_000).total, 1, "old actions leave the window");
  assert.equal(t.shouldTrigger(G, MOD, burst, 3, 9_000), true);
  assert.equal(
    t.shouldTrigger(G, MOD, burst, 3, 20_000),
    false,
    "already handled in this cooldown",
  );
  assert.equal(t.shouldTrigger(G, MOD, burst, 3, 70_000), true, "again after the cooldown");
  assert.equal(
    t.shouldTrigger(G, "400000000000000009", { total: 2, byKind: {} }, 3, 0),
    false,
    "below the threshold",
  );
  for (let i = 0; i < 5; i++) t.record(G, `40000000000000001${i}`, "kick", 0, 10_000);
  assert.ok(t.size <= 3, "bounded by maxKeys");
  t.forgetGuild(G);
  assert.equal(t.size, 0);
});

test("strip plan: dangerous roles below Thalor go, managed or higher ones are blocked", () => {
  assert.ok(isDangerous(PermissionFlagsBits.Administrator));
  assert.ok(isDangerous(PermissionFlagsBits.BanMembers | PermissionFlagsBits.SendMessages));
  assert.ok(!isDangerous(PermissionFlagsBits.SendMessages | PermissionFlagsBits.AttachFiles));
  const plan = planStrip(
    [
      {
        id: ROLE_ADMIN,
        permissions: PermissionFlagsBits.Administrator,
        managed: false,
        position: 5,
      },
      {
        id: ROLE_PLAIN,
        permissions: PermissionFlagsBits.SendMessages,
        managed: false,
        position: 4,
      },
      {
        id: ROLE_HIGH,
        permissions: PermissionFlagsBits.ManageChannels,
        managed: false,
        position: 20,
      },
      {
        id: "500000000000000008",
        permissions: PermissionFlagsBits.KickMembers,
        managed: true,
        position: 1,
      },
    ],
    10,
  );
  assert.deepEqual(plan, { strip: [ROLE_ADMIN], blocked: [ROLE_HIGH, "500000000000000008"] });
});

test("burst summary reads naturally", () => {
  assert.equal(
    burstSummary({ total: 4, byKind: { channelDelete: 3, ban: 1 } }),
    "3 channel deletes, 1 ban",
  );
});

// ── Settings service ─────────────────────────────────────────────────────

function memoryStore() {
  const saved = new Map<string, AntiNukeSettings>();
  let reads = 0;
  const store: AntiNukeStore = {
    async get(g) {
      reads++;
      return saved.get(g) ?? ANTINUKE_OFF;
    },
    async set(g, s) {
      saved.set(g, normalizeAntiNuke(s));
    },
  };
  return { store, saved, reads: () => reads };
}

test("service caches settings and drops the cache on save and on purge", async () => {
  const m = memoryStore();
  const svc = new AntiNukeService(m.store);
  assert.equal((await svc.settings(G)).enabled, false);
  await svc.settings(G);
  assert.equal(m.reads(), 1, "cached");
  await svc.save(G, on());
  assert.equal((await svc.settings(G)).enabled, true);
  assert.equal(m.reads(), 2);
  assert.equal(svc.forgetGuild(G), 0);
  await svc.settings(G);
  assert.equal(m.reads(), 3);
});

test("anti-nuke settings are deleted with a server's data and use a non-privileged intent", () => {
  assert.ok(MONGO_GUILD_STORES.some((s) => s.model === "AntiNukeConfig"));
  assert.ok(botIntents().includes(GatewayIntentBits.GuildModeration));
  assert.ok(!botIntents().includes(GatewayIntentBits.GuildPresences));
});

// ── Response and audit-log handler ───────────────────────────────────────

interface FakeOpts {
  canRoles?: boolean;
  canTimeout?: boolean;
  moderatable?: boolean;
  roles?: Array<{ id: string; perms: bigint; managed?: boolean; position: number }>;
  removeFails?: boolean;
}

function fakeMember(o: FakeOpts = {}) {
  const calls = { removed: [] as string[], timeout: 0 };
  const roles = new Collection<string, unknown>();
  for (const r of o.roles ?? [
    { id: ROLE_ADMIN, perms: PermissionFlagsBits.Administrator, position: 2 },
  ]) {
    roles.set(r.id, {
      id: r.id,
      permissions: { bitfield: r.perms },
      managed: r.managed ?? false,
      position: r.position,
    });
  }
  const me = {
    permissions: {
      has: (f: bigint) =>
        f === PermissionFlagsBits.ManageRoles
          ? (o.canRoles ?? true)
          : f === PermissionFlagsBits.ModerateMembers
            ? (o.canTimeout ?? true)
            : false,
    },
    roles: { highest: { position: 10 } },
  };
  const member = {
    id: MOD,
    moderatable: o.moderatable ?? true,
    guild: { members: { me } },
    roles: {
      cache: roles,
      remove: async (ids: string[]) => {
        if (o.removeFails) throw new Error("Missing Permissions");
        calls.removed.push(...ids);
      },
    },
    timeout: async (ms: number) => {
      calls.timeout = ms;
    },
  };
  return { member: member as never, calls };
}

test("strip response removes dangerous roles and only times out when some could not be removed", async () => {
  const a = fakeMember();
  const r = await respondToNuke(a.member, on());
  assert.deepEqual(r.stripped, [ROLE_ADMIN]);
  assert.equal(r.timedOut, false);
  assert.equal(a.calls.timeout, 0);

  const b = fakeMember({
    roles: [{ id: ROLE_HIGH, perms: PermissionFlagsBits.BanMembers, position: 50 }],
  });
  const r2 = await respondToNuke(b.member, on({ timeoutMinutes: 5 }));
  assert.deepEqual(r2.blocked, [ROLE_HIGH]);
  assert.equal(r2.timedOut, true, "falls back to a timeout");
  assert.equal(b.calls.timeout, 5 * 60_000);
});

test("timeout response, with the strip fallback and named problems", async () => {
  const a = fakeMember();
  const r = await respondToNuke(a.member, on({ action: "timeout" }));
  assert.equal(r.timedOut, true);
  assert.deepEqual(a.calls.removed, [], "no roles removed when the timeout worked");

  const b = fakeMember({ moderatable: false });
  const r2 = await respondToNuke(b.member, on({ action: "timeout" }));
  assert.equal(r2.timedOut, false);
  assert.deepEqual(r2.stripped, [ROLE_ADMIN], "falls back to removing roles");
  assert.match(r2.problems.join(" "), /does not let Thalor time this member out/);

  const c = fakeMember({ canRoles: false, canTimeout: false });
  const r3 = await respondToNuke(c.member, on());
  assert.match(r3.problems.join(" "), /Manage Roles/);
  assert.match(r3.problems.join(" "), /Moderate Members/);

  const d = fakeMember({ removeFails: true });
  const r4 = await respondToNuke(d.member, on());
  assert.match(r4.problems.join(" "), /removing roles failed \(Missing Permissions\)/);
});

test("alert says what happened and what to do next, without pinging", () => {
  const e = alertEmbed(MOD, { total: 3, byKind: { channelDelete: 3 } }, on(), {
    stripped: [ROLE_ADMIN],
    blocked: [],
    timedOut: false,
    problems: [],
  });
  assert.match(e.description!, /3 channel deletes\*\* within 10 seconds \(threshold 3\)/);
  assert.match(e.fields![0].value, new RegExp(`Removed 1 role\\(s\\): <@&${ROLE_ADMIN}>`));
  assert.match(e.fields![1].value, /\/antinuke status/);
  const gone = alertEmbed(MOD, { total: 3, byKind: { ban: 3 } }, on(), null);
  assert.match(gone.fields![0].value, /no longer in the server/);
});

function fakeGuild(member: unknown) {
  return {
    id: G,
    ownerId: OWNER,
    client: { user: { id: BOT } },
    members: { fetch: async () => member },
  } as never;
}

test("audit-log handler: nothing happens in a server that never turned it on", async () => {
  const svc = new AntiNukeService(memoryStore().store);
  let alerts = 0;
  for (let i = 0; i < 10; i++) {
    const hit = await antiNukeOnAuditEntry(
      { action: AuditLogEvent.ChannelDelete, executorId: MOD },
      fakeGuild(null),
      { now: i, service: svc, notify: async () => void alerts++ },
    );
    assert.equal(hit, false);
  }
  assert.equal(alerts, 0);
  assert.equal(svc.tracker.size, 0, "nothing is even counted");
});

test("audit-log handler: triggers once at the threshold, skips exempt accounts and other actions", async () => {
  const m = memoryStore();
  await m.store.set(G, on({ whitelistRoles: [ROLE_PLAIN] }));
  const svc = new AntiNukeService(m.store);
  const { member, calls } = fakeMember();
  const embeds: unknown[] = [];
  const notify = async (_c: unknown, _g: unknown, e: unknown) => void embeds.push(e);
  const run = (executorId: string | null, action: number, now: number, guild = fakeGuild(member)) =>
    antiNukeOnAuditEntry({ action, executorId }, guild, { now, service: svc, notify });

  assert.equal(await run(MOD, AuditLogEvent.ChannelDelete, 0), false);
  assert.equal(await run(MOD, AuditLogEvent.MessageDelete, 100), false, "ignored kind");
  assert.equal(await run(null, AuditLogEvent.ChannelDelete, 200), false, "no executor");
  assert.equal(await run(MOD, AuditLogEvent.RoleDelete, 1_000), false);
  assert.equal(await run(MOD, AuditLogEvent.MemberBanAdd, 2_000), true, "third within 10 s");
  assert.deepEqual(calls.removed, [ROLE_ADMIN]);
  assert.equal(await run(MOD, AuditLogEvent.MemberBanAdd, 3_000), false, "one response per burst");
  assert.equal(embeds.length, 1);

  for (const who of [OWNER, BOT])
    for (let i = 0; i < 5; i++) assert.equal(await run(who, AuditLogEvent.ChannelDelete, i), false);

  const { member: trusted } = fakeMember({
    roles: [{ id: ROLE_PLAIN, perms: PermissionFlagsBits.SendMessages, position: 1 }],
  });
  const other = "400000000000000009";
  for (let i = 0; i < 5; i++)
    assert.equal(
      await run(other, AuditLogEvent.MemberKick, i, fakeGuild(trusted)),
      false,
      "whitelisted role",
    );
  assert.equal(embeds.length, 1);
});

test("audit-log handler alerts even when the account already left", async () => {
  const m = memoryStore();
  await m.store.set(G, on({ threshold: 2 }));
  const svc = new AntiNukeService(m.store);
  const embeds: Array<{ fields?: Array<{ value: string }> }> = [];
  const notify = async (_c: unknown, _g: unknown, e: unknown) => void embeds.push(e as never);
  await antiNukeOnAuditEntry(
    { action: AuditLogEvent.ChannelDelete, executorId: MOD },
    fakeGuild(null),
    { now: 0, service: svc, notify },
  );
  assert.equal(
    await antiNukeOnAuditEntry(
      { action: AuditLogEvent.ChannelDelete, executorId: MOD },
      fakeGuild(null),
      { now: 1, service: svc, notify },
    ),
    true,
  );
  assert.match(embeds[0].fields![0].value, /no longer in the server/);
});
