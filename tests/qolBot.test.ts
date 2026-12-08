import { test } from "node:test";
import assert from "node:assert/strict";
import { escapeInline, formatNumber, plural, pluralWord, troubleshootingUrl, userWithId, whenText } from "../src/utils/format";
import { durationProblem, parseFriendlyDuration, parseWhen } from "../src/utils/duration";
import { compactWait, cooldownMessage } from "../src/commands/executor";
import { fitLogEmbed } from "../src/services/logFormat";
import { confirmationExpiredText } from "../src/utils/confirmation";
import { describeCommandError } from "../src/utils/errorReport";

test("plural and formatNumber count things the same way everywhere", () => {
  assert.equal(plural(1, "warning"), "1 warning");
  assert.equal(plural(0, "warning"), "0 warnings");
  assert.equal(plural(1200, "message"), "1,200 messages");
  assert.equal(plural(2, "entry"), "2 entries");
  assert.equal(plural(2, "day"), "2 days");
  assert.equal(plural(3, "match"), "3 matches");
  assert.equal(plural(2, "person", "people"), "2 people");
  assert.equal(pluralWord(1, "case"), "case");
  assert.equal(formatNumber(1234567), "1,234,567");
});

test("userWithId shows a copyable ID and escapes formatting in names", () => {
  assert.equal(userWithId({ id: "123", tag: "a_b" }), "a\\_b (<@123>) · `123`");
  assert.equal(userWithId(null, "9"), "<@9> · `9`");
  assert.equal(userWithId(null), "Unknown");
  assert.equal(escapeInline("**x**"), "\\*\\*x\\*\\*");
});

