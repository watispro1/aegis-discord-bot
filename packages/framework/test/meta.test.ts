import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { FRAMEWORK_NAME, FRAMEWORK_VERSION } from "../src";

const root = path.join(__dirname, "..");

test("the package name and version are stated once in code and match package.json", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8")) as { name: string; version: string; private?: boolean; license: string };
  assert.equal(pkg.name, FRAMEWORK_NAME);
  assert.equal(pkg.version, FRAMEWORK_VERSION);
  assert.equal(pkg.private, true, "not published to npm until that is decided");
  assert.equal(pkg.license, "MIT");
  const changelog = fs.readFileSync(path.join(root, "FRAMEWORK_CHANGELOG.md"), "utf8");
  assert.match(changelog, new RegExp(`^## \\[${FRAMEWORK_VERSION.replace(/\./g, "\\.")}\\] - \\d{4}-\\d{2}-\\d{2}$`, "m"));
});

test("framework source never imports the bot or names Aegis outside the package name", () => {
  const files = (dir: string): string[] =>
    fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? files(path.join(dir, e.name)) : [path.join(dir, e.name)]));
  for (const file of files(path.join(root, "src"))) {
    const text = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(text, /from "\.\.\/\.\.\/\.\.\/src|from "(?:\.\.\/)+src\//, file);
    const lines = text.split("\n");
    assert.ok(lines.length < 400, `${file} has ${lines.length} lines`);
    if (!file.endsWith("meta.ts")) assert.doesNotMatch(text, /aegis/i, `${file} mentions Aegis`);
  }
});
