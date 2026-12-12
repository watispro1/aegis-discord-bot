/**
 * Site review fixes (4.5.0): real sitemap dates, the site-wide status banner,
 * the public /support page and the changelog archive with its search.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import {
  ROUTES,
  PAGE_UPDATED,
  SUGGESTABLE,
  isoFromLongDate,
  newestReleaseDate,
} from "../src/web/siteRouteTable";
import { registerSiteRoutes } from "../src/web/siteRoutes";
import { BANNER_TTL_MS, cachedOverallState, statusBanner } from "../src/web/statusBanner";
import { renderSupport } from "../src/web/pages/support";
import {
  SUPPORT_SECTIONS,
  autolink,
  extractSection,
  loadSupportGuide,
  supportGuideSections,
} from "../src/web/supportGuide";
import { renderChangelogArchive, searchReleases } from "../src/web/pages/changelogArchive";
import { getChangelog, type ChangelogRelease } from "../src/web/changelog";
import { renderDocs, renderTerms, LEGAL_LAST_UPDATED, type SiteConfig } from "../src/web/pages";
import { VERSION } from "../src/version";
import { ROUTES as SMOKE_ROUTES } from "../scripts/smoke-web-lib";

const cfg: SiteConfig = {
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  supportUrl: "https://discord.gg/abc",
  version: VERSION,
  contactEmail: "",
  assetVersion: "t",
};
const ISO = /^\d{4}-\d{2}-\d{2}$/;

// ── Sitemap dates ────────────────────────────────────────────────────────

test("every page has its own real lastmod (or none when live), never the start date", () => {
  for (const r of ROUTES) {
    const d = r.lastmod();
    if (r.live && r.path === "/status") assert.equal(d, null, "/status is live");
    else assert.ok(d && ISO.test(d), `${r.path}: ${d}`);
  }
  for (const [path, date] of Object.entries(PAGE_UPDATED)) {
    assert.ok(ISO.test(date), `${path} date format`);
    assert.ok(
      ROUTES.some((r) => r.path === path),
      `${path} is a route`,
    );
  }
  const dates = new Set(ROUTES.map((r) => r.lastmod()).filter(Boolean));
  assert.ok(dates.size > 1, "pages do not all share one date");
});

test("changelog pages use the newest release; legal pages the legal date", () => {
  const newest = newestReleaseDate(getChangelog());
  assert.ok(newest && ISO.test(newest));
  for (const p of ["/", "/commands", "/changelog", "/changelog/archive"]) {
    assert.equal(ROUTES.find((r) => r.path === p)!.lastmod(), newest, p);
  }
  const legal = isoFromLongDate(LEGAL_LAST_UPDATED);
  assert.equal(ROUTES.find((r) => r.path === "/privacy")!.lastmod(), legal);
  assert.equal(ROUTES.find((r) => r.path === "/terms")!.lastmod(), legal);
  assert.equal(isoFromLongDate("December 9, 2026"), "2026-12-09");
  assert.equal(isoFromLongDate("Smarch 9, 2026"), null);
  assert.equal(
    newestReleaseDate({ releases: [{ date: null }, { date: "2026-01-02" }] } as never),
    "2026-01-02",
  );
});

test("sitemap.xml carries each page's lastmod and leaves out bad or missing dates", async () => {
  const app = express();
  registerSiteRoutes(app, {
    origin: "https://example.test",
    inviteUrl: "#",
    sitemap: [
      { path: "/a", priority: "1.0", lastmod: () => "2026-12-01" },
      { path: "/b", priority: "0.5", lastmod: () => null },
      { path: "/c", priority: "0.5", lastmod: () => "yesterday" },
    ],
  });
  const server = app.listen(0);
  try {
    const port = (server.address() as AddressInfo).port;
    const xml = await (await fetch(`http://127.0.0.1:${port}/sitemap.xml`)).text();
    assert.match(xml, /<loc>https:\/\/example\.test\/a<\/loc><lastmod>2026-12-01<\/lastmod>/);
    assert.match(xml, /<loc>https:\/\/example\.test\/b<\/loc><changefreq>/);
    assert.match(xml, /<loc>https:\/\/example\.test\/c<\/loc><changefreq>/);
    const robots = await (await fetch(`http://127.0.0.1:${port}/robots.txt`)).text();
    assert.match(robots, /Disallow: \/metrics/);
  } finally {
    server.close();
  }
});

// ── Status banner ────────────────────────────────────────────────────────

test("status banner: nothing when operational or unknown, a linked line otherwise", () => {
  assert.equal(statusBanner("operational"), "");
  assert.equal(statusBanner(null), "");
  assert.equal(statusBanner(undefined), "");
  for (const [state, cls] of [
    ["degraded", "warn"],
    ["major_outage", "danger"],
    ["maintenance", "info"],
  ] as const) {
    const html = statusBanner(state);
    assert.match(html, new RegExp(`class="status-banner ${cls}" role="status"`));
    assert.match(html, /<a href="\/status">See the status page<\/a>/);
    assert.doesNotMatch(html, /<script|style=/, "CSP: no inline script or style");
  }
});

test("status banner: shown on public pages, not on /status itself", () => {
  const banner = statusBanner("degraded");
  assert.ok(renderDocs({ ...cfg, statusBanner: banner }).includes(banner));
  assert.ok(!renderDocs(cfg).includes("status-banner "));
});

test("status banner: the state is cached, read once at a time, and a failed read keeps the last state", async () => {
  let clock = 0;
  let reads = 0;
  let fail = false;
  const get = cachedOverallState(
    async () => {
      reads++;
      if (fail) throw new Error("down");
      return "degraded";
    },
    1_000,
    () => clock,
  );
  const [a, b] = await Promise.all([get(), get()]);
  assert.equal(a, "degraded");
  assert.equal(b, "degraded");
  assert.equal(reads, 1, "concurrent reads share one call");
  clock = 500;
  await get();
  assert.equal(reads, 1, "cached inside the TTL");
  clock = 2_000;
  fail = true;
  assert.equal(await get(), "degraded", "a failed read keeps the last state");
  assert.equal(reads, 2);
  assert.ok(BANNER_TTL_MS >= 10_000);
});

// ── /support ─────────────────────────────────────────────────────────────

test("/support: built from server.md's public sections, with the join button", () => {
  const sections = loadSupportGuide();
  assert.deepEqual(
    sections.map((s) => s.id),
    SUPPORT_SECTIONS.map((s) => s.id),
  );
  const html = renderSupport(cfg, sections);
  assert.match(html, /<h1>Support server<\/h1>/);
  assert.match(html, /href="https:\/\/discord\.gg\/abc"/);
  for (const s of SUPPORT_SECTIONS) assert.match(html, new RegExp(`<h2 id="${s.id}">`));
  assert.doesNotMatch(html, /How it is wired/, "staff-only tails are dropped");
  assert.doesNotMatch(
    html,
    /<script(?![^>]*(?:src=|application\/ld\+json))/,
    "CSP: no inline script (JSON-LD data is not run)",
  );
  assert.doesNotMatch(html, / style="/, "CSP: no inline style");
  assert.match(html, /href="\/security"/);
});

test("/support: still offers the invite when server.md is missing", () => {
  const html = renderSupport(cfg, []);
  assert.match(html, /The guide is not available right now/);
  assert.match(html, /Join the support server/);
});

test("support guide markdown: sections, staff tails and links", () => {
  const md = "## 1. One\nHello\n\nHow it is wired\nsecret\n---\n## 2. Two\n- a\n- b\n";
  assert.match(extractSection(md, 2), /- a/);
  assert.doesNotMatch(extractSection(md, 1), /## 2/);
  assert.equal(
    autolink("see https://example.com/x."),
    "see [https://example.com/x](https://example.com/x).",
  );
  assert.deepEqual(supportGuideSections("no sections here"), []);
});

test("/support and /changelog/archive are routed and offered on the 404 page", () => {
  for (const p of ["/support", "/changelog/archive"]) {
    assert.ok(
      ROUTES.some((r) => r.path === p),
      p,
    );
    assert.ok(
      SUGGESTABLE.some((s) => s.href === p),
      p,
    );
    assert.ok(
      SMOKE_ROUTES.some(([path, status]) => path === p && status === 200),
      `${p} in the smoke test`,
    );
  }
});

// ── Changelog archive ────────────────────────────────────────────────────

const rel = (version: string, date: string, items: string[]): ChangelogRelease =>
  ({
    version,
    id: `v${version}`,
    date,
    summary: [items[0]],
    notes: [],
    sections: [{ title: "Added", items }],
  }) as unknown as ChangelogRelease;

test("archive search: every word must match, case-insensitive; empty shows all", () => {
  const list = [
    rel("2.0.0", "2026-02-01", ["Sticky messages"]),
    rel("1.0.0", "2026-01-01", ["Ban appeals and sticky roles"]),
  ];
  assert.equal(searchReleases(list, "").length, 2);
  assert.deepEqual(
    searchReleases(list, "STICKY").map((r) => r.version),
    ["2.0.0", "1.0.0"],
  );
  assert.deepEqual(
    searchReleases(list, "sticky appeals").map((r) => r.version),
    ["1.0.0"],
  );
  assert.deepEqual(
    searchReleases(list, "2.0.0").map((r) => r.version),
    ["2.0.0"],
  );
  assert.deepEqual(searchReleases(list, "nothing-like-this"), []);
});

test("archive page: links each release, escapes the query, works without JavaScript", () => {
  const list = [
    rel("2.0.0", "2026-02-01", ["Sticky <b>messages</b>"]),
    rel("1.0.0", "2026-01-01", ["Appeals"]),
  ];
  const all = renderChangelogArchive(cfg, {}, list);
  assert.match(all, /href="\/changelog#v2\.0\.0">2\.0\.0<\/a>/);
  assert.match(all, /2 releases, newest first/);
  assert.match(all, /<form [^>]*action="\/changelog\/archive" method="get"/);
  const hit = renderChangelogArchive(cfg, { q: ["<script>sticky"] }, list);
  assert.doesNotMatch(hit, /<script>sticky/);
  const found = renderChangelogArchive(cfg, { q: "sticky" }, list);
  assert.match(found, /1 of 2 releases mention “sticky”/);
  assert.match(renderChangelogArchive(cfg, { q: "zzz" }, list), /Nothing matches/);
  assert.match(
    renderChangelogArchive(cfg),
    /<h1>Changelog archive<\/h1>/,
    "renders from the real changelog",
  );
});

test("terms link the source repository now that it is public", () => {
  assert.match(renderTerms(cfg, null as never, false), /github\.com\/watispro1\/aegis-discord-bot/);
});
