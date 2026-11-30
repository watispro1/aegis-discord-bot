/** The newest releases: bot 3.17.0 and dashboard 2.3.0 (dashboard revamp, Manage Server on the invite), then 3.16.0 / 2.2.0 and 3.15.2 / 2.1.2. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChangelog, readChangelogFile } from "../src/web/changelog";
import { DASHBOARD_VERSION, VERSION } from "../src/version";

const bot = parseChangelog(readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8")).releases;
const dash = readChangelogFile(join(__dirname, "..", "DASHBOARD_CHANGELOG.md")).releases;
const botRelease = (v: string) => bot.find((r) => r.version === v)!;
const dashRelease = (v: string) => dash.find((r) => r.version === v)!;

test("3.17.0: newest bot release, dated, short In short lines, names the new invite integer", () => {
  assert.equal(bot[0].version, "3.17.0");
  assert.equal(bot[0].date, "2026-11-30");
  assert.equal(VERSION, "3.17.0");
  assert.equal(bot[1].version, "3.16.0", "the release before it is 3.16.0");
  assert.ok(bot[0].notes.join(" ").includes("2.3.0"), "names the dashboard release");
  const notes = bot[0].notes.join(" ");
  assert.ok(notes.includes("1460691659830") && notes.includes("1460691659798"), "gives the old and new invite integers");
  assert.ok(bot[0].summary.length >= 3 && bot[0].summary.length <= 8);
  for (const line of bot[0].summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const summary = bot[0].summary.join(" ");
  for (const needle of ["dashboard revamp", "Manage Server", "exactly what to grant"]) assert.ok(summary.includes(needle), `In short mentions ${needle}`);
  const text = [...bot[0].summary, ...bot[0].sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["missingPermissions.ts", "guildInviteLink", "actionColor", "OPTIONAL_BOT_PERMISSIONS", "channel override"]) assert.ok(text.includes(needle), `3.17.0 mentions ${needle}`);
  assert.deepEqual(bot[0].sections.map((s) => s.title), ["Added", "Changed", "Fixed"]);
});

test("dashboard 2.3.0: newest dashboard release, grouped sidebar and health tiles", () => {
  assert.equal(dash[0].version, "2.3.0");
  assert.equal(dash[0].date, "2026-11-30");
  assert.equal(DASHBOARD_VERSION, "2.3.0");
  assert.equal(dash[1].version, "2.2.0");
  assert.ok(dash[0].notes.join(" ").includes("3.17.0"), "names the bot release");
  assert.ok(dash[0].summary.length >= 3 && dash[0].summary.length <= 8);
  for (const line of dash[0].summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...dash[0].summary, ...dash[0].sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Premium (Alpha)", "bot permissions", "setup progress", "Discord AutoMod", "skeleton", "phones", "counted a problem twice"]) assert.ok(text.includes(needle), `2.3.0 mentions ${needle}`);
});

test("3.16.0 keeps its notes: one step up from 3.15.x, short In short lines", () => {
  const r = botRelease("3.16.0");
  assert.equal(r.date, "2026-11-30");
  assert.equal(bot[bot.indexOf(r) + 1].version.startsWith("3.15."), true, "the release before it is 3.15.x");
  assert.ok(r.notes.join(" ").includes("2.2.0"), "names the dashboard release");
  assert.ok(r.notes.join(" ").includes("1460691659798"), "says the invite integer is unchanged");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const summary = r.summary.join(" ");
  for (const needle of ["quality-of-life", "/automod discord setup", "offline", "Alpha"]) assert.ok(summary.includes(needle), `In short mentions ${needle}`);
  const text = [...r.summary, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Manage Server", "automod-stats", "/preset apply", "premium-grant", "premium-revoke", "PREMIUM_STAGE", "support server", "autoSync", "leaves a server"]) {
    assert.ok(text.includes(needle), `3.16.0 mentions ${needle}`);
  }
  assert.ok(r.sections.some((s) => s.title === "Fixed"), "lists the fixes");
});

test("dashboard 2.2.0 keeps its notes: Discord AutoMod card and Premium Alpha", () => {
  const d0 = dashRelease("2.2.0");
  assert.equal(d0.date, "2026-11-30");
  assert.ok(d0.notes.join(" ").includes("3.16.0"), "names the bot release");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...d0.summary, ...d0.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Discord AutoMod", "Set up, Sync and Remove", "CSRF", "Alpha", "Set up Premium", "alpha access"]) assert.ok(text.includes(needle), `2.2.0 mentions ${needle}`);
});

test("3.15.2 and dashboard 2.1.2 keep their notes", () => {
  const b = botRelease("3.15.2");
  assert.equal(b.date, "2026-11-29");
  assert.ok(b.notes.join(" ").includes("2.1.2"), "names the dashboard release");
  assert.deepEqual(b.sections.map((s) => s.title), ["Changed", "Removed"]);
  const text = b.sections.flatMap((s) => s.items).join(" ");
  for (const needle of ["server.md", "kyRXD5S89N", "BETA_THEMES", "aurora.ts", "theme-init.js"]) assert.ok(text.includes(needle), `3.15.2 mentions ${needle}`);
  const d = dashRelease("2.1.2");
  assert.ok(d.notes.join(" ").includes("3.15.2"), "names the bot release");
  const dtext = [...d.summary, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Aurora", "Glass", "Beta"]) assert.ok(dtext.includes(needle), `2.1.2 mentions ${needle}`);
});
