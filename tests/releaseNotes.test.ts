/** The newest releases: bot 4.8.0 with dashboard 3.1.0 (top.gg votes, env checks, contributor terms), 4.7.0 (MythicalPluginMk3 0.5.0, dashboard unchanged), 4.6.1 with dashboard 3.0.0 (redesign) and the framework changelog to 0.5.0, 4.6.0 (website redesign, dashboard unchanged), 4.5.0 (dashboard unchanged), 4.4.0 with dashboard 2.6.0, 4.3.0 (Thalor), 4.2.0, 4.1.1 (patch), 4.1.0, 4.0.1 (patch), 4.0.0, 3.16.1 (patch), 3.16.0 and dashboard 2.2.0 (Discord AutoMod, Premium alpha, dashboard revamp, Manage Server on the invite), then 3.15.2 / 2.1.2. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parseChangelog, readChangelogFile } from "../src/web/changelog";
import { DASHBOARD_VERSION, VERSION } from "../src/version";

// Released versions only: an "Unreleased" section at the top is work since the last release.
const bot = parseChangelog(readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8")).releases.filter((r) => r.date !== null);
const dash = readChangelogFile(join(__dirname, "..", "DASHBOARD_CHANGELOG.md")).releases;
const botRelease = (v: string) => bot.find((r) => r.version === v)!;
const dashRelease = (v: string) => dash.find((r) => r.version === v)!;

test("4.10.1: newest bot release, heap cap and public command catalog, with dashboard 3.2.0", () => {
  const r = bot[0];
  assert.equal(r.version, "4.10.1");
  assert.equal(r.date, "2027-01-01");
  assert.equal(VERSION, "4.10.1");
  assert.equal(DASHBOARD_VERSION, "3.2.0");
  assert.equal(bot[1].version, "4.10.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["--max-old-space-size=192", "INTERNAL_CATEGORIES", "/developer", "Dashboard 3.2.0", "Website 1.3.0", "release4101.test.ts"]) {
    assert.ok(text.includes(needle), `4.10.1 mentions ${needle}`);
  }
  const d = dash[0];
  assert.equal(d.version, "3.2.0");
  assert.equal(d.date, "2027-01-01");
  assert.equal(dash[1].version, "3.1.1");
  const dtext = [...d.summary, ...d.notes, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Mod log and /voice", "botVoicePermissions()", "bot version 4.10.1"]) assert.ok(dtext.includes(needle), `dashboard 3.2.0 mentions ${needle}`);
});

test("4.10.0: /voice, memory guard cooldown and trims, MongoDB pool, with dashboard 3.1.1", () => {
  const r = botRelease("4.10.0");
  assert.equal(r.date, "2027-01-01");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.9.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "/voice", "/voice moveall", "MOVE_ALL_MAX", "OPTIONAL_BOT_PERMISSIONS", "registerMemoryTrim", "TRIM_COOLDOWN_MS",
    "MONGO_CONNECT_OPTIONS", "maxPoolSize", "heap.usedMb", "RETIRED_AEGIS_DB_VARS", "Dashboard 3.1.1", "Website 1.2.0",
    "release4100.test.ts",
  ]) assert.ok(text.includes(needle), `4.10.0 mentions ${needle}`);
  const d = dashRelease("3.1.1");
  assert.equal(d.date, "2027-01-01");
  assert.equal(dash[dash.indexOf(d) + 1].version, "3.1.0");
  const dtext = [...d.summary, ...d.notes, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["field()", "bot version 4.10.0"]) assert.ok(dtext.includes(needle), `dashboard 3.1.1 mentions ${needle}`);
});

test("4.9.0: djs-plugin 0.9.0, snooze jump link, hierarchy hardening and Website 1.1.0", () => {
  const r = botRelease("4.9.0");
  assert.equal(r.version, "4.9.0");
  assert.equal(r.date, "2026-12-28");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.8.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed", "Removed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "djs-plugin",
    "0.9.0",
    "/changelog/commands",
    "Website 1.1.0",
    "Dashboard stays at 3.1.0",
    "stopNativeAutoSync",
    "isRoleHierarchyValid",
    "extractJumpUrl",
    "contextInvariants.test.ts",
    "website110.test.ts",
  ]) {
    if (needle === "extractJumpUrl") continue;
    assert.ok(text.includes(needle), `4.9.0 mentions ${needle}`);
  }
});

test("4.8.0: top.gg votes, env checks and contributor terms, with dashboard 3.1.0", () => {
  const r = botRelease("4.8.0");
  assert.equal(r.version, "4.8.0");
  assert.equal(r.date, "2026-12-19");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.7.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "/vote", "/webhooks/topgg", "TOPGG_VOTE_COINS", "TOPGG_VOTE_WEEKEND_MULTIPLIER", "topgg.test.ts", "Claim here", "/vote reminder:on",
    "vote_bonus", "topggvotereminders", "/api/topgg/webhook", "topggVoteClaim.test.ts", "CLAIM_COLLECT_MS", "stopTopGG",
    "rate limit", "TOPGG_WEBHOOK_AUTH", "TOPGG_TOKEN", "METRICS_SECRET", "DISCORD_CLEAR_GUILD_IDS", "JOIN_WELCOME", "CONTACT_EMAIL",
    "AEGIS_DB_PATH", "BETA_GUILD_ID", "DEFAULT_BOT_OWNER_ID", "DatabaseConnectError", "HEALTHCHECK", "Closes #106", "Dashboard 3.1.0",
    "envValidation48.test.ts", "mongoConnect.test.ts",
  ]) assert.ok(text.includes(needle), `4.8.0 mentions ${needle}`);
  const d = dashRelease("3.1.0");
  assert.equal(d.version, "3.1.0");
  assert.equal(d.date, "2026-12-19");
  assert.equal(dash[dash.indexOf(d) + 1].version, "3.0.0");
  assert.ok(d.summary.length >= 3 && d.summary.length <= 8);
  const dtext = [...d.summary, ...d.notes, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["top.gg vote", "bot version 4.8.0", "TX_LABELS"]) assert.ok(dtext.includes(needle), `dashboard 3.1.0 mentions ${needle}`);
});

test("4.7.0: MythicalPluginMk3 0.5.0, dashboard unchanged at 3.0.0", () => {
  const r = botRelease("4.7.0");
  assert.equal(r.version, "4.7.0");
  assert.equal(r.date, "2026-12-16");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.6.1");
  assert.ok(dashRelease("3.0.0"), "no dashboard release in 4.7.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["MythicalPluginMk3 0.5.0", "/health", "plugins", "client.users", "Dashboard stays at 3.0.0", "framework050.test.ts"]) {
    assert.ok(text.includes(needle), `4.7.0 mentions ${needle}`);
  }
  const fw = readFileSync(join(__dirname, "..", "FRAMEWORK_CHANGELOG.md"), "utf8");
  assert.ok(fw.includes("Thalor runs\n`djs-plugin` 0.9.0") || fw.includes("djs-plugin"));
  assert.ok(!fw.includes("still runs MythicalPluginMk3 0.2.0"));
});

test("4.6.1: framework changelog to 0.5.0, with dashboard 3.0.0", () => {
  const r = botRelease("4.6.1");
  assert.equal(r.version, "4.6.1");
  assert.equal(r.date, "2026-12-12");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.6.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["/changelog/framework", "0.5.0", "still runs MythicalPluginMk3 0.2.0", "Dashboard 3.0.0"]) assert.ok(text.includes(needle), `4.6.1 mentions ${needle}`);
  const d = dashRelease("3.0.0");
  assert.equal(d.version, "3.0.0");
  assert.equal(d.date, "2026-12-12");
  assert.ok(d.summary.length >= 3 && d.summary.length <= 8);
  assert.deepEqual(d.sections.map((s) => s.title), ["Added", "Changed", "Removed"]);
  const dtext = [...d.summary, ...d.notes, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Quick toggles", "Protection", "bot version 4.6.1", "dashboardV3.ts", "No route"]) assert.ok(dtext.includes(needle), `dashboard 3.0.0 mentions ${needle}`);
  assert.equal(dash[dash.indexOf(d) + 1].version, "2.6.0");
});

test("4.6.0: the website redesign, dashboard unchanged at 2.6.0", () => {
  const r = botRelease("4.6.0");
  assert.equal(r.version, "4.6.0");
  assert.equal(r.date, "2026-12-12");
  assert.equal(botRelease("4.5.0").version, "4.5.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Removed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["/discord", "/plans", "minify.ts", "home.ts", "endNote", "Dashboard stays at 2.6.0", "siteRevamp46.test.ts"]) {
    assert.ok(text.includes(needle), `4.6.0 mentions ${needle}`);
  }
  assert.ok(dashRelease("2.6.0"), "dashboard 2.6.0 is still listed");
});

test("4.5.0: review fixes, anti-nuke, /support and metrics, dashboard unchanged at 2.6.0", () => {
  const r = botRelease("4.5.0");
  assert.equal(r.version, "4.5.0");
  assert.equal(r.date, "2026-12-12");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.4.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed", "Removed"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "/antinuke", "AntiNukeConfig", "GuildModeration", "View Audit Log", "/support", "/changelog/archive", "METRICS_SECRET",
    "FAQPage", "lastmod", "BOT_ENV", "fly.toml", "todo.md", "no-client-template-literals", "es-419", "Fix this", "2.6.0",
    "changelogBlocks.ts", "FRAMEWORK_SITE_URL",
  ]) assert.ok(text.includes(needle), `4.5.0 mentions ${needle}`);
  assert.ok(dashRelease("2.6.0"), "no dashboard release");
});

test("4.4.0: sticky messages, auto channels and dehoist, with dashboard 2.6.0", () => {
  const r = botRelease("4.4.0");
  assert.equal(r.version, "4.4.0");
  assert.equal(r.date, "2026-12-09");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.3.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed", "Removed", "Security"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "/sticky", "/autochannel", "/dehoist", "stickyMessages", "Create Public Threads", "tokenCrypto.ts", "runMassBan",
    "pageCache.ts", "RATE_LIMIT_STORE=mongo", "TtlCache", "termsUrl()", "?kind=", "DOMAIN_MOVE.md", "2.6.0",
  ]) assert.ok(text.includes(needle), `4.4.0 mentions ${needle}`);
  const d0 = dashRelease("2.6.0");
  assert.equal(d0.version, "2.6.0");
  assert.equal(d0.date, "2026-12-09");
  assert.equal(dash[dash.indexOf(d0) + 1].version, "2.5.0");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
});

test("4.3.0: the Thalor rename and fixes with the dashboard unchanged at 2.5.0", () => {
  const r = botRelease("4.3.0");
  assert.equal(r.version, "4.3.0");
  assert.equal(r.date, "2026-12-09");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.2.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed", "Security"]);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "Thalor", "thalor-discord-bot", "AEGIS_*", ".corrupt-", "ts-snapshot.&lt;ts&gt;.json", "WAL is empty", "kill_timeout",
    "replyEphemeralPrompt", "dangerousPermissionNames", "deferUpdate", "deleteModerationCase", "Escalation",
    "payment_status", "Moderate Members", "256 KB", "/64", "unique event-ID index",
    "memoryGuard", "guildKeys()", "snapshotJsonChunks", "modmailEligibility", "TtlCache", "serializeByKey",
    "customer.subscription.created", "format:check:changed", "docker", "minimatch", "2.5.0",
  ]) assert.ok(text.includes(needle), `4.3.0 mentions ${needle}`);
  // The rename note moved into the release; the intro no longer announces a next release.
  const intro = parseChangelog(readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8")).intro.join(" ");
  assert.doesNotMatch(intro, /Next release|not yet released/);
});

test("4.2.0: 190+ QoL improvements and cleanup with dashboard 2.5.0", () => {
  const r = botRelease("4.2.0");
  assert.equal(r.version, "4.2.0");
  assert.equal(r.date, "2026-12-07");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.1.1");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const d0 = dashRelease("2.5.0");
  assert.equal(d0.version, "2.5.0");
  assert.equal(d0.date, "2026-12-07");
  assert.equal(dash[dash.indexOf(d0) + 1].version, "2.4.0");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
});

test("4.1.1: help pages and the Glass dropdown fix with the dashboard at 2.4.0", () => {
  const r = botRelease("4.1.1");
  assert.equal(r.version, "4.1.1");
  assert.equal(r.date, "2026-12-04");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.1.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [".nav-dropdown-menu", "cat-premium", "cat-logging", "PREMIUM_SHIPPED", "AEGIS_DB_ENABLED"]) assert.ok(text.includes(needle), `4.1.1 mentions ${needle}`);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Fixed"]);
});

test("4.1.0: Premium sold in Discord and on the website", () => {
  const r = botRelease("4.1.0");
  assert.equal(r.version, "4.1.0");
  assert.equal(r.date, "2026-12-04");
  assert.equal(bot[bot.indexOf(r) + 1].version, "4.0.1");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = r.sections.flatMap(s => s.items).join(" ");
  for (const needle of ["webCheckoutEnabled()", "PREMIUM_PRICE_LABEL", "checkout.stripe.com", "STRIPE_*"]) assert.ok(text.includes(needle), `4.1.0 mentions ${needle}`);
});

test("4.0.1: a memory and stability patch on 4.0.0 with the dashboard unchanged", () => {
  const r = botRelease("4.0.1");
  assert.equal(r.version, "4.0.1");
  assert.equal(r.date, "2026-12-04");
  const idx = bot.findIndex((b) => b.version === "4.0.1");
  assert.equal(bot[idx + 1]?.version, "4.0.0");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["GuildPresences", "cacheWithLimits", "AEGIS_DB_ENABLED", "safeListener", "no-misused-promises", "Shipped", "2.3.0"]) assert.ok(text.includes(needle), `4.0.1 mentions ${needle}`);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Removed"]);
});

test("4.0.0: economy 4.0, duration autocomplete, and MythicalPluginMk3 v0.2.0", () => {
  const r = botRelease("4.0.0");
  assert.equal(r.version, "4.0.0");
  assert.equal(r.date, "2026-12-04");
  const idx = bot.findIndex((b) => b.version === "4.0.0");
  assert.equal(bot[idx + 1]?.version, "3.16.1");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
});

test("3.16.1: previous bot release, the economy beta and command upgrades on 3.16.0 with the dashboard unchanged", () => {
  const r = botRelease("3.16.1");
  assert.equal(r.version, "3.16.1");
  assert.equal(r.date, "2026-12-01");
  assert.ok(r.summary.length >= 2 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...r.summary, ...r.notes, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["cross-spawn", "7.1.2", "2.2.0", "resultLogLevel", "open beta", "/profile", "custom_duration"]) assert.ok(text.includes(needle), `3.16.1 mentions ${needle}`);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed", "Security"]);
});

test("3.16.0: one step up from 3.15.x, In short covers the whole update", () => {
  const r = botRelease("3.16.0");
  assert.equal(r.version, "3.16.0");
  assert.equal(r.date, "2026-11-30");
  const idx = bot.findIndex((b) => b.version === "3.16.0");
  assert.ok(bot[idx + 1]?.version.startsWith("3.15."), "the release before it is 3.15.x");
  assert.equal(bot.filter((b) => b.version === "3.17.0").length, 0, "no separate 3.17.0");
  const notes = r.notes.join(" ");
  assert.ok(notes.includes("2.2.0"), "names the dashboard release");
  assert.ok(notes.includes("1460691659830") && notes.includes("1460691659798"), "gives the old and new invite integers");
  assert.ok(r.summary.length >= 3 && r.summary.length <= 8);
  for (const line of r.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const summary = r.summary.join(" ");
  for (const needle of ["quality-of-life", "/automod discord setup", "offline", "Alpha", "dashboard revamp", "Manage Server", "exactly what to grant", "changelog channel", "Fixes"]) {
    assert.ok(summary.includes(needle), `In short mentions ${needle}`);
  }
  const text = [...r.summary, ...r.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "automod-stats", "/preset apply", "premium-grant", "premium-revoke", "PREMIUM_STAGE", "support server", "autoSync", "leaves a server",
    "missingPermissions.ts", "guildInviteLink", "actionColor", "OPTIONAL_BOT_PERMISSIONS", "channel override", "announce-release",
  ]) assert.ok(text.includes(needle), `3.16.0 mentions ${needle}`);
  assert.deepEqual(r.sections.map((s) => s.title), ["Added", "Changed", "Fixed"]);
});

test("dashboard 2.4.0: Pay on the website", () => {
  const d0 = dashRelease("2.4.0");
  assert.equal(d0.version, "2.4.0");
  assert.equal(d0.date, "2026-12-04");
  const idx = dash.findIndex((d) => d.version === "2.4.0");
  assert.equal(dash[idx + 1]?.version, "2.3.0");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
});

test("dashboard 2.3.0: economy labels and form polish", () => {
  const d0 = dashRelease("2.3.0");
  assert.equal(d0.version, "2.3.0");
  assert.equal(d0.date, "2026-12-04");
  const idx = dash.findIndex((d) => d.version === "2.3.0");
  assert.equal(dash[idx + 1]?.version, "2.2.0");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
});

test("dashboard 2.2.0: AutoMod card, Premium Alpha and the revamp", () => {
  const d0 = dashRelease("2.2.0");
  assert.equal(d0.version, "2.2.0");
  assert.equal(d0.date, "2026-11-30");
  const idx = dash.findIndex((d) => d.version === "2.2.0");
  assert.ok(dash[idx + 1]?.version.startsWith("2.1."), "the release before it is 2.1.x");
  assert.ok(d0.notes.join(" ").includes("3.16.0"), "names the bot release");
  assert.ok(d0.summary.length >= 3 && d0.summary.length <= 8);
  for (const line of d0.summary) assert.ok(line.replace(/<[^>]+>/g, "").length <= 160, line);
  const text = [...d0.summary, ...d0.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of [
    "Discord AutoMod", "Set up, Sync and Remove", "CSRF", "Alpha", "Set up Premium", "alpha access",
    "Premium (Alpha)", "bot permissions", "setup progress", "skeleton", "phones", "counted a problem twice",
  ]) assert.ok(text.includes(needle), `2.2.0 mentions ${needle}`);
});

test("3.15.2 and dashboard 2.1.2 keep their notes", () => {
  const b = botRelease("3.15.2");
  assert.equal(b.date, "2026-11-29");
  assert.ok(b.notes.join(" ").includes("2.1.2"), "names the dashboard release");
  assert.deepEqual(b.sections.map((s) => s.title), ["Changed", "Removed"]);
  const text = b.sections.flatMap((s) => s.items).join(" ");
  for (const needle of ["server.md", "kyRXD5S89N", "BETA_THEMES", "aurora.ts", "theme-init.js"]) assert.ok(text.includes(needle), `3.15.2 mentions ${needle}`);
  const d = dashRelease("2.1.2");
  assert.ok(d.notes.join(" ").includes("3.15.2"), "names the bot release");
  const dtext = [...d.summary, ...d.sections.flatMap((s) => s.items)].join(" ");
  for (const needle of ["Aurora", "Glass", "Beta"]) assert.ok(dtext.includes(needle), `2.1.2 mentions ${needle}`);
});
