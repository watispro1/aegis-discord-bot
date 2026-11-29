/** Bot 3.15.2 and dashboard 2.1.2 (2026-11-29): Aurora removed, Glass back in beta, support server guide and invite. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChangelog, readChangelogFile } from "../src/web/changelog";
import { DASHBOARD_VERSION, VERSION } from "../src/version";

test("3.15.2: newest bot release, dated, names the dashboard release", () => {
  const bot = parseChangelog(readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8")).releases;
  assert.equal(bot[0].version, "3.15.2");
  assert.equal(bot[0].date, "2026-11-29");
  assert.equal(VERSION, "3.15.2");
  assert.ok(bot[0].notes.join(" ").includes("2.1.2"), "names the dashboard release");
  assert.deepEqual(bot[0].sections.map((s) => s.title), ["Changed", "Removed"]);
  const text = bot[0].sections.flatMap((s) => s.items).join(" ");
  for (const needle of ["server.md", "DkZUgm3q4F", "BETA_THEMES", "aurora.ts", "theme-init.js"]) assert.ok(text.includes(needle), `3.15.2 mentions ${needle}`);
});

test("dashboard 2.1.2: newest dashboard release, Aurora removed and Glass in beta", () => {
  const dash = readChangelogFile(join(__dirname, "..", "DASHBOARD_CHANGELOG.md")).releases;
  assert.equal(dash[0].version, "2.1.2");
  assert.equal(dash[0].date, "2026-11-29");
  assert.equal(DASHBOARD_VERSION, "2.1.2");
  assert.ok(dash[0].notes.join(" ").includes("3.15.2"), "names the bot release");
  const text = [...dash[0].summary, ...dash[0].sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Aurora", "Glass", "Beta"]) assert.ok(text.includes(needle), `2.1.2 mentions ${needle}`);
});
