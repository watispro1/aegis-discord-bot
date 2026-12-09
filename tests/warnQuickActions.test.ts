/** /warn quick actions acknowledge the button before slow work, then answer with followUp. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = readFileSync(join(__dirname, "..", "src", "commands", "moderation", "warn.ts"), "utf8");

function branch(id: string): string {
  const start = src.indexOf(`i.customId.startsWith("${id}")`);
  assert.ok(start > 0, `${id} branch exists`);
  const next = src.indexOf("} else if (i.customId.startsWith(", start + 1);
  const end = src.indexOf('collector.on("end"', start);
  return src.slice(start, next > 0 && next < end ? next : end);
}

for (const id of ["warn_undo_", "warn_timeout_"]) {
  test(`${id} defers right after the permission gate and never replies afterwards`, () => {
    const body = branch(id);
    const firstAwait = body.match(/await [^;]+;/)?.[0] ?? "";
    assert.equal(firstAwait, "await i.deferUpdate();", `${id} must defer before anything else`);
    assert.ok(!/\bi\.reply\(/.test(body), `${id} must answer with followUp after deferring`);
  });
}