test("troubleshooting links point at the page's section anchors", () => {
  assert.match(troubleshootingUrl("hierarchy"), /\/troubleshooting#cat-hierarchy$/);
  assert.match(troubleshootingUrl("premium"), /#cat-premium$/);
  assert.match(troubleshootingUrl(), /\/troubleshooting$/);
  assert.equal(whenText(1_000_000), "<t:1000:f> (<t:1000:R>)");
});

test("parseFriendlyDuration takes decimals, trailing minutes and spelled-out phrases", () => {
  assert.equal(parseFriendlyDuration("1.5h"), 5400);
  assert.equal(parseFriendlyDuration("1h30"), 5400);
  assert.equal(parseFriendlyDuration("an hour"), 3600);
  assert.equal(parseFriendlyDuration("half an hour"), 1800);
  assert.equal(parseFriendlyDuration("in 2h"), 7200);
  assert.equal(parseFriendlyDuration("2h from now"), 7200);
  assert.equal(parseFriendlyDuration("tomorrow"), 86400);
  assert.equal(parseFriendlyDuration("1 month"), 30 * 86400);
  for (const bad of ["10", "30", "5 parsecs", "0m", "-5m", "1h extra"]) assert.equal(parseFriendlyDuration(bad), null, bad);
});

test("durationProblem says what was wrong and what to type", () => {
  assert.match(durationProblem("10"), /needs a unit.*`10m`/);
  assert.match(durationProblem("5 parsecs"), /`parsecs` isn't a unit/);
  assert.match(durationProblem("0m"), /more than zero/);
  assert.match(durationProblem(""), /Type a length/);
  assert.match(durationProblem("-5m"), /negative/);
});

test("parseWhen reads lengths, Discord timestamps and clock times with an explicit UTC offset", () => {
  const now = Date.UTC(2026, 11, 7, 17, 0); // 17:00 UTC
  assert.deepEqual(parseWhen("2h", now), { ok: true, seconds: 7200, absolute: false });
  assert.deepEqual(parseWhen("9am UTC", now), { ok: true, seconds: 16 * 3600, absolute: true }, "rolls to tomorrow");
  assert.deepEqual(parseWhen("tomorrow 9am utc", now), { ok: true, seconds: 16 * 3600, absolute: true });
  assert.deepEqual(parseWhen("18:30 UTC", now), { ok: true, seconds: 5400, absolute: true });
  assert.deepEqual(parseWhen("at 9:15pm utc-5", now), { ok: true, seconds: 9 * 3600 + 15 * 60, absolute: true });
  const ts = Math.floor(now / 1000) + 600;
  assert.deepEqual(parseWhen(`<t:${ts}:f>`, now), { ok: true, seconds: 600, absolute: true });
  const noZone = parseWhen("9am", now);
  assert.ok(!noZone.ok && /timezone/.test(noZone.error));
  const past = parseWhen("today 9am UTC", now);
  assert.ok(!past.ok && /already passed/.test(past.error));
  const old = parseWhen(`<t:${Math.floor(now / 1000) - 5}>`, now);
  assert.ok(!old.ok && /past/.test(old.error));
  const junk = parseWhen("soonish", now);
  assert.ok(!junk.ok && /soonish/.test(junk.error));
});

test("cooldown messages read as minutes and hours, not raw seconds", () => {
  assert.equal(compactWait(4), "4s");
  assert.equal(compactWait(125), "2m 5s");
  assert.equal(compactWait(3900), "1h 5m");
  assert.equal(compactWait(90_000), "1d 1h");
  assert.match(cooldownMessage("/work", 3900, 0), /\*\*1h 5m\*\*.*<t:3900:R>, at <t:3900:t>/);
  assert.match(cooldownMessage("/ping", 2, 0), /Please wait \*\*2s\*\* before using `\/ping` again \(<t:2:R>\)\./);
});

test("fitLogEmbed keeps a log entry inside Discord's limits so it is never dropped", () => {
  const e = fitLogEmbed({ title: "t".repeat(300), description: "d".repeat(5000), fields: Array.from({ length: 30 }, () => ({ name: "", value: "v".repeat(2000) })) });
  assert.equal(e.title!.length, 256);
  assert.ok(e.description!.length <= 4096);
  assert.equal(e.fields!.length, 25);
  assert.ok(e.fields!.every(f => f.value.length <= 1024 && f.name.length > 0));
  assert.equal(e.footer?.text, "Thalor");
  const size = e.title!.length + e.description!.length + e.footer!.text.length + e.fields!.reduce((n, f) => n + f.name.length + f.value.length, 0);
  assert.ok(size <= 6000 || e.description!.length === 200);
  assert.deepEqual(fitLogEmbed({ description: "x", footer: { text: "keep" } }).footer, { text: "keep" });
});

test("an expired confirmation says nothing changed and how to start over", () => {
  assert.equal(confirmationExpiredText("ban", 30_000), "⏱️ This confirmation expired after 30 seconds with no answer, so nothing was changed. Run `/ban` again when you're ready.");
  assert.match(confirmationExpiredText(null, 20_000), /20 seconds.*nothing was changed\.$/);
});

test("more Discord refusals are explained in plain words, with fix links", () => {
  assert.match(describeCommandError({ code: 50013 }, "/ban", "AE-AAAAAA").message, /troubleshooting#cat-hierarchy/);
  assert.match(describeCommandError({ code: 50083 }, "/x", "AE-AAAAAA").message, /archived/);
  assert.match(describeCommandError({ code: 30005 }, "/x", "AE-AAAAAA").message, /250/);
  assert.match(describeCommandError({ code: 50035 }, "/embed", "AE-AAAAAA").message, /too long/);
  assert.equal(describeCommandError({ code: 50035 }, "/x", "AE-AAAAAA").expected, true);
});

test("server log entries carry copyable IDs and readable channel types", async () => {
  const { channelTypeLabel, channelChanges, voiceEmbed, editLogEmbed, bulkDeleteEmbed } = await import("../src/services/logFormat");
  assert.equal(channelTypeLabel("GuildText"), "Text");
  assert.equal(channelTypeLabel("PublicThread"), "Public thread");
  assert.equal(channelTypeLabel("GuildAnnouncement"), "Announcement");
  assert.deepEqual(channelChanges({ id: "1", name: "a", type: "GuildText", rateLimitPerUser: 0 }, { id: "1", name: "a", type: "GuildText", rateLimitPerUser: 90 }), ["**Slowmode:** off → 1 minute 30 seconds"]);
  assert.equal(voiceEmbed("a", "5", { kind: "move", from: "1", to: "2" }, 0).footer?.text, "User ID: 5");
  assert.match(editLogEmbed({ authorTag: "a", authorId: "5", channelId: "1", url: "u", before: "x", after: "y", messageId: "77" }).footer!.text, /Message ID: 77/);
  assert.match(bulkDeleteEmbed({ channelId: "9", total: 1500, cached: 1500, authors: 2 }).description!, /1,500/);
});
