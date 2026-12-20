/** Website 1.0.0: the site-v2 design layer, /vote, the Website changelog type and its version check, and the framework changelog. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { layout, navGroups } from "../src/web/layout";
import { renderHome } from "../src/web/pages";
import { renderVote, topggVoteHref } from "../src/web/pages/vote";
import { renderWebsiteChangelog, renderChangelog } from "../src/web/pages/changelog";
import { changelogJson, getFrameworkChangelog, getWebsiteChangelog } from "../src/web/changelog";
import { ROUTES, SUGGESTABLE, PAGE_UPDATED } from "../src/web/siteRouteTable";
import { ROUTES as SMOKE_ROUTES } from "../scripts/smoke-web-lib";
import { cssSiteV2 } from "../src/web/theme/siteV2";
import { minifyCss } from "../src/web/theme/minify";
import { collect, mismatches } from "../scripts/check-versions";
import { VERSION, WEBSITE_VERSION } from "../src/version";
import { STREAK_MAX_PERCENT } from "../src/services/topggStreaks";

const ROOT = join(__dirname, "..");
const cfg = {
  inviteUrl: "https://discord.com/oauth2/authorize?client_id=1",
  supportUrl: "https://discord.gg/abc",
  version: VERSION,
  contactEmail: "",
  assetVersion: "abc123",
};
const stats = { guilds: 1234, users: 50000, commands: 84, ping: 40, uptime: 3_600_000 };

const shell = (app: boolean) =>
  layout({
    title: "t",
    description: "d",
    path: "/x",
    body: "<p>x</p>",
    inviteUrl: cfg.inviteUrl,
    supportUrl: cfg.supportUrl,
    version: cfg.version,
    assetVersion: "abc123",
    app,
  });

test("site-v2.css is linked after site.css on public pages only, with the asset version", () => {
  const site = shell(false);
  const a = site.indexOf('href="/assets/site.css?v=abc123"');
  const b = site.indexOf('href="/assets/site-v2.css?v=abc123"');
  assert.ok(a > 0 && b > a, "public pages load the layer after the base stylesheet");
  assert.ok(!shell(true).includes("site-v2.css"), "the signed-in dashboard does not load it");
});

test("site-v2 layer: token based, scoped to the public site, minifies, respects reduced motion", () => {
  assert.ok(cssSiteV2.length < 20_000, "stays small");
  assert.doesNotMatch(cssSiteV2, /@import|url\(\s*["']?https?:/, "no web fonts or remote assets");
  assert.match(cssSiteV2, /@media \(prefers-reduced-motion: reduce\)/);
  assert.match(cssSiteV2, /:focus-visible/);
  assert.match(cssSiteV2, /prefers-reduced-transparency: reduce/);
  // Every rule that is not a token block or a page-specific class targets the public site.
  assert.doesNotMatch(cssSiteV2, /(^|\})\s*\.app-body/m, "never styles the dashboard");
  const min = minifyCss(cssSiteV2);
  assert.ok(min.length < cssSiteV2.length);
  assert.equal((min.match(/\{/g) ?? []).length, (min.match(/\}/g) ?? []).length, "balanced braces");
});

test("home hero: the at-a-glance numbers, live server count and the h1 copy are kept", () => {
  const html = renderHome(cfg, stats, true);
  const start = html.indexOf('<section class="home-hero"');
  const hero = html.slice(start, html.indexOf("</section>", start));
  assert.ok(hero.includes("Keep your Discord server safe and friendly."));
  assert.match(hero, /<dl class="hero-stats" aria-label="Thalor at a glance">/);
  assert.match(hero, /<dt>Servers<\/dt><dd data-live="guilds">1,234<\/dd>/);
  assert.match(hero, /<dt>Commands<\/dt><dd>\d+<\/dd>/);
  assert.match(hero, /<dt>Price<\/dt><dd>Free<\/dd>/);
});

test("/vote: perk numbers from the bot's config, vote link, FAQ data, routed and in the sitemap", () => {
  const html = renderVote(
    cfg,
    { coins: 200, weekendMultiplier: 2 },
    "https://top.gg/bot/1234567890/vote",
  );
  assert.ok(html.includes("<h1>Vote for Thalor</h1>"));
  assert.ok(
    html.includes(
      'href="https://top.gg/bot/1234567890/vote" rel="noopener noreferrer">Vote on top.gg</a>',
    ),
  );
  assert.ok(html.includes("200 coins"));
  assert.ok(html.includes("400 coins"), "weekend amount");
  assert.ok(html.includes(`+${STREAK_MAX_PERCENT}%`));
  assert.ok(html.includes("12 hours"));
  assert.ok(html.includes("/vote reminder:on"));
  assert.ok(html.includes('"@type":"FAQPage"'));
  assert.ok(html.includes('<link rel="canonical"'));
  const off = renderVote(cfg, { coins: 0, weekendMultiplier: 2 }, "https://top.gg/bot/1/vote");
  assert.ok(off.includes("Off on this copy"));
  assert.ok(!off.includes("400 coins"));
  assert.equal(topggVoteHref("1234567890"), "https://top.gg/bot/1234567890/vote");
  assert.equal(topggVoteHref(""), "https://top.gg/search?q=Thalor");
  assert.equal(topggVoteHref("<script>"), "https://top.gg/search?q=Thalor");
  assert.ok(ROUTES.some((r) => r.path === "/vote"));
  assert.ok(SUGGESTABLE.some((s) => s.href === "/vote"));
  assert.match(PAGE_UPDATED["/vote"], /^\d{4}-\d{2}-\d{2}$/);
  assert.ok(SMOKE_ROUTES.some(([p, s]) => p === "/vote" && s === 200));
  assert.ok(
    navGroups("#")[0].items.some((i) => i.href === "/vote"),
    "in the Help menu",
  );
});

test("Website changelog: WEBSITE_CHANGELOG.md 1.0.0 matches WEBSITE_VERSION and renders /changelog/website", () => {
  const log = getWebsiteChangelog();
  assert.equal(WEBSITE_VERSION, "1.0.0");
  assert.equal(log.releases[0]?.version, WEBSITE_VERSION);
  assert.equal(log.releases[0]?.date, "2026-12-19");
  assert.ok(log.releases[0].summary.length >= 3 && log.releases[0].summary.length <= 8);
  const html = renderWebsiteChangelog(cfg);
  assert.match(
    html,
    /<a class="cl-product-tab" href="\/changelog\/website" aria-current="page">Website/,
  );
  assert.ok(
    html.includes("What&#39;s new on the website") || html.includes("What's new on the website"),
  );
  assert.ok(ROUTES.some((r) => r.path === "/changelog/website"));
  assert.ok(SMOKE_ROUTES.some(([p, s]) => p === "/changelog/website" && s === 200));
  // The product filter on every changelog page offers Website, between Dashboard and Framework.
  const bot = renderChangelog(cfg);
  const tabs = bot.slice(
    bot.indexOf('<nav class="cl-product"'),
    bot.indexOf("</nav>", bot.indexOf('<nav class="cl-product"')),
  );
  const order = ["Bot", "Dashboard", "Website", "Framework"].map((t) => tabs.indexOf(`>${t}`));
  assert.ok(
    order.every((i, n) => i > 0 && (n === 0 || i > order[n - 1])),
    "Bot, Dashboard, Website, Framework",
  );
  const json = changelogJson("https://x.test");
  assert.equal((json.website[0] as { version: string; url: string }).version, "1.0.0");
  assert.equal((json.website[0] as { url: string }).url, "https://x.test/changelog/website#v1.0.0");
  const updates = navGroups("#").find((g) => g.label === "Updates")!.items;
  assert.ok(updates.some((i) => i.href === "/changelog/website"));
});

test("check:versions covers the website", () => {
  const groups = collect(ROOT);
  assert.deepEqual(mismatches(groups), []);
  assert.deepEqual(
    groups.website.map((f) => f.value),
    ["1.0.0", "1.0.0", "1.0.0"],
  );
});

test("Dockerfile ships every changelog the site renders", () => {
  const docker = readFileSync(join(ROOT, "Dockerfile"), "utf8");
  for (const f of [
    "CHANGELOG.md",
    "DASHBOARD_CHANGELOG.md",
    "FRAMEWORK_CHANGELOG.md",
    "WEBSITE_CHANGELOG.md",
  ]) {
    assert.match(docker, new RegExp(`COPY [^\\n]*${f.replace(".", "\\.")}`), f);
  }
});

test("framework changelog: 0.6.0 from upstream, and how Thalor uses 0.5.0 (plugin health)", () => {
  const fw = getFrameworkChangelog();
  assert.deepEqual(
    fw.releases.slice(0, 2).map((r) => r.version),
    ["0.6.0", "0.5.0"],
  );
  const v060 = [...fw.releases[0].notes, ...fw.releases[0].sections.flatMap((s) => s.items)].join(
    " ",
  );
  assert.ok(v060.includes("Thalor 4.8.0 still runs 0.5.0"));
  assert.ok(v060.includes("defineServiceKey"));
  const v050 = fw.releases[1].notes.join(" ");
  for (const needle of [
    "Thalor 4.7.0",
    "framework.health()",
    "/developer stats",
    "formatHealth",
    "drainTimeoutMs",
  ]) {
    assert.ok(v050.includes(needle), needle);
  }
  const pkg = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8")) as {
    dependencies: Record<string, string>;
  };
  assert.equal(pkg.dependencies.mythicalpluginmk3, "^0.5.0", "the dependency is not changed");
});
