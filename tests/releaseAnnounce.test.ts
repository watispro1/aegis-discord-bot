import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  buildAnnouncement, compareVersions, DESCRIPTION_BUDGET, EMBED_LIMITS, embedLength, fitBullets, isNewer, releaseNotes,
} from "../src/services/releaseAnnounce/notes";
import { announceManually, announceOnStartup, HISTORY_CHECK, type AnnounceChannel, type AnnounceDeps, type AnnouncePayload } from "../src/services/releaseAnnounce/service";
import { memoryAnnounceStore } from "../src/services/releaseAnnounce/store";
import { announceConfig, pickNamedChannel, SUPPORT_GUILD_ID } from "../src/services/releaseAnnounce/config";
import { envProblems } from "../src/config/env";
import { VERSION, DASHBOARD_VERSION } from "../src/version";
import developer from "../src/commands/developer/developer";

const CHANNEL = "1576731778566328500";
const ROOT = path.join(__dirname, "..");

const LOG = `# Changelog

## [3.2.0] - 2026-12-01

### In short

- Faster \`/ban\`.
- A second line
  that wraps.

### Added
- Not part of the summary.

## [3.1.0] - 2026-11-01

### In short

- Older release.
`;
const DASH = "## [2.4.0] - 2026-12-01\n\n### In short\n\n- New sidebar.\n\n## [2.3.0] - 2026-11-01\n\n### In short\n\n- Old.\n";

function fakeChannel(over: Partial<AnnounceChannel> = {}) {
  const sent: AnnouncePayload[] = [];
  const crossposted: string[] = [];
  const history: Array<{ id: string; title: string | null }> = [];
  const channel: AnnounceChannel = {
    id: CHANNEL, isAnnouncement: false,
    missingPermissions: () => [],
    recentOwnPosts: async limit => history.slice(0, limit),
    send: async p => { sent.push(p); return { id: `m${sent.length}` }; },
    crosspost: async id => { crossposted.push(id); },
    ...over,
  };
  return { channel, sent, crossposted, history };
}

function deps(channel: AnnounceChannel, over: Partial<AnnounceDeps> = {}): AnnounceDeps {
  return {
    store: memoryAnnounceStore(), channel, owner: "proc-a", now: () => new Date("2026-12-01T12:00:00Z"),
    version: "3.2.0", dashboardVersion: "2.4.0", changelog: LOG, dashboardChangelog: DASH,
    changelogUrl: "https://aegis.example/changelog", dashboardChangelogUrl: "https://aegis.example/dashboard/changelog",
    pingRoleId: null, ...over,
  };
}

test("version compare is numeric, and anything valid is newer than nothing", () => {
  assert.ok(compareVersions("3.10.0", "3.9.9") > 0);
  assert.equal(compareVersions("3.17.0", "3.17.0"), 0);
  assert.ok(compareVersions("2.0.0", "10.0.0") < 0);
  assert.ok(isNewer("3.17.0", null));
  assert.ok(isNewer("3.17.1", "3.17.0"));
  assert.equal(isNewer("3.16.0", "3.17.0"), false);
  assert.equal(isNewer("garbage", null), false);
});

test("section parsing reads the dated heading and only the In short bullets", () => {
  const notes = releaseNotes(LOG, "3.2.0")!;
  assert.equal(notes.date, "2026-12-01");
  assert.deepEqual(notes.summary, ["Faster `/ban`.", "A second line that wraps."]);
  assert.equal(releaseNotes(LOG, "9.9.9"), null);
  assert.deepEqual(releaseNotes(LOG, "3.1.0")!.summary, ["Older release."]);
});

