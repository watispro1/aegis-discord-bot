/** FadeHost runs uploaded code with a prebuilt dist/; the workflow only builds the zip. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("FadeHost upload bundle: on demand only, read-only token, builds the zip as an artifact", () => {
  const yml = fs.readFileSync(".github/workflows/deploy-fadehost.yml", "utf8");
  assert.match(yml, /^name: FadeHost upload bundle$/m);
  assert.match(yml, /on:\n\s+workflow_dispatch:/);
  assert.doesNotMatch(yml, /push:/, "pushes do not deploy or build a bundle");
  assert.match(yml, /permissions:\n\s+contents: read/);
  assert.match(yml, /- run: npm ci\n[\s\S]*fadehost-bundle\.sh/);
  assert.match(yml, /upload-artifact/);
  assert.doesNotMatch(yml, /fadehost-deploy|git push/);
  assert.doesNotMatch(yml, /secrets\./, "no secrets needed");
  const script = fs.readFileSync("scripts/fadehost-bundle.sh", "utf8");
  assert.match(script, /npm run build/);
  assert.match(script, /git archive/);
  assert.match(script, /5000/);
});

test("no workflow deploys to Fly.io any more; CI still runs the checks", () => {
  for (const f of fs.readdirSync(".github/workflows")) {
    assert.doesNotMatch(fs.readFileSync(`.github/workflows/${f}`, "utf8"), /flyctl|FLY_API_TOKEN/, f);
  }
  const ci = fs.readFileSync(".github/workflows/ci.yml", "utf8");
  for (const step of ["npm run typecheck", "npm run test:coverage", "npm run check:versions"]) assert.ok(ci.includes(step), step);
});

test("the plugin framework is a published release (npm since 4.7.0), not a branch or a copy in this repository", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as { dependencies: Record<string, string>; workspaces?: unknown };
  assert.match(pkg.dependencies.mythicalpluginmk3 ?? "", /^(\^|~)?\d+\.\d+\.\d+$|^github:watispro1\/MythicalPluginMk3#v\d+\.\d+\.\d+$/, "an npm version or a tag, so installs are repeatable and carry the built dist");
  assert.equal(pkg.workspaces, undefined);
  assert.equal(fs.existsSync("packages/framework"), false);
});
