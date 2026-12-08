/**
 * Dashboard authorisation, enumerated from the router itself so a new route
 * cannot skip the checks: every POST needs this session's CSRF token, every
 * server page refuses people who don't manage that server, and a manager of
 * one server can't reach another server's cases, polls, giveaways,
 * suggestions, economy, ModMail or settings by putting its IDs in the URL.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { GUILD_A, GUILD_B, MEMBER, USER, form, listRoutes, startHarness, type Harness } from "./support/dashboardHarness";

let h: Harness;
before(async () => { h = await startHarness(); });
after(() => h.close());

/** IDs that belong to the other server (or to nobody): the route must still only touch the URL's server. */
const FOREIGN: Record<string, string> = {
  caseId: "65a1b2c3d4e5f60718293a4b",
  code: "AGS-B0B0",
  id: "0f8fad5b-d9cb-469f-a165-70867728950e",
  messageId: "100000000000000777",
  itemId: "65a1b2c3d4e5f60718293b01",
  targetId: "500000000000000777",
  userId: "500000000000000777",
  ticketId: "65a1b2c3d4e5f60718293a4c",
  panelId: "panel-from-b",
  section: "logging",
};

function fill(path: string, guildId: string): string {
  return path.replace(/:(\w+)/g, (_, name: string) => {
    if (name === "guildId") return guildId;
    if (name === "op") return "sync";
    if (name === "action") return path.includes("giveaways") ? "end" : "toggle";
    if (name === "id" && path.includes("/incident/")) return "65a1b2c3d4e5f60718293a4d";
    if (name === "id" && path.includes("/automations/")) return "65a1b2c3d4e5f60718293b02";
    if (name === "id" && path.includes("/autoresponders/")) return "ar-0b0b";
    return FOREIGN[name] ?? "x";
  });
}

/** A body that passes most validators, so handlers reach their data-layer writes. */
const BODY: Record<string, string> = {
  reason: "updated", decision: "approved", note: "ok", action: "approve", channelId: "700000000000000001", enabled: "on",
  confirm: "yes", amount: "5", userId: "500000000000000777", mode: "add", name: "Item", price: "10", stock: "", trigger: "hi",
  response: "hello", matchType: "contains", message: "hi", delayMinutes: "10", minutes: "10", durationMinutes: "30",
};

/** The import form takes at most 10 fields, so it gets a short body. */
const bodyFor = (path: string): Record<string, string> => {
  if (path.endsWith("/tools/import")) return { settings: "{}" };
  if (path.endsWith("/economy/adjust")) return { ...BODY, action: "give" };
  if (path.endsWith("/members/:userId/action")) return { ...BODY, action: "warn" };
  return { ...BODY };
};

/** Sign-out routes last: they end the sessions the other checks use. */
const postRoutes = () => listRoutes(h.router).filter(r => r.method === "post")
  .sort((a, b) => Number(a.path.startsWith("/logout")) - Number(b.path.startsWith("/logout")));

/** Premium pages are open to members (and say 404 when Premium isn't offered), so they refuse with 403 or 404. */
const refused = (path: string, status: number) => (path.includes("/premium") ? status === 403 || status === 404 : status === 403);

test("the router exposes the routes this test walks", () => {
  const routes = listRoutes(h.router);
  const posts = routes.filter(r => r.method === "post");
  assert.ok(posts.length >= 40, `found ${posts.length} POST routes`);
  for (const p of ["/logout", "/logout-all", "/:guildId/cases/:caseId/revoke", "/:guildId/economy/adjust", "/:guildId/settings/:section", "/:guildId/modmail/settings"]) {
    assert.ok(posts.some(r => r.path === p), `POST ${p} registered`);
  }
});

