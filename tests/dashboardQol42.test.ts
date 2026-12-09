/** Dashboard 4.2 QoL: return-to-page login, error-page links, notices, pager, activity CSV, search input, client polish. */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express, { type Request } from "express";
import { PermissionFlagsBits } from "discord.js";
import { HOST_RETURN_COOKIE, RETURN_COOKIE, loginHref, returnPathFromReferer, safeReturnPath } from "../src/web/dashboard/returnTo";
import { errorPageLinks, sessionEndsAt } from "../src/web/dashboard/routes/context";
import { SESSION_IDLE_MS } from "../src/web/dashboard/security";
import { renderError, renderLanding } from "../src/web/dashboard/views/public";
import { noticeFor } from "../src/web/dashboard/views/notices";
import { settingsNotice } from "../src/web/dashboard/routes/settings";
import { actionBadgeClass } from "../src/web/dashboard/views/overviewParts";
import { auditGroup, auditLabel } from "../src/web/dashboard/views/activity";
import { ACTIVITY_CSV_COLUMNS, activityToCsv } from "../src/web/dashboard/activityCsv";
import { pagerNav } from "../src/web/dashboard/views/parts";
import { describeFilter } from "../src/web/dashboard/views/cases";
import { searchQuery } from "../src/web/dashboard/extrasValidation";
import { premiumSource } from "../src/web/dashboard/views/premium";
import { discordChannelHref, discordUserLink, shell, notice } from "../src/web/dashboard/views/layout";
import { insertButtons, MESSAGE_TOKENS, Form } from "../src/web/dashboard/views/form";
import { dashboardScript } from "../src/web/dashboard/client";
import { APP_CHROME, userMenu } from "../src/web/dashboard/views/appChrome";
import { styles } from "../src/web/theme";
import { createDashboardRouter } from "../src/web/dashboard/router";
import { readDashboardConfig } from "../src/web/dashboard/config";
import { memorySessionStore } from "../src/web/dashboard/sessions";
import { AUDIT_KINDS, auditKindPattern, memoryAuditStore, parseAuditFilter } from "../src/web/dashboard/audit";
import type { BotView } from "../src/web/dashboard/botView";
import type { DashboardData } from "../src/web/dashboard/data";
import type { SiteConfig } from "../src/web/pages";
import type { Entitlement } from "../src/services/premiumState";

const site: SiteConfig = { inviteUrl: "#", supportUrl: "https://discord.gg/aegis", version: "test", contactEmail: "", assetVersion: "t" };
const GUILD = "810000000000000001";
const USER = "910000000000000001";

test("return path: only this dashboard's own pages, never another site or the auth endpoints", () => {
  assert.equal(safeReturnPath(`/dashboard/${GUILD}/cases?type=ban&page=2`), `/dashboard/${GUILD}/cases?type=ban&page=2`);
  assert.equal(safeReturnPath(`/dashboard/${GUILD}`), `/dashboard/${GUILD}`);
  for (const bad of ["/dashboard", "/dashboard/", "//evil.example/dashboard/x", "https://evil.example/dashboard/1", "/dashboard/../admin", "/dashboard/%2e%2e/x",
    "/dashboard\\evil", "/dashboard/x#frag", "/dashboard//x", "/dashboard/login", "/dashboard/callback?code=1", "/dashboard/logout", "/status", " /dashboard/1 x", "/dashboard/1\nx", 42, null, "/dashboard/" + "a".repeat(400)]) {
    assert.equal(safeReturnPath(bad), null, String(bad));
  }
  assert.equal(returnPathFromReferer(`http://127.0.0.1:3000/dashboard/${GUILD}/settings/logging`, "http://127.0.0.1:3000"), `/dashboard/${GUILD}/settings/logging`);
  assert.equal(returnPathFromReferer(`https://evil.example/dashboard/${GUILD}`, "http://127.0.0.1:3000"), null);
  assert.equal(returnPathFromReferer("not a url", null), null);
  assert.equal(loginHref(`/dashboard/${GUILD}/cases?q=a+b`), `/dashboard/login?next=${encodeURIComponent(`/dashboard/${GUILD}/cases?q=a+b`)}`);
  assert.equal(loginHref("//evil"), "/dashboard/login");
  assert.notEqual(RETURN_COOKIE, HOST_RETURN_COOKIE);
  assert.ok(HOST_RETURN_COOKIE.startsWith("__Host-"));
});

