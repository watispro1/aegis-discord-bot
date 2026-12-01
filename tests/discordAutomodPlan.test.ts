import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeAutomodConfig, type AutomodConfig } from "../src/services/automod";
import {
  ACTION, buildNativePlan, EVENT, INVITE_PATTERN, LIMITS, normalizeNativeSettings, RECOMMENDED_KINDS, RULE_PREFIX, toKeyword, TRIGGER,
  type GuildFacts, type NativeSettings,
} from "../src/services/discordAutomod/plan";
import { pickStaffRoles } from "../src/services/discordAutomod/discordApi";
import { describeRule } from "../src/services/discordAutomod/status";
import { PermissionFlagsBits } from "discord.js";

const GUILD = "100000000000000001";
const LOG = "200000000000000001";
const STAFF = "300000000000000001";

function config(patch: Partial<AutomodConfig> = {}): AutomodConfig {
  return normalizeAutomodConfig(GUILD, patch);
}
const facts = (over: Partial<GuildFacts> = {}): GuildFacts => ({ botCanTimeout: true, alertChannelId: LOG, staffRoleIds: [STAFF], ownInviteCodes: ["MyServer"], ...over });
const active = (over: Partial<NativeSettings> = {}): NativeSettings => ({ ...normalizeNativeSettings(null), active: true, ...over });

test("nothing is planned until the server set it up", () => {
  assert.deepEqual(buildNativePlan(config(), normalizeNativeSettings(null), facts()).rules, []);
});

test("recommended set: preset, spam, mention spam and invites; words only when there are words", () => {
  const plan = buildNativePlan(config(), active(), facts());
  assert.deepEqual(plan.rules.map(r => r.slot), ["presets", "spam", "mentions", "invites"]);
  assert.ok(plan.rules.every(r => r.body.name.startsWith(RULE_PREFIX)));
  assert.ok(plan.notes.some(n => /No blocked words/.test(n)));
  const withWords = buildNativePlan(config({ words: { enabled: true, action: "delete", list: ["badword", "scam link"] } }), active(), facts());
  assert.deepEqual(withWords.rules.map(r => r.slot), ["presets", "spam", "mentions", "invites", "words-1"]);
  assert.equal(RECOMMENDED_KINDS.profile, false, "member-name rule is opt-in");
});

test("preset rule uses all three Discord lists and blocks + alerts", () => {
  const preset = buildNativePlan(config(), active(), facts()).rules.find(r => r.slot === "presets")!;
  assert.equal(preset.body.trigger_type, TRIGGER.preset);
  assert.deepEqual(preset.body.trigger_metadata.presets, [1, 2, 3]);
  assert.deepEqual(preset.body.actions.map(a => a.type), [ACTION.block, ACTION.alert]);
  assert.equal(preset.body.actions[1].metadata?.channel_id, LOG);
});

test("blocked words become wildcard keywords; too long or '*' words are left out with a note", () => {
  assert.equal(toKeyword("Bad Word"), "*bad word*");
  assert.equal(toKeyword("a*b"), null);
  assert.equal(toKeyword("x".repeat(58))?.length, 60);
  assert.equal(toKeyword("x".repeat(59)), null);
  const plan = buildNativePlan(config({ words: { enabled: true, action: "delete", list: ["ok", "x".repeat(80)] } }), active(), facts());
  const words = plan.rules.find(r => r.slot === "words-1")!;
  assert.deepEqual(words.body.trigger_metadata.keyword_filter, ["*ok*"]);
  assert.ok(plan.notes.some(n => /1 blocked word\(s\) were left out/.test(n)));
});

test("a long word list splits across keyword rules and stops at Discord's six (invites uses one)", () => {
  const list = Array.from({ length: 7000 }, (_, i) => `word${i}`);
  // normalizeAutomodConfig keeps any list length; the dashboard caps it at 500, the planner must not rely on that.
  const plan = buildNativePlan({ ...config(), words: { enabled: true, action: "delete", list } }, active(), facts());
  const keyword = plan.rules.filter(r => r.body.trigger_type === TRIGGER.keyword);
  assert.equal(keyword.length, LIMITS.keywordRules);
  assert.deepEqual(keyword.map(r => r.slot), ["invites", "words-1", "words-2", "words-3", "words-4", "words-5"]);
  assert.ok(keyword.every(r => ((r.body.trigger_metadata.keyword_filter as string[]) ?? []).length <= LIMITS.keywords));
  assert.equal(keyword[1].body.name, "Aegis: Blocked words (1)");
  assert.ok(plan.notes.some(n => /Only 5000 blocked words fit/.test(n)));
  for (const type of [TRIGGER.spam, TRIGGER.preset, TRIGGER.mentionSpam]) {
    assert.equal(plan.rules.filter(r => r.body.trigger_type === type).length, 1);
  }
});

