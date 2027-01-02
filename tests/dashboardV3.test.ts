/**
 * Dashboard 3.0 redesign: the server switcher moved into the sidebar, the
 * sidebar is grouped by job, the overview is a server home with Quick
 * toggles, duplicate controls are gone, settings sections share one card
 * style, and phones get 44px tap targets with no sideways scrolling.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { loadCommands } from "../src/commands/loader";
import type { SiteConfig } from "../src/web/pages";
import { styles } from "../src/web/theme";
import { cssDashboardV3 } from "../src/web/theme/dashboardV3";
import { MODULE_NAV } from "../src/web/dashboard/views/layout";
import { QUICK_TOGGLE_SECTIONS } from "../src/web/dashboard/views/overviewToggles";
import { SECTION_TOGGLE_KEY } from "../src/web/dashboard/views/settings";
import { SETTINGS_SECTIONS } from "../src/web/dashboard/settingsValidation";
import { dashboardScript } from "../src/web/dashboard/client";
import { dashboardAuditPages } from "../scripts/dashboard-fixtures";
import { DASHBOARD_VERSION } from "../src/version";

const cfg: SiteConfig = {
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  supportUrl: "",
  version: "4.7.0",
  contactEmail: "",
  assetVersion: "t",
};

before(async () => {
  await loadCommands();
});

function fixture(name: string): string {
  const hit = dashboardAuditPages(cfg).find(([n]) => n === name);
  assert.ok(hit, name);
  return hit[1];
}

test("3.x: the dashboard is on the 3.0 redesign (3.1.0 since bot 4.8.0, 3.1.1 since 4.10.0, 3.2.0 since 4.10.1)", () => {
  assert.match(DASHBOARD_VERSION, /^3\.\d+\.\d+$/);
  assert.equal(DASHBOARD_VERSION, "3.2.0");
});

test("3.0 sidebar: every page from 2.x is still reachable, grouped by job (3.1 adds Mod team and Votes)", () => {
  const keys = MODULE_NAV.flatMap((g) => g.items.map((i) => i.key)).sort();
  assert.deepEqual(keys, [
    "activity",
    "analytics",
    "announce",
    "appeals",
    "automations",
    "automod",
    "autoresponders",
    "cases",
    "digest",
    "economy",
    "giveaways",
    "incident",
    "logging",
    "members",
    "moderation",
    "modmail",
    "modteam",
    "overview",
    "panels",
    "polls",
    "settings",
    "starboard",
    "suggestions",
    "tickets",
    "tools",
    "trust",
    "verification",
    "votes",
    "watchlist",
    "welcome",
  ]);
  const hrefs = MODULE_NAV.flatMap((g) => g.items.map((i) => i.href));
  assert.equal(new Set(hrefs).size, hrefs.length, "no two entries open the same page");
});

test("3.0 shell: one server switcher, one theme picker, shortcuts in the account menu", () => {
  const html = fixture("/dashboard/:id (full overview)");
  assert.equal(
    (html.match(/<details class="switcher side-switcher"/g) ?? []).length,
    1,
    "switcher once, in the sidebar",
  );
  assert.doesNotMatch(
    html,
    /top-switcher|data-nav-filter|side-foot|user-theme-picker|shortcuts-btn/,
  );
  assert.equal((html.match(/data-shortcuts-open/g) ?? []).length, 1, "one shortcuts opener");
  assert.match(
    html,
    /<button class="btn ghost sm user-shortcuts" type="button" data-shortcuts-open/,
  );
  assert.match(html, /class="icon-btn theme-toggle"/, "theme picker stays in the top bar");
  assert.match(
    html,
    /<nav class="breadcrumbs" aria-label="Breadcrumb"><a href="\/dashboard">Servers<\/a>/,
  );
  assert.doesNotMatch(
    html,
    /dash-eyebrow/,
    "the breadcrumb names the server; no eyebrow repeats it",
  );
});

test("3.0 overview: server home order and no duplicated panels", () => {
  const html = fixture("/dashboard/:id (full overview)");
  const at = (needle: string) => {
    const i = html.indexOf(needle);
    assert.ok(i >= 0, needle);
    return i;
  };
  assert.ok(
    at("ov-health") < at('class="stat-grid') && at('class="stat-grid') < at('id="recent-cases-h"'),
    "health, stats, then activity",
  );
  assert.ok(at('id="recent-cases-h"') < at('id="qt-h"'), "recent mod actions lead the main column");
  assert.match(html, /<h2 id="recent-cases-h">Recent mod actions<\/h2>/);
  assert.doesNotMatch(html, /Quick actions|Common settings/);
});

test("3.0 quick toggles: only modules with one switch get a switch, and it posts the settings route", () => {
  for (const [section] of QUICK_TOGGLE_SECTIONS)
    assert.ok(
      (SETTINGS_SECTIONS as readonly string[]).includes(section),
      `${section} is a settings route`,
    );
  const html = fixture("/dashboard/:id (full overview)");
  const forms = [
    ...html.matchAll(
      /<form class="qt-form" method="post" action="\/dashboard\/\d+\/settings\/([a-z]+)"/g,
    ),
  ].map((m) => m[1]);
  assert.ok(forms.length > 0);
  for (const section of forms)
    assert.ok(section in SECTION_TOGGLE_KEY, `${section} has a module switch`);
});

test("3.0 settings: the module header drops the repeated status line and Back to overview", () => {
  const html = fixture("/dashboard/:id/settings/welcome");
  assert.doesNotMatch(html, /Thalor is using this module\.|Back to overview/);
  assert.match(html, /role="switch"/);
});

test("3.0 styles: phone and touch sizing, form cards, and the layer is in the stylesheet", () => {
  assert.ok(styles.includes(cssDashboardV3.trim().slice(0, 80)), "dashboardV3 is concatenated");
  assert.match(
    cssDashboardV3,
    /@media \(max-width: 760px\), \(pointer: coarse\) \{[\s\S]*min-height: 44px/,
  );
  assert.match(
    cssDashboardV3,
    /\.app-content input, \.app-body \.app-content select, \.app-body \.app-content textarea \{ font-size: 16px; \}/,
  );
  assert.match(cssDashboardV3, /fieldset > legend/);
  assert.doesNotMatch(cssDashboardV3, /backdrop-filter/, "blur stays in the Glass theme");
});

test("3.0 client: the sidebar filter script is gone, and no template literals in the client script", () => {
  assert.doesNotMatch(dashboardScript, /data-nav-filter/);
  assert.doesNotMatch(dashboardScript, /\$\{/);
  assert.doesNotThrow(() => new Function(dashboardScript));
});
