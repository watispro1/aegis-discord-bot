/** Unit tests for Thalor 4.0.0 site, nav, themes, status, framework changelog, and duration autocomplete. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { layout } from "../src/web/layout";
import { styles } from "../src/web/theme";
import { clientScript } from "../src/web/client";
import { dashboardScript } from "../src/web/dashboard/client";
import { changelogJson, getFrameworkChangelog } from "../src/web/changelog";
import { renderFrameworkChangelog } from "../src/web/pages/changelog";
import { renderStatus } from "../src/web/pages/status";
import { buildStatusPayload } from "../src/web/statusData";
import { command as automationCmd } from "../src/commands/automation/automation";
import { command as pollCmd } from "../src/commands/community/poll";
import { command as incidentCmd } from "../src/commands/moderation/incident";
import type { SiteConfig } from "../src/web/pages";

const cfg: SiteConfig = {
  inviteUrl: "/invite",
  supportUrl: "https://discord.gg/kyRXD5S89N",
  version: "4.0.0",
  contactEmail: "",
  assetVersion: "t",
};

test("site nav: Pricing and Docs top-level, Help/Updates menus; no More menu or footer theme row (4.6.0)", () => {
  const html = layout({ title: "T", description: "D", path: "/", body: "<p>hi</p>", inviteUrl: "/invite", supportUrl: "", version: "4.0.0" });
  assert.ok(html.includes('href="/pricing">Pricing</a>'));
  assert.ok(html.includes(">Help<"));
  assert.ok(html.includes(">Updates<"));
  assert.ok(!html.includes(">More<"));
  assert.ok(html.includes('href="/docs">Docs</a>'));
  assert.ok(html.includes('href="/changelog/framework"'));
  assert.ok(!html.includes('class="footer-themes"'));
});

test("themes: 8/12px corners, cross-fade switching, Mode/Style picker, and valid JS", () => {
  assert.match(styles, /--r:\s*8px;/);
  assert.match(styles, /--r-lg:\s*12px;/);
  assert.ok(styles.includes("html.theme-switching"));
  assert.ok(clientScript.includes("theme-switching"));
  assert.doesNotThrow(() => new Function(clientScript));
  assert.doesNotThrow(() => new Function(dashboardScript));
  assert.ok(dashboardScript.includes("focusout"));
});

test("framework changelog: parses FRAMEWORK_CHANGELOG.md and renders /changelog/framework", () => {
  const fw = getFrameworkChangelog();
  assert.ok(fw.releases.length > 0, "FRAMEWORK_CHANGELOG.md has releases");
  const html = renderFrameworkChangelog(cfg);
  assert.ok(html.includes("MythicalPluginMk3"));
  assert.ok(html.includes('aria-current="page">Framework'));
  const json = changelogJson("");
  assert.ok(Array.isArray(json.framework) && json.framework.length > 0);
});

test("status page: includes Members metric alongside Servers", () => {
  const payload = buildStatusPayload({
    nowMs: Date.now(),
    online: true,
    ping: 42,
    guilds: 12,
    users: 3456,
    shards: 1,
    memoryRss: 100 * 1048576,
    version: "4.0.0",
    startedAt: Date.now() - 60_000,
    commands: 83,
    dbConnected: true,
    dbLatency: 5,
    registration: { ok: true, count: 83, at: Date.now() },
    samples: [],
    notices: [],
  });
  assert.equal(payload.metrics.users, 3456);
  const html = renderStatus(cfg, payload);
  assert.ok(html.includes('data-status-metric="users"'));
  assert.ok(html.includes("3,456"));
});

test("command QoL: duration autocomplete enabled on automation, poll, and incident", () => {
  assert.equal(typeof automationCmd.autocomplete, "function");
  assert.equal(typeof pollCmd.autocomplete, "function");
  assert.equal(typeof incidentCmd.autocomplete, "function");

  const pollJson = pollCmd.data.toJSON();
  const customOpt = pollJson.options?.find((o: { name: string }) => o.name === "custom_duration") as { autocomplete?: boolean } | undefined;
  assert.equal(customOpt?.autocomplete, true);

  const incJson = incidentCmd.data.toJSON();
  const startSub = incJson.options?.find((o: { name: string }) => o.name === "start") as { options?: Array<{ name: string; autocomplete?: boolean }> } | undefined;
  assert.equal(startSub?.options?.find(o => o.name === "duration")?.autocomplete, true);
});
