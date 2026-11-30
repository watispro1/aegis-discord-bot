/** The newest releases: bot 3.17.0 and dashboard 2.3.0 (Discord AutoMod), then 3.16.0 / 2.2.0 (Premium Alpha) and 3.15.2 / 2.1.2. */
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

test("3.17.0: newest bot release, dated, names the dashboard release, short In short lines", () => {
  assert.equal(bot[0].version, "3.17.0");
  assert.equal(bot[0].date, "2026-11-29");
  assert.equal(VERSION, "3.17.0");
  assert.ok(bot[0].notes.join(" ").includes("2.3.0"), "names the dashboard release");
  assert.ok(bot[0].notes.join(" ").includes("1460691659798"), "says the invite integer is unchanged");
  assert.ok(bot[0].summary.length >= 3 && bot[0].summary.length <= 8);
  for (const line of bot[0].summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...bot[0].summary, ...bot[0].sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["/automod discord setup", "Manage Server", "automod-stats", "offline", "/preset apply"]) assert.ok(text.includes(needle), `3.17.0 mentions ${needle}`);
});

test("dashboard 2.3.0: newest dashboard release, Discord AutoMod card", () => {
  assert.equal(dash[0].version, "2.3.0");
  assert.equal(dash[0].date, "2026-11-29");
  assert.equal(DASHBOARD_VERSION, "2.3.0");
  assert.ok(dash[0].notes.join(" ").includes("3.17.0"), "names the bot release");
  assert.ok(dash[0].summary.length >= 3 && dash[0].summary.length <= 8);
  for (const line of dash[0].summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...dash[0].summary, ...dash[0].sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Discord AutoMod", "Set up, Sync and Remove", "CSRF"]) assert.ok(text.includes(needle), `2.3.0 mentions ${needle}`);
});

test("3.16.0 and dashboard 2.2.0 keep their notes", () => {
  const b = botRelease("3.16.0");
  assert.equal(b.date, "2026-11-29");
  assert.ok(b.notes.join(" ").includes("2.2.0"), "names the dashboard release");
  const text = [...b.summary, ...b.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Alpha", "premium-grant", "premium-revoke", "PREMIUM_STAGE", "support server"]) assert.ok(text.includes(needle), `3.16.0 mentions ${needle}`);
  const d = dashRelease("2.2.0");
  assert.ok(d.notes.join(" ").includes("3.16.0"), "names the bot release");
  const dtext = [...d.summary, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Alpha", "Set up Premium", "alpha access"]) assert.ok(dtext.includes(needle), `2.2.0 mentions ${needle}`);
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