test("the real changelogs have In short lines for the running versions", () => {
  const bot = releaseNotes(readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"), VERSION);
  const dash = releaseNotes(readFileSync(path.join(ROOT, "DASHBOARD_CHANGELOG.md"), "utf8"), DASHBOARD_VERSION);
  assert.ok(bot && bot.summary.length > 0 && bot.date);
  assert.ok(dash && dash.summary.length > 0);
  const embed = buildAnnouncement({ bot, dashboard: dash, changelogUrl: "https://a.example/changelog", dashboardChangelogUrl: "https://a.example/dashboard/changelog" });
  assert.equal(embed.title, `Thalor ${VERSION}`);
  assert.ok(embedLength(embed) <= EMBED_LIMITS.total);
});

test("long notes are trimmed inside Discord's embed limits with a pointer to the full changelog", () => {
  const summary = Array.from({ length: 200 }, (_, i) => `Change number ${i} ${"x".repeat(60)}`);
  const embed = buildAnnouncement({
    bot: { version: "3.2.0", date: "2026-12-01", summary }, dashboard: { version: "2.4.0", date: null, summary },
    changelogUrl: "https://a.example/changelog", dashboardChangelogUrl: "https://a.example/dashboard/changelog",
  });
  assert.ok(embed.description.length <= DESCRIPTION_BUDGET);
  assert.match(embed.description, /and \d+ more in the \[full changelog\]\(https:\/\/a\.example\/changelog\)/);
  assert.ok(embed.fields.every(f => f.value.length <= EMBED_LIMITS.fieldValue));
  assert.ok(embedLength(embed) <= EMBED_LIMITS.total);
  assert.equal(fitBullets(["a", "b"], 100, n => `+${n}`), "- a\n- b");
  assert.equal(fitBullets(["aaaa", "bbbb", "cccc"], 12, n => `+${n}`), "- aaaa\n+2");
  // An oversized first bullet is shortened to fit, not replaced by "1 more".
  assert.equal(fitBullets(["x".repeat(50)], 10, n => `+${n}`), "- xxxxxx…");
  const lead = fitBullets(["y".repeat(50), "z"], 12, n => `+${n}`);
  assert.equal(lead, "- yyyyy…\n+1");
  assert.ok(lead.length <= 12);
});

test("first start with no record posts once; a restart does not post again", async () => {
  const fake = fakeChannel();
  const d = deps(fake.channel);
  const first = await announceOnStartup(d);
  assert.equal(first.status, "posted");
  assert.equal(fake.sent.length, 1);
  const embed = fake.sent[0].embeds[0];
  assert.equal(embed.title, "Thalor 3.2.0");
  assert.match(embed.description, /^Released 2026-12-01\./);
  assert.equal(embed.url, "https://aegis.example/changelog");
  assert.equal(embed.fields[0].name, "Dashboard 2.4.0");
  assert.deepEqual(fake.sent[0].allowedMentions, { parse: [] });
  assert.equal(fake.sent[0].content, undefined);
  const again = await announceOnStartup(d);
  assert.equal(again.status, "already-posted");
  assert.equal(fake.sent.length, 1);
});

test("with no record, a post already in the channel counts as announced", async () => {
  const fake = fakeChannel();
  fake.history.push({ id: "old1", title: "Thalor 3.1.0" }, { id: "old2", title: "Thalor 3.2.0" });
  const store = memoryAnnounceStore();
  const result = await announceOnStartup(deps(fake.channel, { store }));
  assert.equal(result.status, "already-posted");
  assert.equal(result.messageId, "old2");
  assert.equal(fake.sent.length, 0);
  assert.equal(store.rows.get(CHANNEL)?.version, "3.2.0");
});

test("3.16.0 posted before the revamp: the first boot of the continued release records it and posts nothing", async () => {
  const fake = fakeChannel();
  fake.history.push({ id: "1577010825355599972", title: "Thalor 3.16.0" }, { id: "older", title: "Thalor 3.15.2" });
  const store = memoryAnnounceStore();
  const d = deps(fake.channel, {
    store, version: "3.16.0", dashboardVersion: "2.2.0",
    changelog: readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"),
    dashboardChangelog: readFileSync(path.join(ROOT, "DASHBOARD_CHANGELOG.md"), "utf8"),
  });
  const first = await announceOnStartup(d);
  assert.equal(first.status, "already-posted");
  assert.equal(first.messageId, "1577010825355599972");
  const row = store.rows.get(CHANNEL);
  assert.equal(row?.version, "3.16.0");
  assert.equal(row?.dashboardVersion, "2.2.0");
  assert.equal(row?.messageId, "1577010825355599972");
  const restart = await announceOnStartup(d);
  assert.equal(restart.status, "already-posted");
  assert.equal(fake.sent.length, 0);
});

test("the 3.16.1 patch is posted once over a channel that already has 3.16.0", async () => {
  const fake = fakeChannel();
  fake.history.push({ id: "1577010825355599972", title: "Thalor 3.16.0" });
  const store = memoryAnnounceStore();
  const d = deps(fake.channel, {
    store, version: VERSION, dashboardVersion: DASHBOARD_VERSION,
    changelog: readFileSync(path.join(ROOT, "CHANGELOG.md"), "utf8"),
    dashboardChangelog: readFileSync(path.join(ROOT, "DASHBOARD_CHANGELOG.md"), "utf8"),
  });
  const first = await announceOnStartup(d);
  assert.equal(first.status, "posted");
  assert.equal(fake.sent.length, 1);
  assert.equal(fake.sent[0].embeds[0].title, `Thalor ${VERSION}`);
  const restart = await announceOnStartup(d);
  assert.equal(restart.status, "already-posted");
  assert.equal(fake.sent.length, 1);
});

test("only the last 20 posts by Thalor are checked", async () => {
  let asked = 0;
  const fake = fakeChannel({ recentOwnPosts: async limit => { asked = limit; return []; } });
  await announceOnStartup(deps(fake.channel));
  assert.equal(asked, HISTORY_CHECK);
  assert.equal(HISTORY_CHECK, 20);
});

test("a newer version posts, and the dashboard field appears only when its version moved", async () => {
  const fake = fakeChannel();
  const store = memoryAnnounceStore();
  store.rows.set(CHANNEL, { version: "3.1.0", dashboardVersion: "2.4.0", messageId: "x" });
  const result = await announceOnStartup(deps(fake.channel, { store }));
  assert.equal(result.status, "posted");
  assert.ok(!fake.sent[0].embeds[0].fields.some(f => f.name.startsWith("Dashboard")));
  assert.deepEqual(store.rows.get(CHANNEL), { version: "3.2.0", dashboardVersion: "2.4.0", messageId: "m1" });
});

test("a second process holding the lease keeps this one from posting", async () => {
  const fake = fakeChannel();
  const store = memoryAnnounceStore();
  const now = new Date("2026-12-01T12:00:00Z");
  assert.ok(await store.claim(CHANNEL, "proc-b", 60_000, now));
  const result = await announceOnStartup(deps(fake.channel, { store }));
  assert.equal(result.status, "busy");
  assert.equal(fake.sent.length, 0);
  await store.release(CHANNEL, "proc-b");
  assert.equal((await announceOnStartup(deps(fake.channel, { store }))).status, "posted");
  assert.equal(store.leases.size, 0, "lease released after posting");
});

test("two processes starting together post exactly once", async () => {
  const fake = fakeChannel();
  const store = memoryAnnounceStore();
  const results = await Promise.all([
    announceOnStartup(deps(fake.channel, { store, owner: "a" })),
    announceOnStartup(deps(fake.channel, { store, owner: "b" })),
  ]);
  assert.equal(fake.sent.length, 1);
  assert.deepEqual(results.map(r => r.status).sort(), ["busy", "posted"]);
});

test("missing permissions skip without posting or taking the lease", async () => {
  const fake = fakeChannel({ missingPermissions: () => ["Send Messages", "Embed Links"] });
  const store = memoryAnnounceStore();
  const result = await announceOnStartup(deps(fake.channel, { store }));
  assert.equal(result.status, "no-permission");
  assert.match(result.detail, /Send Messages, Embed Links/);
  assert.equal(fake.sent.length, 0);
  assert.equal(store.leases.size, 0);
});

test("a send failure is reported, nothing is recorded and the lease is released", async () => {
  const fake = fakeChannel({ send: async () => { throw new Error("Missing Access"); } });
  const store = memoryAnnounceStore();
  const result = await announceOnStartup(deps(fake.channel, { store }));
  assert.equal(result.status, "failed");
  assert.match(result.detail, /Missing Access/);
  assert.equal(store.rows.size, 0);
  assert.equal(store.leases.size, 0);
});

test("announcement channels crosspost; a failed crosspost still counts as posted", async () => {
  const ok = fakeChannel({ isAnnouncement: true });
  await announceOnStartup(deps(ok.channel));
  assert.deepEqual(ok.crossposted, ["m1"]);
  const bad = fakeChannel({ isAnnouncement: true, crosspost: async () => { throw new Error("rate limited"); } });
  const result = await announceOnStartup(deps(bad.channel));
  assert.equal(result.status, "posted");
  assert.match(result.detail, /Not published.*rate limited/);
  const plain = fakeChannel();
  await announceOnStartup(deps(plain.channel));
  assert.deepEqual(plain.crossposted, []);
});

test("an optional role ping allows only that role", async () => {
  const fake = fakeChannel();
  await announceOnStartup(deps(fake.channel, { pingRoleId: "1576731700000000001" }));
  assert.equal(fake.sent[0].content, "<@&1576731700000000001>");
  assert.deepEqual(fake.sent[0].allowedMentions, { parse: [], roles: ["1576731700000000001"] });
});

test("a version without a changelog section is skipped", async () => {
  const fake = fakeChannel();
  const result = await announceOnStartup(deps(fake.channel, { version: "3.3.0" }));
  assert.equal(result.status, "no-notes");
  assert.equal(fake.sent.length, 0);
});

test("manual repost posts even when recorded, and an older version never moves the record back", async () => {
  const fake = fakeChannel();
  const store = memoryAnnounceStore();
  store.rows.set(CHANNEL, { version: "3.2.0", dashboardVersion: "2.4.0", messageId: "orig" });
  const again = await announceManually(deps(fake.channel, { store }), null);
  assert.equal(again.status, "posted");
  assert.equal(store.rows.get(CHANNEL)?.messageId, "m1");
  const old = await announceManually(deps(fake.channel, { store }), "3.1.0");
  assert.equal(old.status, "posted");
  assert.equal(fake.sent[1].embeds[0].title, "Thalor 3.1.0");
  assert.ok(!fake.sent[1].embeds[0].fields.some(f => f.name.startsWith("Dashboard")));
  assert.equal(store.rows.get(CHANNEL)?.version, "3.2.0");
  assert.equal((await announceManually(deps(fake.channel, { store }), "latest")).status, "no-notes");
  assert.equal((await announceManually(deps(fake.channel, { store }), "9.9.9")).status, "no-notes");
});

test("config: channel ID, off, or the support server's #changelog by default", () => {
  assert.deepEqual(announceConfig({}).target, { kind: "lookup", guildId: SUPPORT_GUILD_ID, name: "changelog" });
  assert.deepEqual(announceConfig({ RELEASE_ANNOUNCE_CHANNEL_ID: CHANNEL }).target, { kind: "channel", channelId: CHANNEL });
  assert.deepEqual(announceConfig({ RELEASE_ANNOUNCE_CHANNEL_ID: "OFF" }).target, { kind: "off" });
  assert.equal(announceConfig({}).pingRoleId, null);
  assert.equal(announceConfig({ RELEASE_ANNOUNCE_ROLE_ID: "1576731700000000001" }).pingRoleId, "1576731700000000001");
  const chans = [{ id: "1", name: "changelog", postable: false }, { id: "2", name: "changelog-old", postable: true }, { id: "3", name: "changelog", postable: true }];
  assert.equal(pickNamedChannel(chans, "changelog")?.id, "3");
  assert.equal(pickNamedChannel([], "changelog"), null);
});

test("startup env check rejects a bad release channel or role", () => {
  const base = { DISCORD_TOKEN: "t", DISCORD_APPLICATION_ID: "1460691659798000000", MONGO_URI: "mongodb://localhost/x", NODE_ENV: "development" };
  const problems = (extra: Record<string, string>) => envProblems({ ...base, ...extra });
  assert.deepEqual(problems({ RELEASE_ANNOUNCE_CHANNEL_ID: CHANNEL, RELEASE_ANNOUNCE_ROLE_ID: "1576731700000000001" }), []);
  assert.deepEqual(problems({ RELEASE_ANNOUNCE_CHANNEL_ID: "off" }), []);
  assert.ok(problems({ RELEASE_ANNOUNCE_CHANNEL_ID: "#changelog" }).some(p => /RELEASE_ANNOUNCE_CHANNEL_ID/.test(p)));
  assert.ok(problems({ RELEASE_ANNOUNCE_ROLE_ID: "everyone" }).some(p => /RELEASE_ANNOUNCE_ROLE_ID/.test(p)));
});

test("/developer has an announce-release subcommand with an optional version", () => {
  const json = developer.data.toJSON() as { description: string; options: Array<{ name: string; options?: Array<{ name: string; required?: boolean }> }> };
  assert.ok(json.description.length <= 100);
  const sub = json.options.find(o => o.name === "announce-release");
  assert.ok(sub);
  assert.equal(sub.options?.[0].name, "version");
  assert.notEqual(sub.options?.[0].required, true);
});

test("each announcement attempt has its own lease owner, so an overlapping one in the same process is busy", async () => {
  const { announceDeps } = await import("../src/services/releaseAnnounce/discord");
  const store = memoryAnnounceStore();
  const client = { user: { id: "1" } } as unknown as Parameters<typeof announceDeps>[0];
  const channel = { id: "1576731778566328500", type: 0 } as unknown as Parameters<typeof announceDeps>[1];
  const config = announceConfig({});
  const a = announceDeps(client, channel, config, store);
  const b = announceDeps(client, channel, config, store);
  assert.notEqual(a.owner, b.owner);
  const now = new Date();
  assert.equal(await store.claim(channel.id, a.owner, 60_000, now), true);
  assert.equal(await store.claim(channel.id, b.owner, 60_000, now), false);
});

test("every startup result logs at info or warn, so each boot shows the release check in the console", async () => {
  const { resultLogLevel } = await import("../src/services/releaseAnnounce/discord");
  assert.equal(resultLogLevel("posted"), "info");
  assert.equal(resultLogLevel("already-posted"), "info");
  assert.equal(resultLogLevel("busy"), "info");
  assert.equal(resultLogLevel("no-permission"), "warn");
  assert.equal(resultLogLevel("no-notes"), "warn");
  assert.equal(resultLogLevel("failed"), "warn");
});