test("session end: the sooner of the absolute expiry and the idle limit", () => {
  const now = 1_800_000_000_000;
  assert.equal(sessionEndsAt(new Date(now + 3_600_000), now), now + 3_600_000);
  assert.equal(sessionEndsAt(new Date(now + 10 * 86_400_000), now), now + SESSION_IDLE_MS);
  assert.equal(sessionEndsAt(null, now), now + SESSION_IDLE_MS);
});

test("error page links: retry for a page load that may work again, back to the form for a refused post, back to the server", () => {
  const req = (method: string, url: string, referer?: string) => ({ method, originalUrl: url, headers: referer ? { referer } : {} }) as unknown as Request;
  assert.deepEqual(errorPageLinks(req("GET", `/dashboard/${GUILD}/cases`), 503), { retryHref: `/dashboard/${GUILD}/cases`, serverHref: `/dashboard/${GUILD}` });
  assert.deepEqual(errorPageLinks(req("GET", `/dashboard/${GUILD}/cases/export.csv`), 429), { serverHref: `/dashboard/${GUILD}` });
  assert.deepEqual(errorPageLinks(req("GET", `/dashboard/${GUILD}/nope`), 404), {});
  assert.deepEqual(errorPageLinks(req("GET", `/dashboard/${GUILD}`), 403), {}, "no way back into a server you can't open");
  assert.deepEqual(errorPageLinks(req("GET", `/dashboard/${GUILD}/modmail/abc/transcript.txt`), 503), { serverHref: `/dashboard/${GUILD}` });
  assert.deepEqual(errorPageLinks(req("POST", `/dashboard/${GUILD}/settings/logging`, `http://x/dashboard/${GUILD}/settings/logging`), 403),
    { backHref: `/dashboard/${GUILD}/settings/logging`, serverHref: `/dashboard/${GUILD}` });
  assert.deepEqual(errorPageLinks(undefined, 500), {});

  const html = renderError(site, { status: 500, title: "Boom", message: "x", retryHref: `/dashboard/${GUILD}`, serverHref: `/dashboard/${GUILD}`, at: new Date(Date.UTC(2026, 11, 7, 17, 30)) });
  assert.match(html, /data-error-retry/);
  assert.match(html, /data-error-server/);
  assert.match(html, /href="https:\/\/discord\.gg\/aegis"[^>]*data-error-support/);
  assert.match(html, /Error time: 2026-12-07 17:30 UTC/);
  const notFound = renderError(site, { status: 404, title: "Gone", message: "x", retryHref: "//evil", backHref: "https://evil" });
  assert.doesNotMatch(notFound, /data-error-(retry|back|support|time)/);
});

test("landing: a deep link while signed out says so and logs in back to that page", () => {
  const html = renderLanding(site, null, `/dashboard/${GUILD}/appeals`);
  assert.match(html, /data-login-resume/);
  assert.ok(html.includes(`href="/dashboard/login?next=${encodeURIComponent(`/dashboard/${GUILD}/appeals`)}"`));
  const plain = renderLanding(site, null, "https://evil.example");
  assert.doesNotMatch(plain, /data-login-resume/);
  assert.match(plain, /href="\/dashboard\/login"/);
});

