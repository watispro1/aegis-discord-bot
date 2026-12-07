/**
 * Dashboard sessions: absolute expiry, the idle timeout, sign out everywhere,
 * and session fixation (a login always gets a fresh ID and ends whatever
 * session the browser carried before). Runs on a fake clock.
 */
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { GUILD_A, MEMBER, SECRET, USER, form, startHarness, type Harness } from "./support/dashboardHarness";
import { SESSION_IDLE_MS, SESSION_TOUCH_MS, SESSION_TTL_MS, signSessionId, verifySessionCookie } from "../src/web/dashboard/security";

let h: Harness;
before(async () => { h = await startHarness(); });
after(() => h.close());

const MIN = 60_000;
const page = (cookie: string) => fetch(`${h.base}/dashboard/${GUILD_A}`, { redirect: "manual", headers: { Cookie: cookie } });
const signedIn = async (cookie: string) => (await page(cookie)).status === 200;

test("a session works until its absolute expiry, then the browser is treated as signed out", async () => {
  const s = await h.session(USER);
  assert.ok(await signedIn(s.cookie));
  // Keep it active so only the absolute lifetime can end it.
  for (let t = 0; t + 24 * 60 * MIN < SESSION_TTL_MS; t += 24 * 60 * MIN) {
    h.clock.now += 24 * 60 * MIN;
    assert.ok(await signedIn(s.cookie), `still signed in after ${t / 86_400_000 + 1} day(s) of use`);
  }
  h.clock.now = (await h.sessions.get(s.id, 0))!.expiresAt.getTime();
  const res = await page(s.cookie);
  assert.equal(res.status, 302);
  assert.match(res.headers.get("location") ?? "", /^\/dashboard\?next=%2Fdashboard%2F/);
  const post = await fetch(`${h.base}/dashboard/${GUILD_A}/onboarding/dismiss`, form({ _csrf: s.csrf }, s.cookie));
  assert.equal(post.status, 401, "an expired session can't save anything");
});

test("idle timeout: a session unused for SESSION_IDLE_MS is ended and deleted; activity keeps it alive", async () => {
  assert.ok(SESSION_IDLE_MS < SESSION_TTL_MS);
  const idle = await h.session(USER);
  const busy = await h.session(USER);
  const half = SESSION_IDLE_MS / 2 + MIN;
  h.clock.now += half;
  assert.ok(await signedIn(busy.cookie));
  h.clock.now += half;
  assert.ok(await signedIn(busy.cookie), "used half-way through, so the idle clock restarted");
  assert.equal(await signedIn(idle.cookie), false, "unused for longer than the idle timeout");
  assert.equal(await h.sessions.get(idle.id, 0), null, "the idle session was deleted, not just refused");
  assert.ok(await h.sessions.get(busy.id, 0));
});

test("activity is written at most every SESSION_TOUCH_MS, not on every request", async () => {
  const s = await h.session(USER);
  const created = (await h.sessions.get(s.id, 0))!.lastSeenAt;
  assert.equal(created, undefined, "a fresh session falls back to createdAt");
  h.clock.now += SESSION_TOUCH_MS - 1000;
  await page(s.cookie);
  assert.equal((await h.sessions.get(s.id, 0))!.lastSeenAt, undefined, "too soon to write");
  h.clock.now += 2000;
  await page(s.cookie);
  assert.equal((await h.sessions.get(s.id, 0))!.lastSeenAt?.getTime(), h.clock.now);
});

