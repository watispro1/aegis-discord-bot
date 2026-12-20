/**
 * Dashboard 3.1: Votes page (top.gg claims, streak leaderboard, vote bonus
 * switch), Mod team page (actions per moderator by type, memory and Mongo
 * data sources), Settings search (no-JS page and live .json), overview
 * Shortcuts, the phone bottom bar and the dashboard-plus assets. Every new
 * route is behind the guild guard (Manage Server) and the switch behind CSRF;
 * dashboardAuthz.test.ts also walks them with every other route.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express from "express";
import { createDashboardRouter } from "../src/web/dashboard/router";
import { readDashboardConfig } from "../src/web/dashboard/config";
import { memorySessionStore } from "../src/web/dashboard/sessions";
import { memoryAuditStore } from "../src/web/dashboard/audit";
import { cookieNames, csrfToken, signSessionId } from "../src/web/dashboard/security";
import type { BotView } from "../src/web/dashboard/botView";
import type { DashboardData } from "../src/web/dashboard/data";
import { memoryDashboardExtras } from "../src/web/dashboard/extras";
import { memoryEconomy } from "../src/services/economyService";
import { memoryVoteStore } from "../src/services/topggVotes";
import { votesDashboard, compareVoters, type VoterRow } from "../src/web/dashboard/votesData";
import {
  buildModTeamStats,
  memoryModTeam,
  modTeamDays,
  mongoModTeam,
} from "../src/web/dashboard/modTeamData";
import { searchSettings, settingsIndex, settingsQuery } from "../src/web/dashboard/settingsSearch";
import { dashboardPlusCss, dashboardPlusScript } from "../src/web/dashboard/plusAssets";
import {
  BOTTOM_NAV,
  MODULE_NAV,
  bottomNav,
  shell,
  type GuildContext,
} from "../src/web/dashboard/views/layout";
import { OVERVIEW_SHORTCUTS, shortcutsCard } from "../src/web/dashboard/views/overview";
import type { SiteConfig } from "../src/web/pages";

const USER = "900000000000000001";
const OTHER_USER = "900000000000000009";
const GUILD = "800000000000000001";
const OTHER_GUILD = "800000000000000002";
const MOD_A = "910000000000000001";
const MOD_B = "910000000000000002";
const VOTER_A = "920000000000000001";
const VOTER_B = "920000000000000002";
const SECRET = "p".repeat(64);
const site: SiteConfig = {
  inviteUrl: "#",
  supportUrl: "",
  version: "test",
  contactEmail: "",
  assetVersion: "t",
};
const NOW = Date.now();
const HOUR = 3_600_000;

const bot: BotView = {
  hasGuild: (id) => id === GUILD || id === OTHER_GUILD,
  guild: (id) =>
    id === GUILD || id === OTHER_GUILD
      ? { id, name: "Test", memberCount: 10, iconUrl: null }
      : null,
  memberCanManage: async (g, u) => g === GUILD && u === USER,
  memberHasPermission: async () => true,
  textChannels: () => [],
  hiddenChannelIds: () => new Set(),
  roles: () => [],
  viewerRoleLimit: async () => ({ ownerId: "1", topPosition: 5 }),
  userName: (id) => (id === MOD_A ? "alice" : id === VOTER_A ? "voter-a" : null),
};

const eco = memoryEconomy();
const voteRecords = memoryVoteStore();
const modTeam = memoryModTeam([
  { guildId: GUILD, moderatorId: MOD_A, action: "warn", createdAt: new Date(NOW - 2 * HOUR) },
  { guildId: GUILD, moderatorId: MOD_A, action: "warn", createdAt: new Date(NOW - 3 * HOUR) },
  { guildId: GUILD, moderatorId: MOD_A, action: "ban", createdAt: new Date(NOW - 50 * HOUR) },
  { guildId: GUILD, moderatorId: MOD_B, action: "timeout", createdAt: new Date(NOW - 5 * HOUR) },
  { guildId: GUILD, moderatorId: MOD_B, action: "kick", createdAt: new Date(NOW - 20 * 24 * HOUR) },
  {
    guildId: GUILD,
    moderatorId: MOD_B,
    action: "ban",
    createdAt: new Date(NOW - 4 * HOUR),
    revoked: true,
  },
  { guildId: OTHER_GUILD, moderatorId: MOD_B, action: "ban", createdAt: new Date(NOW - HOUR) },
]);
const audit = memoryAuditStore();
let server: Server,
  url = "",
  cookie = "",
  csrf = "",
  otherCookie = "";

before(async () => {
  await eco.service.updateConfig(GUILD, { enabled: true });
  // Two claims by A (streak 3), one by B (streak lapsed), one in another server.
  voteRecords.rows.set(VOTER_A, {
    userId: VOTER_A,
    lastVoteAt: new Date(NOW - 2 * HOUR),
    weekend: false,
    votes: 9,
    perkAmount: 0,
    perkPending: false,
    perkGuildId: GUILD,
    streak: 3,
    bestStreak: 5,
  });
  voteRecords.rows.set(VOTER_B, {
    userId: VOTER_B,
    lastVoteAt: new Date(NOW - 60 * HOUR),
    weekend: false,
    votes: 2,
    perkAmount: 0,
    perkPending: false,
    perkGuildId: GUILD,
    streak: 2,
    bestStreak: 2,
  });
  await eco.service.grant(GUILD, VOTER_A, 200, "top.gg vote");
  await eco.service.grant(GUILD, VOTER_A, 220, "top.gg vote");
  await eco.service.grant(GUILD, VOTER_B, 200, "top.gg vote");
  await eco.service.grant(OTHER_GUILD, VOTER_B, 999, "top.gg vote");

  const config = readDashboardConfig({
    DISCORD_APPLICATION_ID: "123456789012345678",
    DISCORD_CLIENT_SECRET: "x",
    DASHBOARD_SESSION_SECRET: SECRET,
    DASHBOARD_REDIRECT_URI: "http://127.0.0.1/dashboard/callback",
  });
  assert.ok(config);
  const sessions = memorySessionStore();
  const mk = async (sid: string, userId: string) => {
    const now = Date.now();
    await sessions.create(sid, {
      userId,
      username: "aj",
      globalName: "AJ",
      avatar: null,
      accessToken: "t",
      tokenExpiresAt: new Date(now + 1e9),
      guilds: [
        { id: GUILD, name: "Test", icon: null, owner: false, permissions: "32" },
        { id: OTHER_GUILD, name: "Other", icon: null, owner: false, permissions: "0" },
      ],
      guildsFetchedAt: new Date(now),
      createdAt: new Date(now),
      expiresAt: new Date(now + 1e9),
    });
    return `${cookieNames(config.secureCookies).session}=${encodeURIComponent(signSessionId(SECRET, sid))}`;
  };
  cookie = await mk("session-id-for-plus-tests-0000001", USER);
  otherCookie = await mk("session-id-for-plus-tests-0000002", OTHER_USER);
  csrf = csrfToken(SECRET, "session-id-for-plus-tests-0000001");
  const app = express();
  const extras = memoryDashboardExtras({ economy: eco.service });
  app.use(
    "/dashboard",
    createDashboardRouter({
      site,
      config,
      bot,
      data: { loadSettings: async () => ({}) } as unknown as DashboardData,
      sessions,
      audit,
      extras,
      votes: votesDashboard(eco.service, voteRecords),
      modTeam,
      now: () => NOW,
      limits: { auth: 1000, post: 1000, page: 5000, adjust: 1000, export: 1000 },
    }),
  );
  server = app.listen(0);
  await new Promise((r) => server.once("listening", r));
  url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => {
  server.close();
});

const get = (p: string, c: string | null = cookie, headers: Record<string, string> = {}) =>
  fetch(url + p, { redirect: "manual", headers: { ...(c ? { Cookie: c } : {}), ...headers } });
const post = (p: string, form: Record<string, string>, withCsrf = true) =>
  fetch(url + p, {
    method: "POST",
    redirect: "manual",
    headers: { Cookie: cookie, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(withCsrf ? { _csrf: csrf, ...form } : form).toString(),
  });
const NEW_PAGES = [
  `/dashboard/${GUILD}/votes`,
  `/dashboard/${GUILD}/modteam`,
  `/dashboard/${GUILD}/settings/search?q=log`,
  `/dashboard/${GUILD}/settings/search.json?q=log`,
];

test("new pages need a session and Manage Server on that server", async () => {
  for (const p of NEW_PAGES) {
    const anon = await get(p, null);
    assert.equal(anon.status, 302, `signed out: ${p}`);
    assert.match(anon.headers.get("location") ?? "", /^\/dashboard/);
    const notManager = await get(p, otherCookie);
    assert.equal(notManager.status, 403, `not a manager: ${p}`);
    const otherServer = await get(p.replace(GUILD, OTHER_GUILD));
    assert.equal(otherServer.status, 403, `another server: ${p}`);
    assert.equal((await get(p)).status, 200, `manager: ${p}`);
  }
});

test("votes: claims, coins, voters and a streak leaderboard from this server only", async () => {
  const data = await votesDashboard(eco.service, voteRecords).overview(GUILD, NOW);
  assert.equal(data.claims, 3);
  assert.equal(data.coins, 620);
  assert.equal(data.voters, 2);
  assert.equal(data.activeStreaks, 1, "B's streak lapsed (last vote 60 hours ago)");
  assert.deepEqual(
    data.leaderboard.map((r) => [r.userId, r.streak, r.bestStreak, r.claims]),
    [
      [VOTER_A, 3, 5, 2],
      [VOTER_B, 0, 2, 1],
    ],
  );
  assert.equal(data.perDay.length, 30);
  assert.equal(data.perDay.at(-1), 3, "today's claims land on the last day");
  assert.equal(data.bonusEnabled, true);
  const html = await (await get(`/dashboard/${GUILD}/votes`)).text();
  assert.match(html, /Streak leaderboard/);
  assert.match(html, /voter-a/);
  assert.match(html, /Turn the vote bonus off/);
  assert.match(html, /data-nav-key="votes"[^>]*aria-current="page"/);
  assert.doesNotMatch(html, /style="|onclick=/);
});

test("votes: the bonus switch needs CSRF, saves voteBonusEnabled and is audited", async () => {
  assert.equal(
    (await post(`/dashboard/${GUILD}/votes/bonus`, { enabled: "off" }, false)).status,
    403,
  );
  assert.equal((await eco.service.config(GUILD)).voteBonusEnabled, true);
  const off = await post(`/dashboard/${GUILD}/votes/bonus`, { enabled: "off" });
  assert.equal(off.status, 303);
  assert.match(off.headers.get("location") ?? "", /\/votes\?notice=vote-bonus-off$/);
  assert.equal((await eco.service.config(GUILD)).voteBonusEnabled, false);
  assert.equal(
    (await eco.service.config(OTHER_GUILD)).voteBonusEnabled,
    true,
    "only this server changes",
  );
  const html = await (await get(`/dashboard/${GUILD}/votes?notice=vote-bonus-off`)).text();
  assert.match(html, /Vote bonus is off here/);
  assert.match(html, /Turn the vote bonus on/);
  const on = await post(`/dashboard/${GUILD}/votes/bonus`, { enabled: "on" });
  assert.match(on.headers.get("location") ?? "", /notice=vote-bonus-on/);
  assert.equal((await eco.service.config(GUILD)).voteBonusEnabled, true);
  const actions = (await audit.list(GUILD, { page: 1, perPage: 50 })).items.map((e) => e.action);
  assert.equal(actions.filter((a) => a === "votes.bonus").length, 2);
});

test("votes: leaderboard order is live streak, best streak, votes, then the latest vote", () => {
  const row = (
    userId: string,
    streak: number,
    bestStreak: number,
    votes: number,
    at: number,
  ): VoterRow => ({
    userId,
    streak,
    bestStreak,
    votes,
    lastVoteAt: new Date(at),
    claims: 1,
    coins: 1,
  });
  const rows = [
    row("a", 0, 9, 9, 1),
    row("b", 2, 2, 2, 1),
    row("c", 2, 3, 1, 1),
    row("d", 2, 3, 1, 5),
  ].sort(compareVoters);
  assert.deepEqual(
    rows.map((r) => r.userId),
    ["d", "c", "b", "a"],
  );
});

test("mod team: actions per moderator by type, range-limited, revoked and other servers left out", async () => {
  const s30 = await modTeam.stats(GUILD, 30, NOW);
  assert.equal(s30.total, 5);
  assert.equal(s30.moderators, 2);
  assert.deepEqual(
    s30.rows.map((r) => [r.moderatorId, r.total]),
    [
      [MOD_A, 3],
      [MOD_B, 2],
    ],
  );
  assert.deepEqual(s30.rows[0].byType, { warn: 2, ban: 1 });
  assert.equal(s30.types[0], "warn");
  const s7 = await modTeam.stats(GUILD, 7, NOW);
  assert.deepEqual(
    s7.rows.map((r) => [r.moderatorId, r.total]),
    [
      [MOD_A, 3],
      [MOD_B, 1],
    ],
    "the 20-day-old kick drops out",
  );
  assert.equal(modTeamDays("90"), 90);
  assert.equal(modTeamDays("365"), 30);
  assert.equal(modTeamDays(["7"]), 30);
  const html = await (await get(`/dashboard/${GUILD}/modteam?days=7`)).text();
  assert.match(html, /Per moderator/);
  assert.match(html, /alice/);
  assert.match(html, /<span class="btn sm" aria-current="page">7 days<\/span>/);
  assert.match(html, /cases\?moderator=910000000000000001/);
  assert.match(html, /<th scope="col" class="num">Warns<\/th>/);
  assert.doesNotMatch(html, /style="|onclick=/);
});

test("mod team: Mongo version groups cases by moderator and action and warnings as warn, scoped and range-limited", async () => {
  const pipelines: Array<{ model: string; pipeline: object[] }> = [];
  const fake = (model: string, rows: unknown[]) => ({
    aggregate: (pipeline: object[]) => {
      pipelines.push({ model, pipeline });
      return { exec: async () => rows };
    },
  });
  const at = new Date(NOW - HOUR);
  const src = mongoModTeam({
    cases: fake("cases", [
      { _id: { m: MOD_A, a: "ban" }, n: 2, last: at },
      { _id: { m: MOD_B, a: "timeout" }, n: 1, last: at },
    ]),
    warnings: fake("warnings", [{ _id: { m: MOD_B }, n: 4, last: at }]),
  });
  const s = await src.stats(GUILD, 7, NOW);
  assert.deepEqual(
    s.rows.map((r) => [r.moderatorId, r.total, r.byType]),
    [
      [MOD_B, 5, { timeout: 1, warn: 4 }],
      [MOD_A, 2, { ban: 2 }],
    ],
  );
  assert.equal(pipelines.length, 2);
  for (const { pipeline } of pipelines) {
    const match = (
      pipeline[0] as { $match: { guildId: string; createdAt: { $gte: Date }; revoked: unknown } }
    ).$match;
    assert.equal(match.guildId, GUILD);
    assert.equal(match.createdAt.$gte.getTime(), NOW - 7 * 24 * HOUR);
    assert.deepEqual(match.revoked, { $ne: true });
  }
  assert.equal(buildModTeamStats([], 30).total, 0);
});

test("settings search: works without JavaScript (GET form) and ranks title matches first", async () => {
  assert.equal(settingsQuery("  log   channel  "), "log channel");
  assert.equal(settingsQuery(["x"]), "");
  assert.equal(settingsQuery("x".repeat(200)).length, 64);
  const hits = searchSettings("log chan", GUILD);
  assert.equal(hits[0].title, "Log channel");
  assert.equal(hits[0].href, `/dashboard/${GUILD}/settings/logging#f-loggingChannelId`);
  assert.ok(searchSettings("warn exp", GUILD).some((h) => h.title === "Warning expiry"));
  assert.ok(searchSettings("autorole", GUILD).some((h) => h.title === "Auto role for new members"));
  assert.ok(searchSettings("vote", GUILD).some((h) => h.href.endsWith("/votes")));
  assert.deepEqual(searchSettings("zzzz-nothing", GUILD), []);
  assert.deepEqual(searchSettings("", GUILD), []);
  for (const e of settingsIndex())
    assert.match(e.href, /^\/[a-z/#A-Z_-]*$/, `${e.title} links inside the server`);
  for (const g of MODULE_NAV)
    for (const i of g.items)
      assert.ok(
        settingsIndex().some((e) => e.title === i.label),
        `${i.label} is searchable`,
      );

  const page = await get(`/dashboard/${GUILD}/settings/search?q=blocked+words`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(
    html,
    /<form class="search-row settings-search" method="get" action="\/dashboard\/800000000000000001\/settings\/search"/,
  );
  assert.match(
    html,
    /href="\/dashboard\/800000000000000001\/settings\/automod#f-words_list">Blocked words<\/a>/,
  );
  assert.match(
    html,
    /data-settings-search-url="\/dashboard\/800000000000000001\/settings\/search.json"/,
  );
  assert.match(html, /value="blocked words"/);
  const escaped = await (await get(`/dashboard/${GUILD}/settings/search?q=%3Cscript%3E`)).text();
  assert.doesNotMatch(escaped, /<script>/);
  assert.match(escaped, /No setting matches/);
});

test("settings search: the .json route answers live results, never cached", async () => {
  const res = await get(`/dashboard/${GUILD}/settings/search.json?q=ticket`, cookie, {
    Accept: "application/json",
  });
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /application\/json/);
  assert.match(res.headers.get("cache-control") ?? "", /no-store/);
  const body = (await res.json()) as { q: string; hits: Array<{ title: string; href: string }> };
  assert.equal(body.q, "ticket");
  assert.ok(body.hits.some((h) => h.title === "Ticket auto-close"));
  for (const h of body.hits) assert.match(h.href, /^\/dashboard\/800000000000000001(\/|$)/);
  const empty = (await (await get(`/dashboard/${GUILD}/settings/search.json`)).json()) as {
    hits: unknown[];
  };
  assert.deepEqual(empty.hits, []);
});

test("overview Shortcuts (not 'Quick actions') link to the 3.1 pages", () => {
  const html = shortcutsCard(`/dashboard/${GUILD}`);
  assert.match(html, /<h2 id="shortcuts-h">Shortcuts<\/h2>/);
  assert.doesNotMatch(html, /Quick actions/);
  for (const s of OVERVIEW_SHORTCUTS)
    assert.ok(html.includes(`href="/dashboard/${GUILD}${s.href}"`), s.label);
  for (const p of ["/settings/search", "/modteam", "/votes"])
    assert.ok(
      OVERVIEW_SHORTCUTS.some((s) => s.href === p),
      p,
    );
});

test("phone bottom bar and dashboard-plus assets are on every server page", () => {
  const ctx: GuildContext = {
    guild: { id: GUILD, name: "Test", memberCount: 3 },
    viewer: { userId: USER, username: "aj", globalName: null, csrf: "c" },
    nameOf: () => null,
  };
  const page = shell(site, {
    title: "x",
    path: "/x",
    body: "",
    viewer: ctx.viewer,
    guild: ctx,
    active: "modteam",
  });
  assert.match(page, /<link rel="stylesheet" href="\/assets\/dashboard-plus.css\?v=t">/);
  assert.match(page, /<script src="\/assets\/dashboard-plus.js\?v=t" defer><\/script>/);
  assert.match(page, /<nav class="bottom-nav" aria-label="Quick navigation">/);
  assert.match(
    page,
    /href="\/dashboard\/800000000000000001\/members" aria-current="page"/,
    "Mod team lights up Members",
  );
  assert.match(page, /data-bottom-menu/);
  assert.equal(BOTTOM_NAV.length, 4);
  assert.equal((bottomNav(ctx, "overview").match(/aria-current/g) ?? []).length, 1);
  const noScripts = shell(site, { title: "x", path: "/x", body: "", scripts: false });
  assert.doesNotMatch(noScripts, /dashboard-plus.js/);
  // Light: small, no frameworks, no inline handlers, phone-only bar.
  assert.ok(dashboardPlusCss.length < 6000, `css ${dashboardPlusCss.length} bytes`);
  assert.ok(dashboardPlusScript.length < 4000, `js ${dashboardPlusScript.length} bytes`);
  assert.match(dashboardPlusCss, /\.bottom-nav \{ display: none; \}/);
  assert.match(dashboardPlusCss, /@media \(max-width: 760px\)/);
  assert.doesNotMatch(
    dashboardPlusScript,
    /eval\(|new Function|innerHTML = [^'(]*h\.title|import\(/,
  );
  assert.match(dashboardPlusScript, /credentials: 'same-origin'/);
  assert.doesNotThrow(() => new Function(dashboardPlusScript));
});