test("notices: per-section saves, the module switch and saves with no change", () => {
  assert.match(noticeFor("saved-logging")!.text, /^Logging settings saved/);
  assert.match(noticeFor("on-starboard")!.text, /^Starboard turned on\.$/);
  assert.match(noticeFor("off-welcome")!.text, /Welcome turned off\. Its settings are kept/);
  assert.match(noticeFor("unchanged")!.text, /Nothing had changed/);
  assert.equal(noticeFor("saved-nonsense"), undefined);
  assert.equal(noticeFor("toString"), undefined);
  assert.match(notice("saved-automod"), /Automod settings saved/);
  assert.equal(settingsNotice("logging", true, "Log channel: (none) → #x", undefined), "saved-logging");
  assert.equal(settingsNotice("logging", true, "", undefined), "unchanged");
  assert.equal(settingsNotice("starboard", true, "", "off"), "off-starboard");
  assert.equal(settingsNotice("verification", false, "", undefined), "verification-missing");
});

test("case badges: an unban is shown as a lifted ban, not a ban", () => {
  assert.equal(actionBadgeClass("unban"), "tag ok");
  assert.equal(actionBadgeClass("ban"), "tag ban");
  assert.equal(actionBadgeClass("softban"), "tag softban");
});

test("activity: per-action member labels, ModMail labels and groups, and the CSV export", () => {
  assert.equal(auditLabel("member.ban"), "Banned a member");
  assert.equal(auditLabel("member.untimeout"), "Removed a member's timeout");
  assert.equal(auditLabel("modmail.block"), "Blocked a member from ModMail");
  assert.equal(auditGroup("modmail.block"), "Moderation");
  assert.equal(auditGroup("modmail.settings"), "Settings");
  assert.equal(auditGroup("digest.settings"), "Settings");
  const csv = activityToCsv([{ guildId: GUILD, userId: USER, username: "=cmd", action: "member.ban", target: "1", summary: "ban: \"spam\"", createdAt: new Date(Date.UTC(2026, 0, 2)) }]);
  const lines = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
  assert.equal(lines[0], ACTIVITY_CSV_COLUMNS.join(","));
  assert.match(lines[1], /"'=cmd"/);
  assert.match(lines[1], /"Banned a member"/);
  assert.match(lines[1], /"ban: ""spam"""/);
});

test("pager: first and last pages, and a Go to page form that keeps the filter", () => {
  const html = pagerNav("/dashboard/1/cases", p => (p > 1 ? `?type=ban&page=${p}` : "?type=ban"), 5, 9, 200, "record", { hidden: { type: "ban", page: "5" } });
  assert.match(html, /data-pager="first"/);
  assert.match(html, /data-pager="last"/);
  assert.match(html, /rel="prev" data-pager="prev"/);
  assert.match(html, /<input type="hidden" name="type" value="ban">/);
  assert.doesNotMatch(html, /name="page" value="5">/);
  assert.match(html, /name="page" type="number" min="1" max="9"/);
  const two = pagerNav("/x", p => `?page=${p}`, 1, 2, 30, "change");
  assert.doesNotMatch(two, /data-pager="(first|last)"|pager-jump/);
  assert.equal(pagerNav("/x", () => "", 1, 1, 1, "change"), `<p class="muted">1 change.</p>`);
});

test("search box: a pasted mention or profile link means the ID; @name means the name", () => {
  assert.equal(searchQuery({ q: `<@${USER}>` }), USER);
  assert.equal(searchQuery({ q: `<@!${USER}>` }), USER);
  assert.equal(searchQuery({ q: `https://discord.com/users/${USER}` }), USER);
  assert.equal(searchQuery({ q: "@someone" }), "someone");
  assert.equal(searchQuery({ q: "@" }), "@");
  assert.equal(searchQuery({ q: "spam" }), "spam");
});

test("premium: how it was bought, in words", () => {
  const base = { guildId: GUILD, userId: USER, status: "active", currentPeriodEnd: null, pastDueSince: null, cancelAt: null, lastEventAt: new Date(), createdAt: new Date(), updatedAt: new Date() };
  assert.equal(premiumSource({ ...base, subscriptionId: "sub_1", customerId: "cus_1" } as Entitlement), "The Thalor website (Stripe)");
  assert.equal(premiumSource({ ...base, subscriptionId: "discord_1", customerId: "discord_1" } as Entitlement), "Discord");
});