test("CSRF: every POST route refuses a missing token, another session's token, a cross-site fetch and a foreign Origin", async () => {
  const theirs = await h.session(MEMBER);
  for (const { path } of postRoutes()) {
    // A fresh session per route: the sign-out routes end it on the final, valid request.
    const mine = await h.session(USER);
    if (path === "/:guildId/premium/checkout") continue; // refused before anything else; checked below
    const url = h.base + "/dashboard" + fill(path, GUILD_A);
    const before = h.calls.length;
    const cases: Array<[string, RequestInit]> = [
      ["no token", form(bodyFor(path), mine.cookie)],
      ["empty token", form({ ...bodyFor(path), _csrf: "" }, mine.cookie)],
      ["another session's token", form({ ...bodyFor(path), _csrf: theirs.csrf }, mine.cookie)],
      ["cross-site fetch", form({ ...bodyFor(path), _csrf: mine.csrf }, mine.cookie, { "Sec-Fetch-Site": "cross-site" })],
      ["foreign Origin", form({ ...bodyFor(path), _csrf: mine.csrf }, mine.cookie, { Origin: "https://evil.example" })],
    ];
    for (const [label, init] of cases) {
      const res = await fetch(url, init);
      assert.equal(res.status, 403, `POST ${path} with ${label}`);
      assert.match(await res.text(), /Form expired/, `POST ${path} with ${label}`);
    }
    const writes = h.calls.slice(before).filter(c => !c.path.startsWith("bot."));
    assert.deepEqual(writes.map(c => c.path), [], `POST ${path}: no data-layer call before CSRF passed`);
    // The guard is not vacuous: the right token gets past it.
    const ok = await fetch(url, form({ ...bodyFor(path), _csrf: mine.csrf }, mine.cookie));
    assert.doesNotMatch(await ok.text(), /Form expired/, `POST ${path} with a valid token`);
  }
  const mine = await h.session(USER);
  const checkout = await fetch(h.base + `/dashboard/${GUILD_A}/premium/checkout`, form({}, mine.cookie));
  assert.equal(checkout.status, 403, "web checkout is closed to every request");
});

test("signed out: every POST route answers 401 and every server page redirects to the landing page", async () => {
  for (const { method, path } of listRoutes(h.router)) {
    if (["/", "/login", "/callback", "/logout", "/:guildId/premium/checkout"].includes(path)) continue;
    const url = h.base + "/dashboard" + fill(path, GUILD_A);
    const res = method === "get" ? await fetch(url, { redirect: "manual" }) : await fetch(url, form({ ...bodyFor(path), _csrf: "x" }, null));
    if (method === "get") {
      assert.equal(res.status, 302, `GET ${path}`);
      // Signed out: the landing page, which logs in and comes back to the page asked for.
      assert.match(res.headers.get("location") ?? "", /^\/dashboard(\?next=%2Fdashboard%2F\d{17,20}[^&]*)?$/, `GET ${path}`);
    } else {
      assert.equal(res.status, 401, `POST ${path}`);
    }
  }
});

test("signed out: the session is checked before the body is read, so an oversized form gets 401, not 413", async () => {
  const pad = "x".repeat(64 * 1024); // over the regular dashboard form limit
  for (const { path } of postRoutes()) {
    if (["/logout", "/:guildId/premium/checkout"].includes(path)) continue;
    const res = await fetch(h.base + "/dashboard" + fill(path, GUILD_A), form({ ...bodyFor(path), pad, _csrf: "x" }, null));
    assert.equal(res.status, 401, `POST ${path}`);
    await res.arrayBuffer();
  }
  // Signed in, the body is parsed before CSRF reads its token: a valid token passes, an oversized form is 413.
  const mine = await h.session(USER);
  const url = h.base + `/dashboard/${GUILD_A}/cases/${FOREIGN.caseId}/reason`;
  const big = await fetch(url, form({ reason: "r", pad, _csrf: mine.csrf }, mine.cookie));
  assert.equal(big.status, 413);
  await big.arrayBuffer();
  const ok = await fetch(url, form({ reason: "r", _csrf: mine.csrf }, mine.cookie));
  assert.doesNotMatch(await ok.text(), /Form expired/);
});