test("sign out everywhere: needs CSRF, ends every session of this account and none of anyone else's", async () => {
  const phone = await h.session(USER);
  const laptop = await h.session(USER);
  const someoneElse = await h.session(MEMBER);
  const refused = await fetch(`${h.base}/dashboard/logout-all`, form({}, laptop.cookie));
  assert.equal(refused.status, 403);
  const foreign = await fetch(`${h.base}/dashboard/logout-all`, form({ _csrf: someoneElse.csrf }, laptop.cookie));
  assert.equal(foreign.status, 403);
  assert.ok(await signedIn(phone.cookie));

  const res = await fetch(`${h.base}/dashboard/logout-all`, form({ _csrf: laptop.csrf }, laptop.cookie));
  assert.equal(res.status, 303);
  assert.equal(res.headers.get("location"), "/dashboard");
  assert.match(res.headers.getSetCookie().join("\n"), /aegis_dash=;.*Max-Age=0/);
  assert.equal(await signedIn(phone.cookie), false, "the other device is signed out too");
  assert.equal(await signedIn(laptop.cookie), false);
  assert.equal(await h.sessions.get(someoneElse.id, 0) !== null, true, "another user's session is untouched");
  const signedOut = await fetch(`${h.base}/dashboard/logout-all`, form({ _csrf: laptop.csrf }, laptop.cookie));
  assert.equal(signedOut.status, 401, "nothing to sign out of any more");
});

test("the account menu offers sign out everywhere with this session's CSRF token", async () => {
  const s = await h.session(USER);
  const html = await (await page(s.cookie)).text();
  const formHtml = html.match(/<form method="post" action="\/dashboard\/logout-all"[^>]*>[\s\S]*?<\/form>/)?.[0] ?? "";
  assert.match(formHtml, /data-confirm="Sign out everywhere\?/, "asks before signing out every device");
  assert.ok(formHtml.includes(`value="${s.csrf}"`), "carries the CSRF token");
  assert.match(formHtml, /Sign out everywhere/);
});

async function oauthLogin(cookieJar: string[]): Promise<string> {
  const login = await fetch(`${h.base}/dashboard/login`, { redirect: "manual" });
  const state = new URL(login.headers.get("location") ?? "").searchParams.get("state") ?? "";
  const stateCookie = login.headers.getSetCookie().map(c => c.split(";")[0]).find(c => c.startsWith("aegis_oauth="))!;
  const cb = await fetch(`${h.base}/dashboard/callback?code=ok&state=${encodeURIComponent(state)}`, { redirect: "manual", headers: { Cookie: [stateCookie, ...cookieJar].join("; ") } });
  assert.equal(cb.status, 302);
  const issued = cb.headers.getSetCookie().map(c => c.split(";")[0]).find(c => c.startsWith("aegis_dash=") && c !== "aegis_dash=");
  assert.ok(issued, "a session cookie is issued");
  return issued;
}

const idOf = (cookie: string) => verifySessionCookie(SECRET, decodeURIComponent(cookie.slice("aegis_dash=".length)));

test("session fixation: logging in rotates the session ID and ends the session the browser carried", async () => {
  h.who.user = USER;
  // An attacker plants their own valid session in the victim's browser, then the victim logs in.
  const planted = await h.session(MEMBER);
  const issued = await oauthLogin([planted.cookie]);
  const newId = idOf(issued);
  assert.ok(newId);
  assert.notEqual(newId, planted.id, "the login did not keep the planted ID");
  assert.equal(await h.sessions.get(planted.id, 0), null, "the planted session was ended");
  assert.equal((await h.sessions.get(newId, 0))?.userId, USER);
  assert.ok(await signedIn(issued));
  assert.equal(await signedIn(planted.cookie), false);

  // A forged cookie for an ID that never existed is not adopted either.
  const forged = `aegis_dash=${encodeURIComponent(signSessionId(SECRET, "f".repeat(43)))}`;
  const second = await oauthLogin([forged]);
  assert.notEqual(idOf(second), "f".repeat(43));
  assert.equal(await h.sessions.get("f".repeat(43), 0), null);
  // Logging in again from the same browser also rotates.
  const third = await oauthLogin([second]);
  assert.notEqual(idOf(third), idOf(second));
  assert.equal(await signedIn(second), false, "the previous login's ID no longer works");
});

test("a tampered or unsigned session cookie is ignored", async () => {
  const s = await h.session(USER);
  const [id] = decodeURIComponent(s.cookie.slice("aegis_dash=".length)).split(".");
  assert.equal(await signedIn(`aegis_dash=${encodeURIComponent(id)}`), false, "unsigned");
  assert.equal(await signedIn(`aegis_dash=${encodeURIComponent(`${id}.AAAA`)}`), false, "bad signature");
  assert.ok(await signedIn(s.cookie));
});
