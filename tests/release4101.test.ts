/**
 * 4.10.1, dashboard 3.2.0 and website 1.3.0: the 192 MB heap cap in
 * `npm start` and the Dockerfile, the public command catalog (no bot-owner
 * tools), page ETags, New and Popular quick links on /commands, and the
 * Logging page's "Mod log and /voice" card and bulk buttons.
 */
import { before, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { commands, loadCommands } from "../src/commands/loader";
import {
  buildCatalog,
  catalogStats,
  clearCatalogCache,
  getCommand,
  groupByCategory,
  INTERNAL_CATEGORIES,
  isPublicCommand,
  publicCommandNames,
} from "../src/web/catalog";
import { htmlEtag, htmlNotModified } from "../src/web/htmlEtag";
import { POPULAR_COMMANDS, quickLinks, renderCommands } from "../src/web/pages/commands";
import { newCommandVersions, renderChangelogCommands } from "../src/web/pages/changelogCommands";
import type { ChangelogRelease } from "../src/web/changelog";
import { renderSettings, type GuildContext } from "../src/web/dashboard/views";
import {
  logRoute,
  missingVoicePermissions,
  voiceModerationPanel,
  voiceModerationState,
} from "../src/web/dashboard/views/voiceModeration";
import { dashboardScript } from "../src/web/dashboard/client";
import { dashboardLoggingScript } from "../src/web/dashboard/clientLogging";
import { styles } from "../src/web/theme";
import type { SiteConfig } from "../src/web/pages";
import { VERSION } from "../src/version";

const root = join(__dirname, "..");
const read = (p: string) => readFileSync(join(root, p), "utf8");
const cfg: SiteConfig = {
  inviteUrl: "#",
  supportUrl: "",
  version: VERSION,
  contactEmail: "",
  assetVersion: "t",
};

before(async () => {
  await loadCommands();
  clearCatalogCache();
});

// ── Heap cap ────────────────────────────────────────────────────────────────

test("npm start and the Docker image cap the heap at 192 MB", () => {
  const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string> };
  assert.equal(pkg.scripts.start, "node --max-old-space-size=192 dist/main.js");
  assert.match(
    read("Dockerfile"),
    /^CMD \["node", "--max-old-space-size=192", "dist\/main\.js"\]$/m,
  );
  assert.match(read("DEPLOYMENT.md"), /already start Node with\s+`--max-old-space-size=192`/);
});

// ── Public command catalog ──────────────────────────────────────────────────

test("the public catalog leaves out the bot-owner tools but they stay registered", () => {
  assert.ok(INTERNAL_CATEGORIES.has("developer"));
  assert.ok(commands.has("developer"), "/developer is still loaded");
  const names = buildCatalog().map((c) => c.name);
  assert.ok(!names.includes("developer"));
  assert.ok(!names.includes("sync"));
  assert.ok(names.includes("ban") && names.includes("voice"));
  assert.equal(getCommand("developer"), undefined);
  assert.equal(getCommand("sync"), undefined);
  assert.deepEqual(publicCommandNames(), names);
  assert.ok(!groupByCategory().some((g) => g.category === "developer"));
  assert.equal(catalogStats().commands, names.length);
  const publicLoaded = [...commands.values()].filter((c) => isPublicCommand(c)).length;
  assert.equal(names.length, publicLoaded);
  assert.ok(publicLoaded < commands.size);
  assert.equal(isPublicCommand({ category: "developer" }), false);
  assert.equal(isPublicCommand({ category: "moderation" }), true);
});

test("/commands and /changelog/commands never show /developer or /sync", () => {
  const html = renderCommands(cfg, {});
  assert.ok(!html.includes('id="cmd-developer"'));
  assert.ok(!html.includes('id="cmd-sync"'));
  assert.ok(!html.includes('value="developer"'), "no Developer category filter");
  assert.ok(html.includes('id="cmd-ban"'));
  const cc = renderChangelogCommands(cfg, {});
  assert.ok(!/href="\/changelog\/commands\?q=developer"/.test(cc));
});

test("the 404 handler and site stats use the public command names", () => {
  const server = read("src/web/server.ts");
  assert.match(server, /suggestPages\(req\.path, SUGGESTABLE, publicCommandNames\(\)\)/);
  assert.match(server, /commands: publicCommandNames\(\)\.length/);
});

// ── Page ETags ──────────────────────────────────────────────────────────────

