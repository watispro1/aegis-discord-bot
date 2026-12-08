/**
 * The "missing permissions" helper (3.16.0): what Thalor lacks, whether the
 * role or a channel override is the cause, and the exact steps an admin
 * follows. Also the shared moderation embed colours and footers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { PermissionFlagsBits, PermissionsBitField } from "discord.js";
import { CHANNEL_SCOPED, missingPermissionSteps, permissionGaps } from "../src/permissions/missingPermissions";
import { executeCommand } from "../src/commands/executor";
import { guildInviteLink } from "../src/config/links";
import { COLORS, actionColor, caseFooter, confirmFooter, noticeFooter } from "../src/utils/embedStyle";
import { caseColor } from "../src/commands/moderation/lib/caseLookup";
import type { Command } from "../src/types/discord";

const bits = (...flags: bigint[]) => new PermissionsBitField(flags.reduce((a, b) => a | b, 0n));
const GUILD = "700000000000000001";
const CHANNEL = "710000000000000001";

test("a permission the role lacks is a role gap; one an override removes is a channel gap", () => {
  const role = bits(PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks);
  const channel = bits(PermissionFlagsBits.SendMessages);
  const gaps = permissionGaps([PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.ManageRoles], role, channel);
  assert.deepEqual(gaps, [
    { flag: "EmbedLinks", name: "Embed Links", scope: "channel" },
    { flag: "ManageRoles", name: "Manage Roles", scope: "role" },
  ]);
});

test("server-wide permissions ignore channel overrides; Administrator covers everything", () => {
  const role = bits(PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers);
  // A "Manage Permissions" override in this channel must not block role changes or bans.
  const channel = bits(PermissionFlagsBits.SendMessages);
  assert.deepEqual(permissionGaps([PermissionFlagsBits.ManageRoles, PermissionFlagsBits.BanMembers], role, channel), []);
  assert.ok(!CHANNEL_SCOPED.has("ManageRoles") && !CHANNEL_SCOPED.has("BanMembers"));
  assert.deepEqual(permissionGaps([PermissionFlagsBits.EmbedLinks], bits(PermissionFlagsBits.Administrator), bits()), []);
});

test("unknown role permissions fall back to the channel's; nothing known means everything is missing", () => {
  assert.deepEqual(permissionGaps([PermissionFlagsBits.EmbedLinks], null, bits(PermissionFlagsBits.EmbedLinks)), []);
  assert.equal(permissionGaps([PermissionFlagsBits.EmbedLinks], null, bits())[0].scope, "role");
  assert.equal(permissionGaps([PermissionFlagsBits.KickMembers], null, null).length, 1);
});

test("a channel override that grants what the role lacks is enough for in-channel work", () => {
  // Locked-down servers often leave Send Messages off the role and allow it per channel.
  const role = bits(PermissionFlagsBits.ViewChannel);
  const channel = bits(PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks);
  assert.deepEqual(permissionGaps([PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks], role, channel), []);
  // Missing in both places is still the role's to fix.
  assert.deepEqual(permissionGaps([PermissionFlagsBits.AttachFiles], role, channel), [{ flag: "AttachFiles", name: "Attach Files", scope: "role" }]);
});

test("the steps name the role, the channel and the invite, and nothing when nothing is missing", () => {
  assert.equal(missingPermissionSteps([]), "");
  const text = missingPermissionSteps(
    [{ flag: "ManageRoles", name: "Manage Roles", scope: "role" }, { flag: "EmbedLinks", name: "Embed Links", scope: "channel" }],
    { roleName: "AegisDeno", channel: `<#${CHANNEL}>`, inviteUrl: "https://example.com/invite?guild_id=1" },
  );
  assert.match(text, /Give the \*\*AegisDeno\*\* role \*\*Manage Roles\*\* in Server Settings → Roles\./);
  assert.match(text, new RegExp(`In <#${CHANNEL}>, open Edit Channel → Permissions and allow \\*\\*Embed Links\\*\\* for Thalor \\(an override there denies it\\)`));
  assert.match(text, /open the invite again and approve it: https:\/\/example\.com\/invite\?guild_id=1/);
  assert.match(text, /\/diagnostics/);
  // A channel-only gap does not send people to the invite, which cannot fix an override.
  assert.doesNotMatch(missingPermissionSteps([{ flag: "EmbedLinks", name: "Embed Links", scope: "channel" }], { inviteUrl: "https://x" }), /invite/);
  assert.match(missingPermissionSteps([{ flag: "KickMembers", name: "Kick Members", scope: "role" }]), /the \*\*Thalor\*\* role/);
});

test("guildInviteLink preselects the server and ignores a bad id", () => {
  const prev = process.env.BOT_INVITE_URL;
  try {
    delete process.env.BOT_INVITE_URL;
    assert.match(guildInviteLink(GUILD), new RegExp(`/invite\\?guild_id=${GUILD}$`));
    assert.doesNotMatch(guildInviteLink("../evil"), /guild_id/);
    process.env.BOT_INVITE_URL = "https://discord.com/oauth2/authorize?client_id=1&permissions=8";
    const url = new URL(guildInviteLink(GUILD));
    assert.equal(url.searchParams.get("guild_id"), GUILD);
    assert.equal(url.searchParams.get("disable_guild_select"), "true");
    // The scope keeps Discord's %20 encoding, and discordapp.com links are preselected too.
    process.env.BOT_INVITE_URL = "https://discordapp.com/oauth2/authorize?client_id=1&scope=bot%20applications.commands";
    const legacy = guildInviteLink(GUILD);
    assert.match(legacy, /scope=bot%20applications\.commands/);
    assert.match(legacy, /disable_guild_select=true/);
  } finally {
    if (prev === undefined) delete process.env.BOT_INVITE_URL; else process.env.BOT_INVITE_URL = prev;
  }
});

let user = 0;
function fakeInteraction(role: bigint | null, channel: bigint | null) {
  const replies: Array<{ content?: string }> = [];
  const interaction = {
    commandName: "probe",
    user: { id: String(810000000000000000n + BigInt(++user)), tag: "m#0" },
    guildId: GUILD,
    channelId: CHANNEL,
    guild: { members: { me: role === null ? null : { permissions: new PermissionsBitField(role), roles: { botRole: { name: "AegisDeno" } } } } },
    appPermissions: channel === null ? null : new PermissionsBitField(channel),
    inGuild: () => true,
    isContextMenuCommand: () => false,
    memberPermissions: new PermissionsBitField(PermissionFlagsBits.Administrator),
    options: { getString: () => null },
    replied: false, deferred: false,
    reply: async (p: { content?: string }) => { replies.push(p); return {}; },
    editReply: async () => ({}), followUp: async () => ({}),
  };
  return { interaction: interaction as never, replies };
}

function probe(): { cmd: Command; ran: () => number } {
  let runs = 0;
  const cmd = {
    data: { name: "probe" },
    botPermissions: [PermissionFlagsBits.EmbedLinks],
    execute: async () => { runs++; },
  } as unknown as Command;
  return { cmd, ran: () => runs };
}

test("executor: a channel override that removes Embed Links stops the command with the exact fix (was let through)", async () => {
  const { cmd, ran } = probe();
  const { interaction, replies } = fakeInteraction(PermissionFlagsBits.EmbedLinks | PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessages);
  await executeCommand(cmd, interaction);
  assert.equal(ran(), 0, "the command did not run");
  assert.equal(replies.length, 1);
  assert.match(replies[0].content ?? "", new RegExp(`In <#${CHANNEL}>, open Edit Channel → Permissions and allow \\*\\*Embed Links\\*\\*`));
  assert.doesNotMatch(replies[0].content ?? "", /invite again/);
});

test("executor: a role gap names Thalor's role and links the invite for this server", async () => {
  const { cmd } = probe();
  const { interaction, replies } = fakeInteraction(PermissionFlagsBits.SendMessages, PermissionFlagsBits.SendMessages);
  await executeCommand(cmd, interaction);
  const text = replies[0].content ?? "";
  assert.match(text, /Give the \*\*AegisDeno\*\* role \*\*Embed Links\*\*/);
  assert.match(text, new RegExp(`guild_id=${GUILD}`));
});

