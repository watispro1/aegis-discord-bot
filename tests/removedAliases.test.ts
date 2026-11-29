/** Removed deprecated aliases stay removed: not registered, not documented, not on the site. */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadCommands } from "../src/commands/loader";
import { buildCatalog, clearCatalogCache, getCommand } from "../src/web/catalog";
import { features as FEATURES } from "../src/web/content";
import { CURATED_EXAMPLES as COMMAND_EXAMPLES } from "../src/web/commandExamples";

const REMOVED = ["trustscore"];

before(async () => {
  await loadCommands();
});

test("removed aliases are not in the command catalog and /trust user still is", () => {
  clearCatalogCache();
  const names = buildCatalog().map(c => c.name);
  for (const name of REMOVED) {
    assert.ok(!names.includes(name), `/${name} is not registered`);
    assert.equal(getCommand(name), undefined);
  }
  assert.ok(names.includes("trust"));
});

test("removed aliases are gone from examples, feature cards, docs and guides", () => {
  for (const name of REMOVED) {
    assert.equal((COMMAND_EXAMPLES as Record<string, unknown>)[name], undefined);
    const usage = `/${name}`;
    for (const f of FEATURES) for (const [cmd] of f.commands ?? []) assert.ok(!cmd.startsWith(usage), `${f.id}: ${cmd}`);
    for (const file of ["README.md", "OPERATIONAL.md", "context.md", "src/web/pages/docs.ts"]) {
      assert.ok(!readFileSync(file, "utf8").includes(`${usage}\``) && !readFileSync(file, "utf8").includes(`<code>${usage}</code>`), `${file} mentions ${usage}`);
    }
  }
});