test("invite rule: one regex, the server's own codes and allowed codes in the allow list", () => {
  const plan = buildNativePlan(config({ invites: { enabled: true, action: "delete", allowedCodes: ["partner"] } }), active(), facts());
  const invites = plan.rules.find(r => r.slot === "invites")!;
  assert.deepEqual(invites.body.trigger_metadata.regex_patterns, [INVITE_PATTERN]);
  assert.ok(INVITE_PATTERN.length <= 260);
  assert.deepEqual(invites.body.trigger_metadata.allow_list, ["*discord.gg/myserver", "*/invite/myserver", "*discord.gg/partner", "*/invite/partner"]);
  const many = buildNativePlan(config(), active(), facts({ ownInviteCodes: Array.from({ length: 80 }, (_, i) => `code${i}`) }));
  assert.equal((many.rules.find(r => r.slot === "invites")!.body.trigger_metadata.allow_list as string[]).length, LIMITS.keywordAllowList);
});

test("mention spam keeps Aegis's limit, turns raid protection on and times out when the Aegis action is timeout", () => {
  const plan = buildNativePlan(config({ mentions: { enabled: true, action: "timeout", threshold: 7 }, timeoutMinutes: 10 }), active(), facts());
  const m = plan.rules.find(r => r.slot === "mentions")!;
  assert.equal(m.body.trigger_metadata.mention_total_limit, 7);
  assert.equal(m.body.trigger_metadata.mention_raid_protection_enabled, true);
  assert.deepEqual(m.body.actions.find(a => a.type === ACTION.timeout)?.metadata, { duration_seconds: 600 });
});

test("timeouts: capped at 28 days, never on spam or preset rules, dropped with a note without Moderate Members", () => {
  const cfg = config({ spam: { enabled: true, action: "timeout", maxMessages: 5, windowSeconds: 5 }, mentions: { enabled: true, action: "timeout", threshold: 5 }, timeoutMinutes: 10_080 });
  const plan = buildNativePlan({ ...cfg, timeoutMinutes: 100_000 }, active(), facts());
  assert.equal(plan.rules.find(r => r.slot === "mentions")!.body.actions.find(a => a.type === ACTION.timeout)?.metadata?.duration_seconds, LIMITS.timeoutSeconds);
  for (const slot of ["spam", "presets"]) assert.ok(!plan.rules.find(r => r.slot === slot)!.body.actions.some(a => a.type === ACTION.timeout), slot);
  const noMod = buildNativePlan(cfg, active(), facts({ botCanTimeout: false }));
  assert.ok(noMod.rules.every(r => !r.body.actions.some(a => a.type === ACTION.timeout)));
  assert.ok(noMod.notes.some(n => /Moderate Members/.test(n)));
});

test("no log channel: block only, with a note", () => {
  const plan = buildNativePlan(config(), active(), facts({ alertChannelId: null }));
  assert.ok(plan.rules.every(r => r.body.actions.every(a => a.type !== ACTION.alert)));
  assert.ok(plan.notes.some(n => /No log channel/.test(n)));
});

test("custom message is used and capped at 150 characters", () => {
  const settings = normalizeNativeSettings({ active: true, customMessage: "x".repeat(200) });
  assert.equal(settings.customMessage?.length, 150);
  const plan = buildNativePlan(config(), settings, facts());
  assert.equal(plan.rules[0].body.actions[0].metadata?.custom_message, "x".repeat(150));
});

test("exemptions: global + per-rule Aegis exemptions + staff roles, within Discord's 20 roles and 50 channels", () => {
  const roles = Array.from({ length: 25 }, (_, i) => `4000000000000000${String(i).padStart(2, "0")}`);
  const channels = Array.from({ length: 60 }, (_, i) => `5000000000000000${String(i).padStart(2, "0")}`);
  const cfg = { ...config({ spam: { enabled: true, action: "delete", maxMessages: 5, windowSeconds: 5, exemptRoleIds: ["600000000000000001"] } }), exemptRoleIds: roles, exemptChannelIds: channels };
  const plan = buildNativePlan(cfg, active(), facts());
  for (const r of plan.rules) {
    assert.ok(r.body.exempt_roles.length <= LIMITS.exemptRoles, r.slot);
    assert.ok(r.body.exempt_channels.length <= LIMITS.exemptChannels, r.slot);
  }
  const small = buildNativePlan(config({ spam: { enabled: true, action: "delete", maxMessages: 5, windowSeconds: 5, exemptRoleIds: ["600000000000000001"] } }), active(), facts());
  assert.deepEqual(small.rules.find(r => r.slot === "spam")!.body.exempt_roles, ["600000000000000001", STAFF]);
  assert.deepEqual(small.rules.find(r => r.slot === "mentions")!.body.exempt_roles, [STAFF]);
});