test("executor: with every permission in place the command runs", async () => {
  const { cmd, ran } = probe();
  const { interaction, replies } = fakeInteraction(PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.EmbedLinks);
  await executeCommand(cmd, interaction);
  assert.equal(ran(), 1);
  assert.equal(replies.length, 0);
});

test("moderation embeds share one colour per action and an Thalor footer", () => {
  assert.equal(actionColor("ban"), COLORS.danger);
  assert.equal(actionColor("softban"), COLORS.caution, "softban matches the /softban confirmation, not a ban");
  assert.equal(actionColor("kick"), COLORS.caution);
  assert.equal(actionColor("timeout"), COLORS.warn);
  assert.equal(actionColor("unban"), COLORS.ok);
  assert.equal(actionColor("ban", true), COLORS.revoked);
  assert.equal(caseColor("softban"), actionColor("softban"), "/case uses the same colours");
  assert.deepEqual(caseFooter("65a1b2c3d4e5f60718293a4b"), { text: "Thalor · Case 65a1b2c3d4e5f60718293a4b" });
  assert.deepEqual(caseFooter(null), { text: "Thalor" });
  assert.deepEqual(caseFooter("12", "Warning"), { text: "Thalor · Warning 12" });
  assert.match(confirmFooter().text, /^Thalor · This confirmation expires in 30 seconds$/);
  assert.match(noticeFooter().text, /^Thalor · /);
});

test("join welcome: three setup steps, a timestamp, and a warning listing what the role lacks", async () => {
  const { buildJoinWelcome, missingInvitePermissions, JOIN_SETUP_STEPS } = await import("../src/services/entryPoint");
  const { loadCommands } = await import("../src/commands/loader");
  const { botPermissionBitfield } = await import("../src/web/catalogPermissions");
  await loadCommands();
  const clean = buildJoinWelcome().embeds[0].toJSON();
  assert.equal(clean.color, COLORS.brand);
  assert.ok(clean.timestamp, "has a timestamp");
  assert.deepEqual(clean.fields?.map(f => f.name), JOIN_SETUP_STEPS.map(s => s.name));
  for (const f of JOIN_SETUP_STEPS) assert.ok(f.value.length <= 1024);

  const all = new PermissionsBitField(botPermissionBitfield());
  assert.deepEqual(missingInvitePermissions({ permissions: all }), []);
  const noManage = new PermissionsBitField(botPermissionBitfield() & ~PermissionFlagsBits.ManageGuild);
  assert.deepEqual(missingInvitePermissions({ permissions: noManage }), ["Manage Server"]);
  assert.deepEqual(missingInvitePermissions({}), [], "unknown permissions show no warning");

  const warned = buildJoinWelcome({ missing: ["Manage Server"] }).embeds[0].toJSON();
  assert.equal(warned.color, COLORS.warn);
  assert.match(warned.fields!.at(-1)!.value, /missing \*\*Manage Server\*\*/);
});
