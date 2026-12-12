/**
 * Website redesign (4.6.0): the header and footer, the home page's calls to
 * action, the shared closing call to action, the short-link redirects and
 * the CSS minifier that serves /assets/site.css.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import express from "express";
import { NAV, navGroups, layout } from "../src/web/layout";
import { renderHome, renderPricing, type SiteConfig } from "../src/web/pages";
import { endNote } from "../src/web/pages/shared";
import { registerSiteRoutes } from "../src/web/siteRoutes";
import { minifyCss } from "../src/web/theme/minify";
import { styles } from "../src/web/theme";
import { VERSION } from "../src/version";

const cfg: SiteConfig = {
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  supportUrl: "https://discord.gg/abc",
  version: VERSION,
  contactEmail: "",
  assetVersion: "t",
};
const stats = { guilds: 3, users: 10, commands: 80, ping: 40, uptime: 60_000 };

const shell = layout({
  title: "T",
  description: "D",
  path: "/x",
  body: "<p>x</p>",
  inviteUrl: cfg.inviteUrl,
  supportUrl: cfg.supportUrl,
  version: VERSION,
});

test("header: four links, Help and Updates menus, no More menu, inside a header landmark", () => {
  assert.deepEqual(
    NAV.map((n) => n.href),
    ["/features", "/commands", "/docs", "/pricing"],
  );
  const groups = navGroups("#");
  assert.deepEqual(
    groups.map((g) => g.label),
    ["Help", "Updates"],
  );
  assert.ok(
    groups[0].items.some((i) => i.href === "/why"),
    "Why Thalor is under Help",
  );
  assert.match(shell, /<header class="site-header">\s*<nav class="nav" aria-label="Main">/);
  assert.ok(!shell.includes(">More<"), "no More menu");
  assert.ok(shell.includes('<body class="site-body">'));
});

test("mobile menu offers Add to Discord, the dashboard and the support server", () => {
  const ctas = shell.match(/<li class="nav-mobile-cta">[\s\S]*?<\/li>/g) ?? [];
  assert.equal(ctas.length, 3);
  assert.ok(ctas[2].includes('href="https://discord.gg/abc"'));
});

test("footer: labelled Product, Help, Updates and Legal columns; no theme buttons, API or Back to top", () => {
  const footer = shell.slice(shell.indexOf('<footer class="site">'));
  for (const id of ["footer-product", "footer-help", "footer-updates", "footer-legal"]) {
    assert.match(footer, new RegExp(`<nav class="footer-col" aria-labelledby="${id}">`));
  }
  for (const href of ["/terms", "/privacy", "/refunds", "/changelog/archive", "/why", "/premium"]) {
    assert.ok(footer.includes(`href="${href}"`), href);
  }
  assert.ok(
    !footer.includes("footer-themes") &&
      !footer.includes("/api/stats") &&
      !footer.includes("Back to top"),
  );
});

test("home: Add to Discord is the one primary button, with the dashboard and support server beside it", () => {
  const html = renderHome(cfg, stats, true);
  const start = html.indexOf('<section class="home-hero"');
  const hero = html.slice(start, html.indexOf("</section>", start));
  assert.match(
    hero,
    /<div class="btn-row">\s*<a class="btn" href="https:\/\/discord\.com[^"]*">Add to Discord<\/a>\s*<a class="btn ghost" href="\/dashboard">Open dashboard<\/a>/,
  );
  assert.ok(
    hero.includes(
      'href="https://discord.gg/abc" rel="noopener noreferrer">Join the support server</a>',
    ),
  );
  assert.ok(html.includes('<ul class="home-highlights">'), "what sets it apart");
  for (const href of ["/features#incident", "/features#trust", "/features#dashboard"])
    assert.ok(html.includes(`href="${href}"`), href);
  assert.ok(!html.includes('aria-hidden="true">A</div>'), "no old Aegis letter");
  assert.ok(!/\sstyle=/.test(html), "no inline styles");
  for (const tag of html.match(/<script[^>]*>/g) ?? [])
    assert.ok(/\ssrc=|type="application\/ld\+json"/.test(tag), `inline script: ${tag}`);
});

test("closing call to action: Add to Discord, dashboard and support server; Pricing uses it", () => {
  const note = endNote(cfg, "Go");
  assert.match(note, /^<aside class="end-note" aria-label="Get started">/);
  assert.ok(
    note.includes('href="/dashboard">Open dashboard</a>') && note.includes(">Support server</a>"),
  );
  const pricing = renderPricing(cfg, null, false);
  assert.ok(pricing.includes('class="end-note"'));
  assert.ok(!/leveling|100% free|Quantitative/i.test(pricing), "no stale pricing claims");
});

test("short links: /discord, /docs/<section>, /plans and /upgrade", async () => {
  const app = express();
  registerSiteRoutes(app, {
    origin: "",
    inviteUrl: cfg.inviteUrl,
    supportUrl: cfg.supportUrl,
    sitemap: [],
  });
  const server = app.listen(0);
  try {
    const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    const go = (p: string) => fetch(base + p, { redirect: "manual" });
    let r = await go("/discord");
    assert.equal(r.status, 302);
    assert.equal(r.headers.get("location"), "https://discord.gg/abc");
    r = await go("/docs/Quickstart");
    assert.equal(r.status, 301);
    assert.equal(r.headers.get("location"), "/docs#quickstart");
    for (const p of ["/plans", "/upgrade"])
      assert.equal((await go(p)).headers.get("location"), "/pricing");
  } finally {
    server.close();
  }
  const bare = express();
  registerSiteRoutes(bare, {
    origin: "",
    inviteUrl: "#",
    supportUrl: "javascript:alert(1)",
    sitemap: [],
  });
  const s2 = bare.listen(0);
  try {
    const r = await fetch(`http://127.0.0.1:${(s2.address() as AddressInfo).port}/discord`, {
      redirect: "manual",
    });
    assert.equal(r.headers.get("location"), "/support", "only https invites are followed");
  } finally {
    s2.close();
  }
});

test("minifyCss: drops comments and whitespace, keeps strings, descendant pseudo-classes and calc spacing", () => {
  assert.equal(minifyCss("/* a */\n.a  >  .b {\n  color: red;\n}\n"), ".a >.b{color: red}");
  assert.equal(
    minifyCss('.x::before { content: "a  /* b */  c"; }'),
    '.x::before{content: "a  /* b */  c"}',
  );
  assert.equal(
    minifyCss("a :focus-visible { width: calc(100% - 2rem); }"),
    "a :focus-visible{width: calc(100% - 2rem)}",
  );
  assert.equal(
    minifyCss("@media (max-width: 640px) and (pointer: coarse) { .a, .b { x: 1 } }"),
    "@media (max-width: 640px) and (pointer: coarse){.a,.b{x: 1}}",
  );
  const min = minifyCss(styles);
  assert.ok(min.length < styles.length * 0.9, "at least 10% smaller");
  assert.equal((min.match(/\{/g) ?? []).length, (min.match(/\}/g) ?? []).length, "braces balance");
  assert.ok(!min.includes("/*"), "no comments left");
});