test("htmlEtag is a stable weak tag and htmlNotModified matches it", () => {
  const a = htmlEtag("<p>hi</p>");
  assert.match(a, /^W\/"[A-Za-z0-9_-]{22}"$/);
  assert.equal(a, htmlEtag("<p>hi</p>"));
  assert.notEqual(a, htmlEtag("<p>hello</p>"));
  assert.equal(htmlNotModified(a, a), true);
  assert.equal(htmlNotModified(a.slice(2), a), true, "strong form of the same tag");
  assert.equal(htmlNotModified(`"x", ${a}`, a), true, "in a list");
  assert.equal(htmlNotModified("*", a), true);
  assert.equal(htmlNotModified('W/"other"', a), false);
  assert.equal(htmlNotModified(undefined, a), false);
  assert.equal(htmlNotModified(["x"], a), false);
});

test("cached public pages send an ETag and answer 304, live pages do not", () => {
  const server = read("src/web/server.ts");
  assert.match(server, /if \(cacheable && !route\.live\) \{\s*const etag = htmlEtag\(html\);/);
  assert.match(server, /res\.status\(304\)\.end\(\)/);
});

// ── New and Popular quick links ─────────────────────────────────────────────

const rel = (
  version: string,
  date: string,
  sections: Array<[string, string[]]>,
): ChangelogRelease =>
  ({
    version,
    id: `v${version}`,
    date,
    summary: [],
    notes: [],
    sections: sections.map(([title, items]) => ({ title, items })),
  }) as unknown as ChangelogRelease;

test("newCommandVersions: only live commands first added in the recent releases", () => {
  const releases = [
    rel("3.0.0", "2027-01-03", [
      ["Added", ["New <code>/alpha</code> command."]],
      ["Fixed", ["<code>/ban</code> fix."]],
    ]),
    rel("2.0.0", "2027-01-02", [
      ["Added", ["New <code>/beta</code> command."]],
      ["Changed", ["<code>/gamma</code> change."]],
    ]),
    rel("1.0.0", "2027-01-01", [["Added", ["<code>/ban</code> and <code>/gamma</code>."]]]),
  ];
  const live = new Set(["alpha", "beta", "ban", "gamma"]);
  assert.deepEqual([...newCommandVersions(releases, live)].sort(), [
    ["alpha", "3.0.0"],
    ["beta", "2.0.0"],
  ]);
  assert.deepEqual([...newCommandVersions(releases, live, 1)], [["alpha", "3.0.0"]]);
  assert.equal(newCommandVersions(releases, new Set(["ban"])).size, 0);
  assert.equal(newCommandVersions([], live).size, 0);
});

test("quickLinks lists new commands with a badge, then popular ones, skipping unknown names", () => {
  const catalog = buildCatalog();
  const html = quickLinks(
    catalog,
    new Map([
      ["voice", "4.10.0"],
      ["nope", "1.0.0"],
    ]),
  );
  assert.match(
    html,
    /href="#cmd-voice">\/voice <span class="tag tag-new" title="Added in version 4\.10\.0">New<\/span>/,
  );
  assert.ok(!html.includes("nope"));
  for (const n of POPULAR_COMMANDS)
    if (getCommand(n)) assert.ok(html.includes(`href="#cmd-${n}"`), n);
  assert.equal(quickLinks([], new Map()), "");
});

test("/commands shows the quick links unfiltered and a New badge on /voice", () => {
  const html = renderCommands(cfg, {});
  assert.match(html, /class="cref-quick"/);
  assert.match(html, /New in 4\.10\.0/);
  assert.ok(
    !renderCommands(cfg, { q: "ban" }).includes('class="cref-quick"'),
    "hidden while filtering",
  );
  assert.match(styles, /\.cref-quick-link/);
  assert.match(styles, /\.tag\.tag-new/);
});

test("social previews name the PNG image type", () => {
  assert.match(renderCommands(cfg, {}), /<meta property="og:image:type" content="image\/png">/);
});

// ── Dashboard: Logging page ─────────────────────────────────────────────────

const GUILD = "700000000000000001";
const CH = "700000000000000010";
const VC = "700000000000000011";
const viewer = { userId: "700000000000000002", username: "aj", globalName: null, csrf: "x" };
const ctx: GuildContext = {
  guild: { id: GUILD, name: "G", memberCount: 1 },
  viewer,
  nameOf: () => null,
};
const channels = [
  { id: CH, name: "mod-log", parent: null },
  { id: VC, name: "voice-log", parent: null },
];
const guild = (over: Record<string, unknown> = {}) =>
  ({
    loggingEnabled: true,
    loggingChannelId: CH,
    logCategories: null,
    logChannels: null,
    escalation: { enabled: false, thresholds: [], warnExpiryDays: null },
    ...over,
  }) as never;

test("logRoute: on with the main or own channel, or off with the reason", () => {
  assert.deepEqual(logRoute(guild(), "modActions", channels), {
    state: "on",
    channelId: CH,
    channelName: "mod-log",
    override: false,
  });
  assert.deepEqual(
    logRoute(guild(), "voiceEvents", channels),
    { state: "off", why: "category-off" },
    "voice activity is opt-in",
  );
  assert.deepEqual(
    logRoute(
      guild({ logCategories: { voiceEvents: true }, logChannels: { voiceEvents: VC } }),
      "voiceEvents",
      channels,
    ),
    { state: "on", channelId: VC, channelName: "voice-log", override: true },
  );
  assert.deepEqual(logRoute(guild({ loggingEnabled: false }), "modActions", channels), {
    state: "off",
    why: "logging-off",
  });
  assert.deepEqual(logRoute(guild({ loggingChannelId: null }), "modActions", channels), {
    state: "off",
    why: "no-channel",
  });
  assert.deepEqual(
    logRoute(guild({ logCategories: { modActions: false } }), "modActions", channels),
    { state: "off", why: "category-off" },
  );
  const unseen = logRoute(
    guild({ loggingChannelId: "700000000000000099" }),
    "modActions",
    channels,
  );
  assert.deepEqual(unseen, {
    state: "on",
    channelId: "700000000000000099",
    channelName: null,
    override: false,
  });
});

test("missingVoicePermissions names what each missing permission blocks", () => {
  assert.deepEqual(missingVoicePermissions({ move: true, mute: true, deafen: true }), []);
  assert.deepEqual(
    missingVoicePermissions({ move: false, mute: true, deafen: false }).map((m) => m.name),
    ["Move Members", "Deafen Members"],
  );
  assert.match(
    missingVoicePermissions({ move: false, mute: true, deafen: true })[0].blocks,
    /disconnect, move and moveall/,
  );
});

test("the Mod log and /voice card says where actions go and which permissions are missing", () => {
  const snapshot = { guild: guild() } as never;
  const html = voiceModerationPanel(
    ctx,
    voiceModerationState(snapshot, channels, { move: true, mute: false, deafen: true }),
  );
  assert.match(html, /id="voice-moderation"/);
  assert.match(html, /Posted to <code class="inline">#mod-log<\/code>/);
  assert.match(html, /href="#f-cat_voiceEvents"/);
  assert.match(html, /1 missing/);
  assert.match(html, /<strong>Mute Members<\/strong>/);
  assert.match(html, /\/voice actions are not cases/);
  assert.match(
    voiceModerationPanel(ctx, voiceModerationState(snapshot, channels, null)),
    /Unknown/,
  );
  assert.match(
    voiceModerationPanel(
      ctx,
      voiceModerationState(snapshot, channels, { move: true, mute: true, deafen: true }),
    ),
    /All set/,
  );
  assert.ok(
    !voiceModerationPanel(
      { ...ctx, guild: { ...ctx.guild, name: "<b>" } },
      voiceModerationState(snapshot, [{ id: CH, name: "<x>", parent: null }], null),
    ).includes("#<x>"),
    "channel names are escaped",
  );
});

test("the Logging page renders the card and the bulk buttons; other sections do not", () => {
  const snapshot = { guild: guild() } as never;
  const logging = renderSettings(
    cfg,
    ctx,
    "logging",
    snapshot,
    { values: {}, errors: {} },
    channels,
    [],
    null,
    new Set(),
    null,
    null,
    null,
    null,
    { move: false, mute: false, deafen: false },
  );
  assert.match(logging, /Mod log and \/voice/);
  assert.match(logging, /3 missing/);
  assert.match(logging, /data-log-bulk="all"/);
  assert.match(logging, /data-log-bulk="defaults"/);
  assert.match(logging, /data-log-grid/);
  const escalation = renderSettings(
    cfg,
    ctx,
    "escalation",
    snapshot,
    { values: {}, errors: {} },
    channels,
    [],
    null,
  );
  assert.ok(!escalation.includes("Mod log and /voice"));
  assert.ok(
    read("src/web/dashboard/routes/settings.ts").includes(
      'section === "logging" ? deps.bot.botVoicePermissions?.(ctx.guild.id) ?? null : null',
    ),
  );
});

test("the logging bulk script parses, is in dashboard.js and keeps voice activity out of Defaults", () => {
  assert.doesNotThrow(() => new Function(dashboardLoggingScript));
  assert.ok(dashboardScript.includes(dashboardLoggingScript));
  assert.match(dashboardLoggingScript, /b\.name !== 'cat_voiceEvents'/);
  assert.match(dashboardLoggingScript, /dispatchEvent\(new Event\('change'/);
  assert.match(styles, /\.voice-mod-list/);
  assert.match(styles, /\.log-bulk/);
});