test("non-managers and other servers' managers are refused on every server route, with no data read or written", async () => {
  const manager = await h.session(USER);
  const member = await h.session(MEMBER);
  const guildRoutes = listRoutes(h.router).filter(r => r.path.startsWith("/:guildId") && r.path !== "/:guildId/premium/checkout");
  for (const who of [
    { label: "manager of A in server B", s: manager, guild: GUILD_B },
    { label: "plain member in server A", s: member, guild: GUILD_A },
  ]) {
    for (const { method, path } of guildRoutes) {
      const url = h.base + "/dashboard" + fill(path, who.guild);
      const before = h.calls.length;
      const res = method === "get"
        ? await fetch(url, { redirect: "manual", headers: { Cookie: who.s.cookie } })
        : await fetch(url, form({ ...bodyFor(path), _csrf: who.s.csrf }, who.s.cookie));
      if (who.guild === GUILD_A && method === "get" && path === "/:guildId/premium") {
        // The Premium page is open to every member of the server (and always on while Premium is in Alpha),
        // but members get the plain page, never the staff sidebar or settings.
        assert.equal(res.status, 200, `${who.label}: GET ${path}`);
        assert.ok(!(await res.text()).includes('id="dash-sidebar"'), `${who.label}: GET ${path} showed the staff layout`);
      } else {
        assert.ok(refused(path, res.status), `${who.label}: ${method.toUpperCase()} ${path} answered ${res.status}`);
      }
      const touched = h.calls.slice(before).filter(c => c.path.startsWith("data.") || c.path.startsWith("modules.") || c.path.startsWith("extras.") || c.path.startsWith("native."));
      assert.deepEqual(touched.map(c => c.path), [], `${who.label}: ${method.toUpperCase()} ${path} reached the data layer`);
    }
  }
});

test("IDOR: a manager of server A using server B's IDs only ever reads and writes server A", async () => {
  const s = await h.session(USER);
  const guildRoutes = listRoutes(h.router).filter(r => r.path.startsWith("/:guildId") && r.path !== "/:guildId/premium/checkout");
  const scoped = /^(data|modules|extras|premium|native)\./;
  const start = h.calls.length;
  let checked = 0;
  for (const { method, path } of guildRoutes) {
    const url = h.base + "/dashboard" + fill(path, GUILD_A);
    const before = h.calls.length;
    if (method === "get") await fetch(url, { redirect: "manual", headers: { Cookie: s.cookie } });
    else await fetch(url, form({ ...bodyFor(path), ...(path.endsWith("/tools/import") ? {} : { guildId: GUILD_B }), _csrf: s.csrf }, s.cookie));
    for (const call of h.calls.slice(before)) {
      if (!scoped.test(call.path) && !(call.path.startsWith("bot.") && call.path !== "bot.hasGuild" && call.path !== "bot.userName")) continue;
      // Every data-layer and bot lookup names the server it acts on first.
      const guildArg = call.args[0];
      assert.equal(guildArg, GUILD_A, `${method.toUpperCase()} ${path} called ${call.path}(${JSON.stringify(call.args).slice(0, 120)})`);
      checked++;
    }
  }
  assert.ok(checked > 100, `checked ${checked} data-layer calls`);
  // The walk really reached the writes for each area, not just the pages.
  const reached = new Set(h.calls.slice(start).map(c => c.path));
  for (const write of [
    "data.editCaseReason", "data.revokeCase", "data.reviewAppeal", "data.saveSettings",
    "modules.endGiveaway", "modules.reviewSuggestion", "modules.removeWatch", "modules.setAutoResponderEnabled", "modules.cancelAutomation",
    "extras.economy.updateConfig", "extras.economy.addItem", "extras.economy.removeItem", "extras.economy.adjust",
    "extras.memberAction", "extras.modmail.saveConfig", "extras.incidents.start", "extras.incidents.end", "native.run",
  ]) assert.ok(reached.has(write), `the walk reached ${write}`);
});
