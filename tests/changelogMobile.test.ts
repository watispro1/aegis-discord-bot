/**
 * Changelog on phones and the framework website link: tables under a change
 * become labelled tables (changelogBlocks.ts), the phone stylesheet keeps its
 * rules (theme/changelogMobile.ts), and the footer, header, /changelog/framework
 * and /docs link https://watispro1.github.io/MythicalPluginMk3/.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChangelog } from "../src/web/changelog";
import { isTableRow, renderTable, tableCells } from "../src/web/changelogBlocks";
import { FRAMEWORK_SITE_URL, FRAMEWORK_URL, layout, navGroups } from "../src/web/layout";
import { styles } from "../src/web/theme";
import { cssChangelogMobile } from "../src/web/theme/changelogMobile";
import { renderDocs, renderFrameworkChangelog, type SiteConfig } from "../src/web/pages";

const cfg: SiteConfig = {
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  supportUrl: "",
  version: "0.0.0",
  contactEmail: "",
  assetVersion: "t",
};

const sample = `# Changelog

## [1.0.0] - 2026-12-01

### Changed
- **Permission audit.** Each command was checked.

  | Command | Before | After |
  |---|---|---|
  | \`/lock\` | Manage Channels | Manage Roles |
  | \`/a|b\` | none | parts use **Ban Members** |

  Every other command was already right.
- Next change.
`;

test("a pipe table under a change becomes a labelled table, and the text after it stays in the change", () => {
  const items = parseChangelog(sample).releases[0].sections[0].items;
  assert.equal(items.length, 2, "the table does not end the list");
  const [first, second] = items;
  assert.ok(first.includes('<div class="table-wrap cl-table"><table>'));
  assert.ok(
    first.includes(
      '<th scope="col">Command</th><th scope="col">Before</th><th scope="col">After</th>',
    ),
  );
  assert.ok(first.includes('<td data-label="Command"><code class="inline">/lock</code></td>'));
  assert.ok(first.includes('<td data-label="After">parts use <strong>Ban Members</strong></td>'));
  assert.ok(
    first.includes('<code class="inline">/a|b</code>'),
    "a pipe inside code stays in its cell",
  );
  assert.ok(first.includes("<p>Every other command was already right.</p>"));
  assert.ok(!first.replace(/<code[^>]*>[\s\S]*?<\/code>/g, "").includes("|"), "no raw pipes left");
  assert.equal(second, "Next change.");
});

test("table helpers: rows, cells and a table without a heading", () => {
  assert.ok(isTableRow("  | a | b |  "));
  assert.ok(!isTableRow("a | b"));
  assert.deepEqual(tableCells("| `x|y` | b |"), ["`x|y`", "b"]);
  const html = renderTable(["| a | b |"], (s) => s);
  assert.equal(
    html,
    '<div class="table-wrap cl-table"><table><tbody><tr><td>a</td><td>b</td></tr></tbody></table></div>',
  );
});

test("3.7.1: the permission audit table is a labelled table and its notes have no pipes", () => {
  const md = readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8");
  const r = parseChangelog(md).releases.find((x) => x.version === "3.7.1")!;
  const all = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)];
  const audit = all.find((i) => i.includes("Permission audit of every command"))!;
  assert.ok(audit.includes('<div class="table-wrap cl-table">'));
  for (const label of ["Command", "Aegis needed (before)", "Aegis needs (after)"])
    assert.ok(audit.includes(`<td data-label="${label}">`), label);
  assert.ok(
    audit.includes("<p>Every other command was already right"),
    "the paragraph after the table stays in the change",
  );
  for (const html of all)
    assert.ok(!html.replace(/<code[^>]*>[\s\S]*?<\/code>/g, "").includes("|"), html.slice(0, 80));
});

test("stylesheet keeps the changelog phone rules", () => {
  assert.ok(
    styles.endsWith(cssChangelogMobile),
    "loaded last, so it wins over older changelog rules",
  );
  // Long code and headings wrap instead of widening the page.
  assert.ok(
    /\.cl-page code\.inline \{[^}]*white-space: normal;[^}]*overflow-wrap: anywhere/.test(styles),
  );
  assert.ok(/\.release-title, \.cl-head h1[^{]*\{ overflow-wrap: anywhere; \}/.test(styles));
  // Bot / Dashboard / Framework: three equal tabs, 48px tall.
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.cl-product \{ display: grid; grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/.test(
      styles,
    ),
  );
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.cl-product-tab \{[^}]*min-height: 48px/.test(styles),
  );
  // 44px tap targets for feed links, Copy link and the no-JS version list.
  assert.ok(/@media \(max-width: 640px\) \{[^@]*\.cl-feeds a \{[^}]*min-height: 44px/.test(styles));
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.release-copy \{[^}]*min-height: 44px/.test(styles),
  );
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.toc-mobile nav a \{[^}]*min-height: 44px/.test(styles),
  );
  // Tables become one labelled card per row; the toolbar has no solid block on Glass.
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.cl-table td\[data-label\]::before \{[^}]*content: attr\(data-label\)/.test(
      styles,
    ),
  );
  assert.ok(/@media \(max-width: 640px\) \{[^@]*\.cl-toolbar \{ background: none; \}/.test(styles));
  assert.ok(
    /@media \(max-width: 640px\) \{[^@]*\.cl-feeds \.sep \{ display: none; \}/.test(styles),
  );
  // Theme tokens only, so Light, Dark, Steel & Ink and Glass all keep working.
  assert.ok(!/#[0-9a-f]{3,8}\b|rgba?\(/i.test(cssChangelogMobile), "no hard-coded colours");
});

test("the footer and the header's Updates menu link the framework website", () => {
  assert.equal(FRAMEWORK_SITE_URL, "https://watispro1.github.io/MythicalPluginMk3/");
  const html = layout({
    title: "t",
    description: "d",
    path: "/",
    body: "",
    inviteUrl: "#",
    supportUrl: "",
    version: "0",
  });
  const footer = html.slice(html.indexOf('<nav aria-label="Source and framework">'));
  assert.ok(
    footer.includes(
      `<a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a>`,
    ),
  );
  assert.ok(
    footer.indexOf("Framework website") < footer.indexOf("Framework on GitHub"),
    "next to Framework on GitHub",
  );
  const updates = navGroups("#")
    .find((g) => g.label === "Updates")!
    .items.map((i) => i.label);
  assert.equal(updates[updates.indexOf("Framework updates") + 1], "Framework website");
  assert.ok(
    html.includes(
      `<a class="nav-dropdown-link" href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a>`,
    ),
  );
});

test("/changelog/framework and /docs link the framework website", () => {
  const fw = renderFrameworkChangelog(cfg);
  assert.ok(
    fw.includes(
      `<a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">MythicalPluginMk3 website</a>`,
    ),
    "feed links",
  );
  assert.ok(
    fw.includes(
      `<a class="btn" href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a>`,
    ),
    "end note",
  );
  assert.ok(fw.includes(FRAMEWORK_URL), "still links GitHub");
  const docs = renderDocs(cfg);
  assert.ok(
    docs.includes(
      `<a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">framework website</a>`,
    ),
    "self-hosting section",
  );
  assert.ok(
    docs.includes(
      `<li><a href="${FRAMEWORK_SITE_URL}" rel="noopener noreferrer">Framework website</a></li>`,
    ),
    "links list",
  );
});
