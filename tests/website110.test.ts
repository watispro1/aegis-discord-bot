/**
 * Website 1.1.0 & Bot 4.9.0 checks:
 * - /changelog/commands indexes slash commands across CHANGELOG.md and filters via ?q=
 * - /commands cards link to /changelog/commands?q=<name>
 * - WEBSITE_VERSION 1.1.0 matches WEBSITE_CHANGELOG.md
 * - extractJumpUrl preserves Discord jump links on /remindme DM snooze
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { loadCommands } from "../src/commands/loader";
import { clearCatalogCache } from "../src/web/catalog";
import { WEBSITE_VERSION, VERSION } from "../src/version";
import { getWebsiteChangelog } from "../src/web/changelog";
import {
  buildCommandChangelog,
  extractCommandNames,
  filterCommandChangelog,
  renderChangelogCommands,
} from "../src/web/pages/changelogCommands";
import { renderCommands } from "../src/web/pages/commands";
import { renderChangelog } from "../src/web/pages/changelog";
import { COMPONENT_ABOUT } from "../src/web/pages/status";
import { ROUTES, SUGGESTABLE } from "../src/web/siteRouteTable";
import { extractJumpUrl } from "../src/bot/interactions/reminders";
import type { SiteConfig } from "../src/web/pages";

const cfg: SiteConfig = {
  inviteUrl: "#",
  supportUrl: "",
  version: VERSION,
  contactEmail: "",
  assetVersion: "t",
};

before(async () => {
  await loadCommands();
  clearCatalogCache();
});

test("Website 1.1.0 is in WEBSITE_CHANGELOG.md, followed by 1.0.0 (1.2.0 since bot 4.10.0, 1.3.0 since 4.10.1)", () => {
  assert.equal(WEBSITE_VERSION, "1.3.0");
  const log = getWebsiteChangelog();
  assert.equal(log.releases[0]?.version, WEBSITE_VERSION);
  const i = log.releases.findIndex((r) => r.version === "1.1.0");
  assert.ok(i > 0);
  assert.equal(log.releases[i + 1]?.version, "1.0.0");
});

test("extractCommandNames finds slash commands and skips site routes", () => {
  const names = extractCommandNames(
    "Updated <code>/ping</code> and <code>/watchlist</code>; see <code>/changelog</code> and <code>/dashboard</code>.",
  );
  assert.deepEqual(names.sort(), ["ping", "watchlist"]);
});

test("/changelog/commands renders grouped command history, supports ?q= filter, and is routed + linked", () => {
  const html = renderChangelogCommands(cfg, {});
  assert.ok(html.includes("<h1>Command changelog</h1>"));
  assert.ok(html.includes('href="/commands#cmd-ban"'), "links to command reference");
  assert.ok(html.includes('href="/changelog#v'), "links to release notes");
  assert.ok(!/undefined|NaN|\$\{/.test(html), "no unrendered template tokens");

  const filtered = renderChangelogCommands(cfg, { q: "vote" });
  assert.ok(filtered.includes('id="cmd-vote"'));
  assert.ok(filtered.includes("Show all"));

  const empty = renderChangelogCommands(cfg, { q: "definitely-not-a-real-command-xyz" });
  assert.ok(empty.includes("No command history matches."));

  assert.ok(
    ROUTES.some((r) => r.path === "/changelog/commands"),
    "routed in siteRouteTable",
  );
  assert.ok(
    SUGGESTABLE.some((s) => s.href === "/changelog/commands"),
    "suggested on 404",
  );

  const commandsHtml = renderCommands(cfg);
  assert.ok(commandsHtml.includes('href="/changelog/commands?q=ban">History</a>'));

  const changelogHtml = renderChangelog(cfg);
  assert.ok(changelogHtml.includes('href="/changelog/commands">Command history</a>'));

  assert.ok(COMPONENT_ABOUT.plugins && COMPONENT_ABOUT.plugins.includes("djs-plugin"));
});

test("buildCommandChangelog + filterCommandChangelog handle empty queries and leading slashes", () => {
  const groups = buildCommandChangelog(
    [
      {
        version: "4.9.0",
        id: "v4.9.0",
        date: "2026-12-28",
        summary: [],
        notes: [],
        sections: [{ title: "Fixed", items: ["Fixed `/watchlist` hierarchy check."] }],
      },
    ],
    new Set(["watchlist"]),
  );
  assert.equal(groups.length, 1);
  assert.equal(groups[0]?.name, "watchlist");
  assert.equal(filterCommandChangelog(groups, "/watchlist").length, 1);
  assert.equal(filterCommandChangelog(groups, "hierarchy").length, 1);
  assert.equal(filterCommandChangelog(groups, "nonexistent").length, 0);
});

test("extractJumpUrl extracts valid Discord jump links and ignores non-Discord URLs", () => {
  const valid =
    "https://discord.com/channels/100000000000000001/200000000000000002/300000000000000003";
  assert.equal(
    extractJumpUrl([
      { components: [{ url: null }, { url: "https://example.com/channels/1/2/3" }] },
      { components: [{ url: valid }] },
    ]),
    valid,
  );
  assert.equal(extractJumpUrl([{ components: [{ url: "https://evil.example/x" }] }]), undefined);
  assert.equal(extractJumpUrl(undefined), undefined);
});
