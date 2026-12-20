/**
 * Dashboard 2.2.0: the grouped sidebar, page descriptions, the overview's
 * health tiles (permissions, setup progress, Discord AutoMod, modules), the
 * health count that no longer counts one problem twice, and the loading
 * skeleton script.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MODULE_NAV, PAGE_LEADS, shell, type GuildContext } from "../src/web/dashboard/views/layout";
import { healthTiles, overviewHealth } from "../src/web/dashboard/views/overviewHero";
import { renderOverview } from "../src/web/dashboard/views/overview";
import type { CheckItem } from "../src/web/dashboard/views/overviewParts";
import type { ModuleCard } from "../src/web/dashboard/views/overviewModules";
import { SECTION_NAV } from "../src/web/dashboard/views/settings";
import { dashboardScript } from "../src/web/dashboard/client";
import { dashboardRevampScript } from "../src/web/dashboard/clientRevamp";
import { styles } from "../src/web/theme";
import type { SiteConfig } from "../src/web/pages";
import type { OverviewData } from "../src/web/dashboard/data";

const GUILD = "800000000000000001";
const site: SiteConfig = { inviteUrl: "https://discord.com/oauth2/authorize?client_id=1", supportUrl: "", version: "3.16.0", contactEmail: "c@example.com", assetVersion: "t" };
const ctx: GuildContext = {
  guild: { id: GUILD, name: "Test Server", memberCount: 42, iconUrl: null },
  viewer: { userId: "900000000000000001", username: "mod", globalName: null, csrf: "csrf" },
  nameOf: () => null,
};
const data: OverviewData = { cases7: 1, cases30: 4, warnings7: 0, warnings30: 2, openTicketCount: 0, openTickets: [], pendingAppeals: 0, recentCases: [] };

function card(key: string, readiness: ModuleCard["readiness"], note = "", on: boolean | null = true): ModuleCard {
  return { key, label: key, href: `/dashboard/${GUILD}/settings/${key}`, on, detail: "", icon: "", description: "", category: "Moderation", readiness, note };
}

test("sidebar (3.0): job-shaped groups in order (Premium joins where offered), every page once", () => {
  assert.deepEqual(MODULE_NAV.map(g => g.group), ["Home", "Moderation", "Protection", "Community", "Messages", "Server"]);
  const keys = MODULE_NAV.flatMap(g => g.items.map(i => i.key));
  assert.equal(new Set(keys).size, keys.length, "no page is listed twice");
  assert.deepEqual(MODULE_NAV[0].items.map(i => i.key), ["overview", "activity", "analytics"]);
  assert.ok(MODULE_NAV.find(g => g.group === "Protection")!.items.some(i => i.key === "automod"), "Automod lives under Protection");
  assert.equal(keys.length, 30, "every page from 2.x is still in the sidebar, plus 3.1's Mod team and Votes");
  assert.deepEqual(MODULE_NAV.at(-1)!.items.map(i => i.key), ["settings", "logging", "tools"]);
});

test("sidebar: Premium is its own group with the Alpha tag, just before Server", () => {
  const html = shell(site, { title: "x", path: "/x", body: "", viewer: ctx.viewer, guild: ctx, active: "premium" });
  const groups = [...html.matchAll(/data-nav-group="([^"]+)"/g)].map(m => m[1]);
  assert.deepEqual(groups, ["Home", "Moderation", "Protection", "Community", "Messages", "Premium", "Server"]);
  assert.match(html, /<summary class="nav-group-title"><span>Premium <span class="theme-beta" data-premium-alpha>Alpha<\/span><\/span>/);
  assert.match(html, /data-nav-group="Premium" data-active-group=""/);
});

test("every settings page has a one-line description under its title", () => {
  for (const nav of new Set(Object.values(SECTION_NAV))) assert.ok((PAGE_LEADS[nav] ?? "").length > 20, `${nav} has a lead`);
});

test("health: a module problem the checklist already names is counted once", () => {
  const checks: CheckItem[] = [
    { level: "warn", text: "Thalor's role is missing Manage Roles. Some modules will fail until it is given in Server Settings → Roles." },
    { level: "warn", text: "Thalor can't see the log channel.", href: `/dashboard/${GUILD}/settings/logging` },
    { level: "info", text: "No automod rules are on.", href: `/dashboard/${GUILD}/settings/automod` },
  ];
  const cards = [
    card("logging", "problem", "Thalor can't see its channel"),
    card("verification", "problem", "Thalor is missing Manage Roles"),
    card("starboard", "problem", "Thalor can't see its channel"),
    card("welcome", "ready"),
  ];
  // Two checklist warnings plus the starboard problem the checklist does not name (was 5).
  assert.equal(overviewHealth(checks, cards).title, "3 problems need fixing");
  assert.equal(overviewHealth([], [card("welcome", "setup")]).level, "attention");
  assert.equal(overviewHealth([], [card("welcome", "ready")]).level, "good");
});

test("health tiles: missing permissions name each one and link the invite for this server", () => {
  const html = healthTiles(GUILD, { missingBotPermissions: ["Manage Roles", "Manage <Server>"], reinviteUrl: `/invite?guild_id=${GUILD}` }, [card("welcome", "ready")], null);
  assert.match(html, /data-tile="permissions" data-tone="bad"/);
  assert.match(html, /<strong class="ov-tile-value">2 missing<\/strong>/);
  assert.match(html, /<strong>Manage Roles<\/strong>, <strong>Manage &lt;Server&gt;<\/strong>/, "names are escaped");
  assert.match(html, new RegExp(`href="/invite\\?guild_id=${GUILD}" rel="noopener noreferrer">Approve them on Discord`));
  const ok = healthTiles(GUILD, { missingBotPermissions: [] }, [], null);
  assert.match(ok, /data-tile="permissions" data-tone="ok"/);
  assert.match(ok, /All granted/);
  assert.doesNotMatch(ok, /data-tile="setup"|data-tile="native-automod"|data-tile="modules"/, "tiles without data are left out");
});

test("health tiles: setup progress uses a native progress bar (no inline style)", () => {
  const html = healthTiles(GUILD, {}, [], { done: 2, total: 5 });
  assert.match(html, /<progress class="ov-progress" max="5" value="2" aria-label="Setup progress">2 of 5<\/progress>/);
  assert.match(html, /3 first-run steps left/);
  assert.match(healthTiles(GUILD, {}, [], { done: 5, total: 5 }), /data-tile="setup" data-tone="ok"/);
  assert.doesNotMatch(html, /\sstyle=/);
});

test("health tiles: Discord AutoMod states", () => {
  const tileFor = (n: Parameters<typeof healthTiles>[1]["nativeAutomod"]) => healthTiles(GUILD, { nativeAutomod: n }, [], null);
  assert.match(tileFor({ botCanManage: true, active: true, ruleCount: 5 }), /5 rules active/);
  assert.match(tileFor({ botCanManage: true, active: true, ruleCount: 1 }), /1 rule active/);
  assert.match(tileFor({ botCanManage: true, active: false, ruleCount: 0 }), /Not set up[\s\S]*Set it up/);
  assert.match(tileFor({ botCanManage: false, active: false, ruleCount: 0 }), /data-tone="warn"[\s\S]*Needs Manage Server/);
  assert.match(tileFor(null), /Unknown/);
  assert.match(tileFor({ botCanManage: true, active: true, ruleCount: 5 }), new RegExp(`href="/dashboard/${GUILD}/settings/automod#discord-automod"`));
});

test("overview: the health card carries the tiles, and 30-day counts sit under the 7-day cards", () => {
  const html = renderOverview(site, ctx, data, { missingBotPermissions: ["Manage Server"], nativeAutomod: { botCanManage: false, active: false, ruleCount: 0 } });
  assert.match(html, /<ul class="ov-tiles" aria-label="Health details">/);
  assert.match(html, new RegExp(`href="/invite\\?guild_id=${GUILD}"`), "defaults the approve link to the site's invite route");
  assert.match(html, /Cases, 7 days<\/dt><dd>1 <small>4 in 30 days<\/small>/);
  assert.doesNotMatch(html, /Cases, 30 days|Warnings, 30 days/);
  assert.doesNotMatch(html, /\sstyle=|\son[a-z]+=/);
});

test("loading skeleton: hidden in every shell page and revealed only by dashboard.js", () => {
  const html = shell(site, { title: "x", path: "/x", body: "<p>hi</p>", viewer: ctx.viewer, guild: ctx, active: "overview" });
  assert.match(html, /<main class="app-content" id="main" tabindex="-1"><div class="page-skeleton" data-page-skeleton hidden aria-hidden="true">/);
  assert.ok(dashboardScript.includes(dashboardRevampScript), "appended to dashboard.js");
  for (const s of ["[data-page-skeleton]", "data-loading", "aria-busy", "[data-unsaved-bar]", "pageshow"]) assert.ok(dashboardRevampScript.includes(s), s);
  assert.doesNotMatch(dashboardRevampScript, /\$\{|\beval\(|new Function|innerHTML/);
  assert.ok(styles.includes("@keyframes sk-shimmer") && styles.includes("prefers-reduced-motion: reduce) {\n  .skeleton { animation: none; }"));
});

test("phones: case tables stack into labelled rows", () => {
  assert.ok(styles.includes(".app-body .case-table td[data-label]::before { content: attr(data-label);"));
});