test("links and helpers: Discord deep links take snowflakes only; tab titles name the server; insert buttons; required marks", () => {
  assert.match(discordUserLink(USER), /href="https:\/\/discord\.com\/users\/910000000000000001"/);
  assert.equal(discordUserLink("1 onclick=x"), "");
  assert.equal(discordChannelHref(GUILD, "700000000000000001", "600000000000000001"), `https://discord.com/channels/${GUILD}/700000000000000001/600000000000000001`);
  assert.equal(discordChannelHref(GUILD, "x"), null);
  const viewer = { userId: USER, username: "aj", globalName: null, csrf: "c", sessionEndsAt: Date.now() + 3_600_000 };
  const ctx = { guild: { id: GUILD, name: "Cosy Corner", memberCount: 3 }, viewer, nameOf: () => null };
  const page = shell(site, { title: "Case 42", path: "/x", body: "", viewer, guild: ctx as never, active: "cases" });
  assert.match(page, /<title>Case 42, Cosy Corner \| Thalor dashboard<\/title>/);
  assert.match(page, /data-session-ends="\d+"/);
  assert.match(shell(site, { title: "Cases in Cosy Corner", path: "/x", body: "", viewer, guild: ctx as never }), /<title>Cases in Cosy Corner \| Thalor dashboard<\/title>/);
  const ins = insertButtons("f-welcomeMessage", MESSAGE_TOKENS);
  assert.match(ins, /data-insert-for="f-welcomeMessage" hidden/);
  assert.match(ins, /data-insert="\{user\}"/);
  const f = new Form({ values: {}, errors: {} }).require("a");
  assert.match(f.text("a", "Name", 10), /Name <span class="req-mark" aria-hidden="true" title="Required">\*<\/span>/);
  assert.doesNotMatch(f.text("b", "Other", 10), /req-mark/);
  assert.match(userMenu(viewer), /data-user-session/);
  assert.match(userMenu(viewer), /action="\/dashboard\/logout-all" data-confirm=/);
});

