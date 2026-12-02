/** The deploy workflow builds dist/ and pushes it to the branch FadeHost runs from. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

test("Deploy to FadeHost: builds on main and force-pushes dist to fadehost-deploy with the default token", () => {
  const yml = fs.readFileSync(".github/workflows/deploy-fadehost.yml", "utf8");
  assert.match(yml, /^name: Deploy to FadeHost$/m);
  assert.match(yml, /push:\n\s+branches: \[main\]/);
  assert.match(yml, /workflow_dispatch:/);
  assert.match(yml, /permissions:\n\s+contents: write/);
  assert.match(yml, /- run: npm ci\n[\s\S]*- run: npm run build/);
  assert.match(yml, /git add -f dist/);
  assert.doesNotMatch(yml, /packages\//, "the framework is a dependency now, not a workspace package");
  assert.match(yml, /git push --force origin fadehost-deploy/);
  assert.doesNotMatch(yml, /secrets\./, "only the default GITHUB_TOKEN is used");
});

test("no workflow deploys to Fly.io any more; CI still runs the checks", () => {
  for (const f of fs.readdirSync(".github/workflows")) {
    assert.doesNotMatch(fs.readFileSync(`.github/workflows/${f}`, "utf8"), /flyctl|FLY_API_TOKEN/, f);
  }
  const ci = fs.readFileSync(".github/workflows/ci.yml", "utf8");
  for (const step of ["npm run typecheck", "npm run test:coverage", "npm run check:versions"]) assert.ok(ci.includes(step), step);
});

test("the plugin framework is pinned to a release tag of its own repository", () => {
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as { dependencies: Record<string, string>; workspaces?: unknown };
  assert.match(pkg.dependencies.mythicalpluginmk3 ?? "", /^github:watispro1\/MythicalPluginMk3#v\d+\.\d+\.\d+$/, "a tag, so installs are repeatable and carry the built dist");
  assert.equal(pkg.workspaces, undefined);
  assert.equal(fs.existsSync("packages/framework"), false);
});
