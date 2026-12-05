/**
 * The public roadmap must not list shipped features as "Planned" (4.0.1:
 * Daily quests, Buy more than one and Slots had shipped as /quests,
 * /shop buy quantity and /gamble slots). Shipped items move to SHIPPED and link
 * to their release.
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { loadCommands } from "../src/commands/loader";
import { buildCatalog, clearCatalogCache, type CommandInfo } from "../src/web/catalog";
import { ROADMAP, SHIPPED, changelogAnchor, renderRoadmap } from "../src/web/pages/roadmap";
import { getChangelog } from "../src/web/changelog";
import type { SiteConfig } from "../src/web/pages";

const cfg: SiteConfig = { inviteUrl: "#", supportUrl: "", version: "4.0.1", contactEmail: "", assetVersion: "t" };
let catalog: CommandInfo[] = [];

before(async () => {
  await loadCommands();
  clearCatalogCache();
  catalog = buildCatalog();
});

/** Every "/cmd", "/cmd sub" and "/cmd sub option" the bot registers. */
function commandPaths(): Set<string> {
  const out = new Set<string>();
  for (const c of catalog) {
    out.add(`/${c.name}`);
    for (const o of c.options) out.add(`/${c.name} ${o.name}`);
    for (const s of c.subcommands) {
      out.add(`/${c.name} ${s.path}`);
      for (const o of s.options) out.add(`/${c.name} ${s.path} ${o.name}`);
    }
  }
  return out;
}

test("roadmap: every shipped item names a command that exists and a release in CHANGELOG.md", () => {
  assert.ok(SHIPPED.length >= 3);
  const paths = commandPaths();
  const versions = new Set(getChangelog().releases.map((r) => r.version));
  for (const item of SHIPPED) {
    assert.ok(paths.has(item.command), `${item.title}: ${item.command} is a real command`);
    assert.ok(versions.has(item.version), `${item.title}: ${item.version} is in CHANGELOG.md`);
  }
});

test("roadmap: no planned title is also a shipped title", () => {
  const shipped = new Set(SHIPPED.map((i) => i.title.toLowerCase()));
  for (const g of ROADMAP) for (const i of g.items) assert.ok(!shipped.has(i.title.toLowerCase()), i.title);
});

test("roadmap: planned economy items don't name an economy command or subcommand that already exists", () => {
  const names = new Set<string>();
  for (const c of catalog.filter((c) => String(c.category).toLowerCase().includes("economy"))) {
    names.add(c.name);
    for (const s of c.subcommands) names.add(s.name);
  }
  assert.ok(names.has("quests") && names.has("slots") && names.has("buy"), "the check sees the shipped names");
  const economy = ROADMAP.find((g) => g.id === "economy");
  for (const item of economy?.items ?? []) {
    const words = item.title.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    const hit = words.filter((w) => names.has(w) || names.has(w.replace(/s$/, "")) || names.has(`${w}s`));
    assert.deepEqual(hit, [], `"${item.title}" names an existing command`);
  }
  // The rule would have caught the three that sat under Planned before 4.0.1.
  for (const old of ["Daily quests", "Buy more than one", "Slots minigame"]) {
    const words = old.toLowerCase().split(/[^a-z]+/).filter(Boolean);
    assert.ok(words.some((w) => names.has(w) || names.has(`${w}s`) || names.has(w.replace(/s$/, ""))), old);
  }
});

test("roadmap page: a Shipped section with Shipped badges and changelog links; shipped items are not marked Planned", () => {
  const html = renderRoadmap(cfg);
  assert.ok(html.includes('id="shipped"') && html.includes('href="#shipped"'));
  for (const item of SHIPPED) {
    const at = html.indexOf(`<h3>${item.title}</h3>`);
    assert.ok(at > 0, item.title);
    const card = html.slice(at, html.indexOf("</li>", at));
    assert.ok(card.includes('<span class="f-badge">Shipped</span>'), `${item.title} is badged Shipped`);
    assert.ok(!card.includes(">Planned<"), `${item.title} is not badged Planned`);
    assert.ok(card.includes(`href="${changelogAnchor(item.version)}"`), `${item.title} links its release`);
  }
  assert.equal(changelogAnchor("4.0.0"), "/changelog#v4.0.0");
});
