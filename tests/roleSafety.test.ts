/** Roles handed out by clicking or joining must never carry staff permissions. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PermissionFlagsBits, type Guild, type GuildMember } from "discord.js";
import { dangerousRolePermissions, dangerousRoleProblem, permissionBits } from "../src/services/roleSafety";
import { RolePanelModel } from "../src/database/mongo";
import { applyRolePanelPick } from "../src/services/rolePanelService";
import { assignWelcomeRole } from "../src/services/memberGreetings";
import {
  ROLE_STAFF_PERMISSIONS_ERROR,
  parseVerification,
  parseVerificationPanel,
  parseWelcome,
  type ValidationContext,
} from "../src/web/dashboard/validation";

const CH = "111111111111111111";
const SAFE = "333333333333333331";
const RISKY = "333333333333333332";
const ADMIN = PermissionFlagsBits.Administrator;

test("permissionBits reads a bitfield, an API string, bigint and nothing", () => {
  assert.equal(permissionBits({ bitfield: ADMIN }), ADMIN);
  assert.equal(permissionBits(String(ADMIN)), ADMIN);
  assert.equal(permissionBits(ADMIN), ADMIN);
  assert.equal(permissionBits(undefined), 0n);
  assert.equal(permissionBits("not a number"), 0n);
});

test("dangerousRoleProblem names the staff permissions and passes cosmetic roles", () => {
  assert.deepEqual(dangerousRolePermissions({ permissions: { bitfield: PermissionFlagsBits.BanMembers } }), ["Ban Members"]);
  const msg = dangerousRoleProblem({ id: RISKY, permissions: { bitfield: ADMIN | PermissionFlagsBits.ManageRoles } }, "on a role panel");
  assert.match(msg ?? "", /Administrator/);
  assert.match(msg ?? "", /on a role panel/);
  assert.equal(dangerousRoleProblem({ id: SAFE, permissions: { bitfield: PermissionFlagsBits.SendMessages } }, "here"), null);
});

function ctx(): ValidationContext {
  return {
    textChannelIds: new Set([CH]),
    roles: new Map([
      [SAFE, { assignable: true, aboveViewer: false, dangerous: false }],
      [RISKY, { assignable: true, aboveViewer: false, dangerous: true }],
    ]),
  };
}

test("dashboard rejects a newly picked welcome or verified role with staff permissions", () => {
  const welcome = parseWelcome({ welcomeEnabled: "on", welcomeChannelId: CH, welcomeMessage: "hi", welcomeRoleId: RISKY }, ctx());
  assert.equal(welcome.ok, false);
  if (!welcome.ok) assert.equal(welcome.errors.welcomeRoleId, ROLE_STAFF_PERMISSIONS_ERROR);
  const verify = parseVerification({ verifiedRoleId: RISKY, type: "button" }, ctx());
  assert.equal(verify.ok, false);
  const panel = parseVerificationPanel({ channelId: CH, verifiedRoleId: RISKY, type: "button" }, ctx());
  assert.equal(panel.ok, false);
  assert.equal(parseWelcome({ welcomeEnabled: "on", welcomeChannelId: CH, welcomeMessage: "hi", welcomeRoleId: SAFE }, ctx()).ok, true);
  // A role saved before this check can be kept while other settings change; granting still refuses it.
  assert.equal(parseWelcome({ welcomeEnabled: "on", welcomeChannelId: CH, welcomeMessage: "hi", welcomeRoleId: RISKY }, ctx(), { welcomeRoleId: RISKY }).ok, true);
});

function fakeRole(id: string, bits: bigint) {
  return { id, name: id === RISKY ? "Risky" : "Safe", managed: false, editable: true, permissions: { bitfield: bits } };
}

function fakeGuild(roles: ReturnType<typeof fakeRole>[]) {
  const map = new Map(roles.map(r => [r.id, r]));
  return { id: "222222222222222222", roles: { cache: map, fetch: async (id: string) => map.get(id) ?? null } };
}

function fakeMember(guild: ReturnType<typeof fakeGuild>, held: string[]) {
  const added: unknown[] = [];
  const removed: unknown[] = [];
  const member = {
    id: "444444444444444444",
    guild,
    user: { tag: "member#0001" },
    roles: {
      cache: new Map(held.map(id => [id, guild.roles.cache.get(id)])),
      add: async (r: unknown) => { added.push(r); },
      remove: async (r: unknown) => { removed.push(r); },
    },
  };
  return { member, added, removed };
}

test("a role panel click never grants a role that gained staff permissions, but can still remove it", async (t) => {
  const panel = { id: "p1", guildId: "222222222222222222", messageId: "m1", mode: "toggle", requiredRoleId: null, roles: [{ roleId: RISKY }, { roleId: SAFE }] };
  t.mock.method(RolePanelModel, "findOne", () => ({ lean: async () => panel }) as never);
  const guild = fakeGuild([fakeRole(RISKY, ADMIN), fakeRole(SAFE, 0n)]);

  const fresh = fakeMember(guild, []);
  await assert.rejects(
    applyRolePanelPick(guild as unknown as Guild, fresh.member as unknown as GuildMember, "p1", "m1", [RISKY]),
    /staff permissions/,
  );
  assert.equal(fresh.added.length, 0);

  const holder = fakeMember(guild, [RISKY]);
  const res = await applyRolePanelPick(guild as unknown as Guild, holder.member as unknown as GuildMember, "p1", "m1", [RISKY]);
  assert.deepEqual(res.removed, ["Risky"]);

  const safe = await applyRolePanelPick(guild as unknown as Guild, fakeMember(guild, []).member as unknown as GuildMember, "p1", "m1", [SAFE]);
  assert.deepEqual(safe.added, ["Safe"]);
});

test("the welcome auto-role is skipped when it carries staff permissions", async () => {
  const guild = fakeGuild([fakeRole(RISKY, ADMIN), fakeRole(SAFE, 0n)]);
  const risky = fakeMember(guild, []);
  await assignWelcomeRole(risky.member as unknown as GuildMember, RISKY);
  assert.equal(risky.added.length, 0);
  const safe = fakeMember(guild, []);
  await assignWelcomeRole(safe.member as unknown as GuildMember, SAFE);
  assert.equal(safe.added.length, 1);
});
