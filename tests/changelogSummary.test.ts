import { test } from "node:test";
import assert from "node:assert/strict";
import { parseChangelog, getChangelog, getDashboardChangelog, changelogJson, releaseCounts } from "../src/web/changelog";

const MD = `# Changelog

## [2.0.0] - 2026-01-02

### In short

- Bans are **faster**.
- New \`/ping\`.
- Fewer bugs.

Technical paragraph.

### Added
- One thing.

### Fixed
- Another thing.
`;

test("In short becomes release.summary, not a section, and the paragraph after it stays a note", () => {
  const r = parseChangelog(MD).releases[0];
  assert.deepEqual(r.summary, ["Bans are <strong>faster</strong>.", 'New <code class="inline">/ping</code>.', "Fewer bugs."]);
  assert.deepEqual(r.sections.map(s => s.title), ["Added", "Fixed"]);
  assert.deepEqual(r.notes, ["Technical paragraph."]);
  assert.equal(releaseCounts(r).total, 2, "summary lines are not counted as changes");
});

test("every bot and dashboard release has 3 to 8 short, plain In short lines", () => {
  for (const log of [getChangelog(), getDashboardChangelog()]) {
    for (const r of log.releases) {
      assert.ok(r.summary.length >= 3 && r.summary.length <= 8, `${r.version}: ${r.summary.length} lines`);
      for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, `${r.version}: "${line}" is short`);
    }
  }
});

test("the JSON feed carries the plain summary", () => {
  const json = changelogJson("https://example.test");
  const first = json.bot[0] as { summary: string[] };
  assert.ok(Array.isArray(first.summary) && first.summary.length >= 3);
  assert.doesNotMatch(first.summary.join(" "), /<[a-z]/);
});