test("member-name rule is opt-in, runs on member updates, blocks interaction and has no channel exemptions", () => {
  const plan = buildNativePlan(config({ words: { enabled: true, action: "delete", list: ["slur"] } }), active({ kinds: { ...RECOMMENDED_KINDS, profile: true } }), facts());
  const p = plan.rules.find(r => r.slot === "profile")!;
  assert.equal(p.body.trigger_type, TRIGGER.memberProfile);
  assert.equal(p.body.event_type, EVENT.memberUpdate);
  assert.deepEqual(p.body.actions.map(a => a.type), [ACTION.blockInteraction, ACTION.alert]);
  assert.ok((p.body.trigger_metadata.keyword_filter as string[]).includes("*slur*"));
  assert.ok((p.body.trigger_metadata.keyword_filter as string[]).includes("*discord staff*"));
  assert.deepEqual(p.body.exempt_channels, []);
});

test("staff roles: ModMail role and moderator roles, not Administrator/Manage Server roles, bots or @everyone", () => {
  const P = PermissionFlagsBits;
  const roles = [
    { id: GUILD, managed: false, permissions: P.ManageMessages },
    { id: "1", managed: false, permissions: P.Administrator },
    { id: "2", managed: false, permissions: P.ManageGuild | P.BanMembers },
    { id: "3", managed: false, permissions: P.ModerateMembers },
    { id: "4", managed: true, permissions: P.KickMembers },
    { id: "5", managed: false, permissions: P.SendMessages },
  ];
  assert.deepEqual(pickStaffRoles(roles, GUILD, ["9", null, GUILD]), ["9", "3"]);
});

test("describeRule explains each kind in a short line", () => {
  const plan = buildNativePlan(config({ words: { enabled: true, action: "timeout", list: ["a1", "b2"] } }), active(), facts());
  const line = (slot: string) => describeRule(plan.rules.find(r => r.slot === slot)!.body);
  assert.match(line("words-1"), /2 keywords; blocks the message, alerts <#200000000000000001>, times out for 5 minutes · 1 exemption/);
  assert.match(line("mentions"), /more than 5 mentions and mention raids/);
  assert.match(line("presets"), /3 word lists/);
  assert.match(line("invites"), /1 pattern/);
});

test("exempt roles over Discord's 20: configured roles win over staff roles, and drops are reported once", () => {
  const roleId = (n: number) => `4000000000000000${String(n).padStart(2, "0")}`;
  const global = Array.from({ length: 18 }, (_, i) => roleId(i));
  const spamOwn = Array.from({ length: 5 }, (_, i) => roleId(50 + i));
  const cfg = config({ exemptRoleIds: global, spam: { ...config().spam, exemptRoleIds: spamOwn } });
  const plan = buildNativePlan(cfg, active(), facts({ staffRoleIds: [STAFF, "300000000000000002"] }));
  const spam = plan.rules.find(r => r.slot === "spam")!;
  assert.equal(spam.body.exempt_roles.length, LIMITS.exemptRoles);
  assert.deepEqual(spam.body.exempt_roles, [...global, ...spamOwn.slice(0, 2)]);
  const dropped = plan.notes.find(n => /not exempt there/.test(n))!;
  assert.match(dropped, /^Suspected spam: /);
  assert.ok(spamOwn.slice(2).every(id => dropped.includes(`<@&${id}>`)));
  assert.ok(!dropped.includes(`<@&${spamOwn[0]}>`));
  // Only the spam rule is over the cap, so only it loses the two staff roles.
  assert.deepEqual(plan.notes.filter(n => /staff role\(s\) were left out/.test(n)), [
    "Suspected spam: 2 staff role(s) were left out of Discord's 20-role exemption list to keep your configured exemptions.",
  ]);
  const preset = plan.rules.find(r => r.slot === "presets")!;
  assert.deepEqual(preset.body.exempt_roles, [...global, STAFF, "300000000000000002"]);
});

test("exemptions within the cap add no notes", () => {
  const plan = buildNativePlan(config({ exemptRoleIds: ["400000000000000001"] }), active(), facts());
  assert.ok(!plan.notes.some(n => /exempt|staff role/.test(n)));
});

test("the same dropped exemptions across several rules give one note naming each rule", () => {
  const global = Array.from({ length: 22 }, (_, i) => `4100000000000000${String(i).padStart(2, "0")}`);
  const plan = buildNativePlan(config({ exemptRoleIds: global }), active(), facts());
  const dropped = plan.notes.filter(n => /not exempt there/.test(n));
  assert.equal(dropped.length, 1);
  assert.match(dropped[0], /^Harmful language, Suspected spam, Mention spam and mention raids, Invite links to other servers: /);
  assert.ok(dropped[0].includes(`<@&${global[21]}>`));
});
