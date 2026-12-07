/**
 * 4.0.1 memory and stability changes:
 *  - no GuildPresences intent, and /userinfo without presence data;
 *  - bounded discord.js caches and sweepers, with the starboard reading star
 *    counts from Discord instead of the (now empty) reaction cache;
 *  - safeListener for async event handlers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { GatewayIntentBits, Options, Routes } from "discord.js";
import {
  BOT_SWEEPERS,
  MEMBER_CACHE_PER_GUILD,
  MESSAGE_CACHE_PER_CHANNEL,
  MESSAGE_LIFETIME_SECONDS,
  botIntents,
  cacheLimitSettings,
  keepOwnMember,
  makeBotCache,
} from "../src/bot/cacheOptions";
import { presenceFields } from "../src/services/userInfoFormat";
import {
  emojiRouteIdentifier,
  fetchStarTally,
  findStarReaction,
  rawEmojiString,
  type RestGetter,
} from "../src/services/starboardReactions";
import { listenerFailureCount, resetListenerFailureCount, safeListener } from "../src/utils/safeListener";

const read = (rel: string) => fs.readFileSync(path.join(__dirname, "..", rel), "utf8");
const tick = () => new Promise((r) => setImmediate(r));

// ── Item 1: GuildPresences ───────────────────────────────────────────────────

test("intents: GuildPresences is not requested; the intents features need still are", () => {
  const intents = botIntents();
  assert.ok(!intents.includes(GatewayIntentBits.GuildPresences), "no presence intent");
  for (const needed of [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    GatewayIntentBits.GuildMessageReactions,
    GatewayIntentBits.DirectMessages,
  ]) assert.ok(intents.includes(needed), GatewayIntentBits[needed]);
  const client = read("src/bot/client.ts");
  assert.match(client, /intents: botIntents\(\)/);
  assert.doesNotMatch(client, /GatewayIntentBits\.GuildPresences/);
  assert.doesNotMatch(client, /Required for user\.setPresence/, "the wrong comment is gone");
});

test("userinfo: no presence data means no Status or Activity field (not a fake 'Offline')", () => {
  assert.deepEqual(presenceFields(null), []);
  assert.deepEqual(presenceFields(undefined), []);
  assert.deepEqual(presenceFields({ status: null, activities: [] }), []);
  const src = read("src/commands/general/userinfo.ts");
  assert.match(src, /presenceFields\(member\.presence\)/);
  assert.doesNotMatch(src, /presence\?\.status \?\? "offline"/, "no 'offline' default");
});

test("userinfo: presence data, if Discord ever sends it, still renders", () => {
  const [status, activity] = presenceFields({ status: "dnd", activities: [{ type: 0, name: "Chess" }] });
  assert.deepEqual(status, { name: "🏷️ Status", value: "🔴 Dnd", inline: true });
  assert.equal(activity.value, "Playing **Chess**");
  assert.equal(presenceFields({ status: "online", activities: [{ type: 4, name: "Custom Status", state: "brb" }] })[1].value, "brb");
  assert.equal(presenceFields({ status: "idle" }).length, 1, "no activity field without an activity");
});

test("docs no longer tell self-hosters to enable the Presence intent", () => {
  assert.doesNotMatch(read("src/web/pages/docs.ts"), /Message Content and Presence intents/);
  assert.doesNotMatch(read("README.md"), /Message Content and Presence intents/);
  assert.match(read("DEPLOYMENT.md"), /Presence Intent\*\* is not needed/);
});

// ── Item 2: cache limits and sweepers ───────────────────────────────────────

test("cache limits: presences and reactions are not cached; messages and members are bounded", () => {
  const s = cacheLimitSettings() as Record<string, unknown>;
  assert.equal(s.PresenceManager, 0);
  assert.equal(s.ReactionManager, 0);
  assert.equal(s.MessageManager, MESSAGE_CACHE_PER_CHANNEL);
  assert.equal(MESSAGE_CACHE_PER_CHANNEL, 50);
  const members = s.GuildMemberManager as { maxSize: number; keepOverLimit: unknown };
  assert.equal(members.maxSize, MEMBER_CACHE_PER_GUILD);
  assert.equal(typeof members.keepOverLimit, "function");
  assert.equal(typeof makeBotCache(), "function");
  const client = read("src/bot/client.ts");
  assert.match(client, /makeCache: makeBotCache\(\)/);
  assert.match(client, /sweepers: BOT_SWEEPERS/);
});

test("cache limits: the member cache always keeps the bot's own member", () => {
  const client = { user: { id: "bot" } };
  assert.equal(keepOwnMember({ id: "bot", client } as never), true);
  assert.equal(keepOwnMember({ id: "someone", client } as never), false);
  assert.equal(keepOwnMember({ id: "bot", client: { user: null } } as never), false, "before login nothing is pinned");

  // The same LimitedCollection discord.js builds from these settings.
  const factory = Options.cacheWithLimits({ GuildMemberManager: { maxSize: 2, keepOverLimit: (m: { id: string; client: typeof client }) => keepOwnMember(m as never) } });
  const coll = factory(class GuildMemberManager {} as never, class {} as never, { name: "GuildMemberManager" } as never) as unknown as Map<string, unknown>;
  coll.set("bot", { id: "bot", client });
  coll.set("a", { id: "a", client });
  coll.set("b", { id: "b", client });
  coll.set("c", { id: "c", client });
  assert.ok(coll.has("bot"), "bot member survives eviction");
  assert.ok(coll.size <= 3);
});

test("sweepers: cached messages swept after 30 minutes, archived threads swept", () => {
  assert.equal(MESSAGE_LIFETIME_SECONDS, 1800);
  assert.deepEqual(BOT_SWEEPERS.messages, { interval: 300, lifetime: 1800 });
  assert.ok(BOT_SWEEPERS.threads && "lifetime" in BOT_SWEEPERS.threads && BOT_SWEEPERS.threads.lifetime > 0);
});

test("features that read old messages still work from partials and fetch", () => {
  const client = read("src/bot/client.ts");
  assert.match(client, /Partials\.Message, Partials\.Channel, Partials\.Reaction, Partials\.GuildMember/);
  // Edit log and automod on edits fetch a partial message; the delete log copes with an uncached one.
  assert.match(read("src/bot/events/serverLogs.ts"), /newMessage\.partial \? await newMessage\.fetch\(\)/);
  assert.match(client, /newMessage\.partial \? await newMessage\.fetch\(\)/);
  assert.match(read("src/services/logFormat.ts"), /Unknown \(message was not cached\)/);
  // Starboard fetches the message and reads the count from Discord, not from reaction.fetch().
  const starboard = read("src/bot/events/starboard.ts");
  assert.match(starboard, /reaction\.message\.partial\s*\?\s*await reaction\.message\.fetch\(\)/);
  assert.doesNotMatch(starboard, /reaction\.fetch\(\)/);
  assert.match(read("src/services/starboard.ts"), /fetchStarTally\(message\.client\.rest/);
  // /roleinfo lists role members from its full fetch, not from the capped cache.
  assert.match(read("src/commands/general/roleinfo.ts"), /fetched\.filter\(m => m\.roles\.cache\.has\(role\.id\)\)/);
});

test("starboard: finds the configured star by unicode name or custom emoji form", () => {
  const reactions = [
    { count: 2, emoji: { id: null, name: "👍" } },
    { count: 5, emoji: { id: null, name: "⭐" } },
    { count: 3, emoji: { id: "123", name: "goldstar" } },
    { count: 4, emoji: { id: "456", name: "spin", animated: true } },
  ];
  assert.equal(findStarReaction(reactions, "⭐")?.count, 5);
  assert.equal(findStarReaction(reactions, "<:goldstar:123>")?.count, 3);
  assert.equal(findStarReaction(reactions, "goldstar")?.count, 3);
  assert.equal(findStarReaction(reactions, "<a:spin:456>")?.count, 4);
  assert.equal(findStarReaction(reactions, "🌟"), null);
  assert.equal(findStarReaction(undefined, "⭐"), null);
  assert.equal(rawEmojiString({ id: "1", name: "x", animated: true }), "<a:x:1>");
  assert.equal(emojiRouteIdentifier({ id: null, name: "⭐" }), encodeURIComponent("⭐"));
  assert.equal(emojiRouteIdentifier({ id: "123", name: "goldstar" }), "goldstar:123");
  assert.equal(emojiRouteIdentifier({ id: "456", name: "spin", animated: true }), "a:spin:456");
});

function fakeRest(message: unknown, users: unknown): RestGetter & { calls: string[] } {
  const calls: string[] = [];
  return {
    calls,
    get(route: `/${string}`) {
      calls.push(route);
      return Promise.resolve(route.includes("/reactions/") ? users : message);
    },
  };
}

test("starboard: the star count comes from the message Discord returns, and the author's own star is detected", async () => {
  const rest = fakeRest({ reactions: [{ count: 4, emoji: { id: null, name: "⭐" } }] }, [{ id: "u1" }, { id: "author" }]);
  const tally = await fetchStarTally(rest, "c1", "m1", "author", "⭐", true);
  assert.deepEqual(tally, { count: 4, authorReacted: true });
  assert.equal(rest.calls[0], Routes.channelMessage("c1", "m1"));
  assert.equal(rest.calls[1], Routes.channelMessageReaction("c1", "m1", encodeURIComponent("⭐")));

  const selfStarAllowed = fakeRest({ reactions: [{ count: 4, emoji: { id: null, name: "⭐" } }] }, []);
  assert.deepEqual(await fetchStarTally(selfStarAllowed, "c1", "m1", "author", "⭐", false), { count: 4, authorReacted: false });
  assert.equal(selfStarAllowed.calls.length, 1, "no user lookup when self-starring is allowed");

  const none = fakeRest({ reactions: [] }, []);
  assert.deepEqual(await fetchStarTally(none, "c1", "m1", "author", "⭐", true), { count: 0, authorReacted: false }, "all stars removed: count 0");

  const failing: RestGetter = { get: () => Promise.reject(new Error("Unknown Message")) };
  await assert.rejects(fetchStarTally(failing, "c1", "m1", "author", "⭐", true), /Unknown Message/, "the caller decides what a failed read means");
});

// ── Item 4: safeListener ─────────────────────────────────────────────────────

test("safeListener: a rejected async handler is logged with its label, never left unhandled", async () => {
  resetListenerFailureCount();
  const lines: string[] = [];
  const log = { error: (m: string) => lines.push(m) };
  const unhandled: unknown[] = [];
  const onUnhandled = (e: unknown) => unhandled.push(e);
  process.on("unhandledRejection", onUnhandled);
  try {
    const listener = safeListener("messageCreate", async (n: number) => { await tick(); if (n > 1) throw new Error("boom"); }, log);
    const ret = listener(2);
    assert.equal(ret, undefined, "returns void, not a promise");
    listener(1);
    await tick(); await tick(); await tick();
  } finally {
    process.off("unhandledRejection", onUnhandled);
  }
  assert.deepEqual(unhandled, []);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /Event handler failed \(messageCreate\)/);
  assert.equal(listenerFailureCount(), 1);
});

test("safeListener: a synchronous throw is caught too; arguments pass through", () => {
  resetListenerFailureCount();
  const lines: string[] = [];
  const seen: unknown[] = [];
  const listener = safeListener("x", (a: string, b: number) => { seen.push(a, b); throw new Error("sync"); }, { error: (m: string) => lines.push(m) });
  assert.doesNotThrow(() => listener("a", 1));
  assert.deepEqual(seen, ["a", 1]);
  assert.equal(lines.length, 1);
  assert.equal(listenerFailureCount(), 1);
});

test("safeListener: a broken logger can't turn a handled error into an unhandled one", async () => {
  const listener = safeListener("x", () => Promise.reject(new Error("boom")), { error: () => { throw new Error("logger down"); } });
  assert.doesNotThrow(() => listener());
  await tick();
});

test("async Discord event handlers are wrapped; unhandled rejections no longer exit", () => {
  const client = read("src/bot/client.ts");
  assert.doesNotMatch(client, /client\.on\(Events\.\w+, async /, "no bare async client listener in client.ts");
  assert.match(client, /client\.on\(Events\.InteractionCreate, safeListener\("interactionCreate", async/);
  const logs = read("src/bot/events/serverLogs.ts");
  assert.doesNotMatch(logs, /client\.on\(Events\.\w+, async /, "no bare async listener in serverLogs.ts");
  assert.doesNotMatch(read("src/services/discordEntitlements.ts"), /client\.on\(Events\.\w+, async /);
  assert.match(read("src/main.ts"), /client\.once\(Events\.ClientReady, safeListener\(/);
  assert.match(read("eslint.config.mjs"), /"@typescript-eslint\/no-misused-promises": "error"/);
});