test("dashboard script and chrome: session, offline, changed fields, recent pages, shortcuts; CSS present", () => {
  for (const s of ["data-session-ends", "data-offline-bar", "data-unsaved-fields", "aegis.dash.recent", "data-confirm-template", "data-insert-for", "data-only-when", "data-copy-href", "data-all-for", "data-pager=", "Nothing to save", "Working…"]) {
    assert.ok(dashboardScript.includes(s), s);
  }
  assert.ok(!dashboardScript.includes("${"));
  assert.doesNotMatch(dashboardScript, /\beval\(|new Function|innerHTML/);
  for (const s of ["data-session-bar", "data-offline-bar", "data-unsaved-fields", "<kbd>N</kbd>"]) assert.ok(APP_CHROME.includes(s), s);
  for (const c of [".session-bar", ".offline-bar", ".req-mark", ".insert-row", ".pager-jump", "min-height: 44px"]) assert.ok(styles.includes(c), c);
});

/* Routes */

const sessions = memorySessionStore();
const audit = memoryAuditStore();
let server: Server;
let base = "";
let jar: Record<string, string> = {};

const bot = {
  hasGuild: (id: string) => id === GUILD,
  guild: (id: string) => (id === GUILD ? { id, name: "Cosy Corner", memberCount: 3 } : null),
  memberCanManage: async (g: string, u: string) => g === GUILD && u === USER,
  memberHasPermission: async () => true,
  textChannels: () => [],
  hiddenChannelIds: () => new Set<string>(),
  roles: () => [],
  viewerRoleLimit: async () => ({ ownerId: USER, topPosition: 10 }),
  userName: () => null,
} as unknown as BotView;

const fakeFetch = async (url: string, init?: RequestInit): Promise<Response> => {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  if (url.endsWith("/oauth2/token")) return json({ access_token: "tok", token_type: "Bearer", expires_in: 604800, scope: "identify guilds" });
  if (String((init?.headers as Record<string, string>)?.Authorization ?? "") !== "Bearer tok") return json({}, 401);
  if (url.endsWith("/users/@me")) return json({ id: USER, username: "aj", global_name: "AJ" });
  if (url.endsWith("/users/@me/guilds")) return json([{ id: GUILD, name: "Cosy Corner", icon: null, owner: true, permissions: PermissionFlagsBits.ManageGuild.toString() }]);
  return json({}, 404);
};

function keep(res: Response): void {
  for (const line of res.headers.getSetCookie()) {
    const [pair] = line.split(";");
    const eq = pair.indexOf("=");
    if (/Max-Age=0/.test(line)) delete jar[pair.slice(0, eq)];
    else jar[pair.slice(0, eq)] = pair.slice(eq + 1);
  }
}
async function get(path: string): Promise<Response> {
  const headers: Record<string, string> = {};
  if (Object.keys(jar).length) headers.Cookie = Object.entries(jar).map(([k, v]) => `${k}=${v}`).join("; ");
  const res = await fetch(base + path, { redirect: "manual", headers });
  keep(res);
  return res;
}

before(async () => {
  const config = readDashboardConfig({
    DISCORD_APPLICATION_ID: "123456789012345678",
    DISCORD_CLIENT_SECRET: "secret",
    DASHBOARD_SESSION_SECRET: "q".repeat(64),
    DASHBOARD_REDIRECT_URI: "http://127.0.0.1/dashboard/callback",
  });
  assert.ok(config);
  const app = express();
  app.use("/dashboard", createDashboardRouter({ site, config, bot, data: {} as DashboardData, sessions, audit, fetchImpl: fakeFetch as typeof fetch, limits: { auth: 100, post: 100, page: 100, export: 100 } }));
  server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => { server.close(); });

test("signed out on a deep link: log in, then land back on that page", async () => {
  jar = {};
  const target = `/dashboard/${GUILD}/activity?page=2`;
  const first = await get(target);
  assert.equal(first.status, 302);
  assert.equal(first.headers.get("location"), `/dashboard?next=${encodeURIComponent(target)}`);
  const landing = await (await get(first.headers.get("location")!)).text();
  assert.match(landing, /data-login-resume/);

  const login = await get(`/dashboard/login?next=${encodeURIComponent(target)}`);
  assert.equal(login.status, 302);
  assert.equal(decodeURIComponent(jar[RETURN_COOKIE] ?? ""), target);
  const state = new URL(login.headers.get("location")!).searchParams.get("state");
  const cb = await get(`/dashboard/callback?code=ok&state=${encodeURIComponent(state ?? "")}`);
  assert.equal(cb.status, 302);
  assert.equal(cb.headers.get("location"), target);
  assert.equal(jar[RETURN_COOKIE], undefined, "the return cookie is cleared after use");

  // Signed in already: /dashboard?next= goes straight there; an unsafe next is ignored.
  const again = await get(`/dashboard?next=${encodeURIComponent(target)}`);
  assert.equal(again.status, 302);
  assert.equal(again.headers.get("location"), target);
  assert.equal((await get(`/dashboard?next=${encodeURIComponent("https://evil.example/")}`)).status, 200);

  // A login with an unsafe next sets no return cookie.
  await get(`/dashboard/login?next=${encodeURIComponent("//evil.example")}`);
  assert.equal(jar[RETURN_COOKIE], undefined);
});

test("activity: CSV export of the change log, itself recorded", async () => {
  await audit.record({ guildId: GUILD, userId: USER, username: "aj", action: "settings.logging", target: null, summary: "Log channel: (none) → #x" });
  const res = await get(`/dashboard/${GUILD}/activity/export.csv`);
  assert.equal(res.status, 200);
  assert.match(res.headers.get("content-type") ?? "", /text\/csv/);
  assert.match(res.headers.get("content-disposition") ?? "", new RegExp(`aegis-activity-${GUILD}-\\d{4}-\\d{2}-\\d{2}\\.csv`));
  assert.match(await res.text(), /Changed logging settings/);
  const page = await (await get(`/dashboard/${GUILD}/activity`)).text();
  assert.match(page, /activity\/export\.csv/);
  assert.match(page, /Exported this activity log as CSV/);
});

test("an unknown page inside a server gets a dashboard 404 with the way back", async () => {
  const res = await get(`/dashboard/${GUILD}/no-such-page/at-all`);
  assert.equal(res.status, 404);
  const html = await res.text();
  assert.match(html, /No such dashboard page/);
  assert.match(html, new RegExp(`href="/dashboard/${GUILD}" data-error-server`));
});

test("cases: an empty filtered list says which filter matched nothing", () => {
  assert.equal(describeFilter({ type: "ban", userId: USER, moderatorId: null, page: 1, from: "2026-01-01", query: "spam" }), `this filter (type ban, member ${USER}, from 2026-01-01, reason containing "spam")`);
  assert.equal(describeFilter({ type: null, userId: null, moderatorId: null, page: 1 }), "this filter");
});

test("activity filter: each kind's database pattern picks exactly the actions the page groups under it", () => {
  const actions = ["settings.automod", "settings.automod.exemptions", "modules.save", "module.suggestions", "case.revoke", "cases.export", "member.ban",
    "appeal.approved", "watchlist.remove", "modmail.block", "modmail.transcript.download", "modmail.settings", "panel.role", "announce.post",
    "automation.create", "autoresponder.add", "giveaway.end", "suggestion.deny", "economy.give", "incident.start", "trust.settings",
    "digest.settings", "onboarding.dismiss", "activity.export", "something.new"];
  for (const action of actions) {
    const kind = auditGroup(action);
    for (const k of AUDIT_KINDS) {
      const { re, negate } = auditKindPattern(k);
      assert.equal(negate ? !re.test(action) : re.test(action), k === kind, `${action} under ${k}`);
    }
  }
  assert.deepEqual(parseAuditFilter({ kind: "Moderation", user: ` ${USER} ` }), { kind: "Moderation", userId: USER });
  assert.deepEqual(parseAuditFilter({ kind: "moderation", user: "12" }), { kind: null, userId: null }, "unknown kind and short ID are ignored");
  assert.deepEqual(parseAuditFilter({ kind: ["Settings"], user: { $ne: 1 } }), { kind: null, userId: null }, "arrays and objects are ignored");
});

test("activity filter: by kind and by person, server-side, kept by the pager and the CSV", async () => {
  const OTHER = "910000000000000002";
  await audit.record({ guildId: GUILD, userId: OTHER, username: "bo", action: "case.revoke", target: "c1", summary: "ban for member 1" });
  await audit.record({ guildId: GUILD, userId: USER, username: "aj", action: "giveaway.end", target: "g1", summary: "ended" });
  const mod = await (await get(`/dashboard/${GUILD}/activity?kind=Moderation`)).text();
  assert.match(mod, /<select id="a-kind" name="kind">[\s\S]*<option value="Moderation" selected>/);
  assert.match(mod, /Revoked a case/);
  assert.doesNotMatch(mod, /Ended a giveaway early/);
  assert.match(mod, /activity\/export\.csv\?kind=Moderation/, "the CSV link follows the filter");
  const mine = await (await get(`/dashboard/${GUILD}/activity?user=${OTHER}`)).text();
  assert.match(mine, /Revoked a case/);
  assert.doesNotMatch(mine, /Ended a giveaway early/);
  const none = await (await get(`/dashboard/${GUILD}/activity?kind=Safety&user=${OTHER}`)).text();
  assert.match(none, /Nothing matches\./);
  assert.match(none, /Clear the filter/);
  const bogus = await get(`/dashboard/${GUILD}/activity?kind=%24where&user=x`);
  assert.equal(bogus.status, 200, "a bad filter is ignored, not an error");
  const csv = await (await get(`/dashboard/${GUILD}/activity/export.csv?kind=Community`)).text();
  assert.match(csv, /Ended a giveaway early/);
  assert.doesNotMatch(csv, /Revoked a case/);
});
