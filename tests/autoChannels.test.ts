/**
 * Auto-thread and auto-publish channels (Unreleased): the pure rules, the
 * manager with a fake store and fake Discord, and the off-by-default guarantees.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { MessageType } from "discord.js";
import {
  AUTO_CHANNEL_MAX,
  PUBLISH_PER_HOUR,
  PublishLimiter,
  archiveMinutes,
  autoChannelLine,
  plainSnippet,
  threadName,
  threadTemplateProblem,
  wantsPublish,
  wantsThread,
  type AutoMessage,
} from "../src/services/autoChannelLogic";
import {
  AutoChannelManager,
  type AutoChannelRow,
  type AutoChannelStore,
} from "../src/services/autoChannelService";
import { isSystemMessage } from "../src/bot/events/channelFeatures";
import { AutoChannelModel } from "../src/database/featureModels";

const G = "100000000000000001";
const C1 = "200000000000000001";
const C2 = "200000000000000002";
const BOT = "900000000000000009";

// ── Auto-channels: pure rules ───────────────────────────────────────────────

test("archive minutes: only Discord's four values, else one day", () => {
  assert.equal(archiveMinutes(60), 60);
  assert.equal(archiveMinutes(10080), 10080);
  assert.equal(archiveMinutes(30), 1440);
  assert.equal(archiveMinutes(null), 1440);
});

test("thread names: placeholders, mentions and links stripped, fallback and 100-character cap", () => {
  const now = Date.UTC(2026, 11, 9);
  assert.equal(
    threadName(null, {
      userName: "Ana",
      content: "Add a **dark** mode <@123456789012345678> https://x.y",
      now,
    }),
    "Add a dark mode",
  );
  assert.equal(
    threadName("{user} - {date}", { userName: "Ana", content: "", now }),
    "Ana - 2026-12-09",
  );
  assert.equal(
    threadName(null, { userName: "Ana", content: "https://only.a/link", now }),
    "Ana's thread",
  );
  assert.equal(
    threadName("{content}", { userName: "Ana", content: "<:wave:123456789012345678> hi", now }),
    "wave hi",
  );
  assert.ok(
    threadName("{content} {content}", { userName: "A", content: "z".repeat(200), now }).length <=
      100,
  );
  assert.equal(plainSnippet("a\n\nb   c"), "a b c");
});

test("thread template check: one line, at most 100 characters, empty means default", () => {
  assert.equal(threadTemplateProblem(""), null);
  assert.equal(threadTemplateProblem("{user}'s idea"), null);
  assert.ok(threadTemplateProblem("a\nb"));
  assert.ok(threadTemplateProblem("x".repeat(101)));
});

const msg = (extra: Partial<AutoMessage> = {}): AutoMessage => ({
  authorId: "1",
  authorIsBot: false,
  webhook: false,
  system: false,
  inThread: false,
  hasThread: false,
  ...extra,
});

test("who gets a thread: members by default, bots and webhooks only when asked, never twice", () => {
  const on = { thread: true, threadBots: false };
  assert.equal(wantsThread(msg(), on, BOT), true);
  assert.equal(wantsThread(msg(), { thread: false, threadBots: false }, BOT), false);
  assert.equal(wantsThread(msg({ authorIsBot: true }), on, BOT), false);
  assert.equal(wantsThread(msg({ webhook: true }), on, BOT), false);
  assert.equal(wantsThread(msg({ webhook: true }), { thread: true, threadBots: true }, BOT), true);
  assert.equal(
    wantsThread(msg({ authorId: BOT, authorIsBot: true }), { thread: true, threadBots: true }, BOT),
    false,
  );
  assert.equal(wantsThread(msg({ hasThread: true }), on, BOT), false);
  assert.equal(wantsThread(msg({ inThread: true }), on, BOT), false);
  assert.equal(wantsThread(msg({ system: true }), on, BOT), false);
});

test("what gets published: crosspostable member posts; bots when asked; never Thalor's own", () => {
  const on = { publish: true, publishBots: false };
  assert.equal(wantsPublish({ ...msg(), crosspostable: true }, on, BOT), true);
  assert.equal(wantsPublish({ ...msg(), crosspostable: false }, on, BOT), false);
  assert.equal(wantsPublish({ ...msg({ webhook: true }), crosspostable: true }, on, BOT), false);
  assert.equal(
    wantsPublish(
      { ...msg({ webhook: true }), crosspostable: true },
      { publish: true, publishBots: true },
      BOT,
    ),
    true,
  );
  assert.equal(
    wantsPublish(
      { ...msg({ authorId: BOT }), crosspostable: true },
      { publish: true, publishBots: true },
      BOT,
    ),
    false,
  );
});

test("publish limiter: 10 per channel per hour, sliding, and prunes idle channels", () => {
  const l = new PublishLimiter();
  for (let i = 0; i < PUBLISH_PER_HOUR; i++) assert.equal(l.take(C1, i * 1000), true);
  assert.equal(l.take(C1, 20_000), false);
  assert.equal(l.take(C2, 20_000), true, "per channel");
  assert.equal(l.take(C1, 3_600_000 + 500), true, "the first one slid out of the window");
  l.prune(10 * 3_600_000);
  assert.equal(l.size, 0);
});

test("auto-channel list line shows both modes", () => {
  const line = autoChannelLine({
    channelId: C1,
    thread: true,
    threadName: null,
    archiveMinutes: 4320,
    threadBots: true,
    publish: true,
    publishBots: false,
  });
  assert.match(line, /threads \(“\{content\}”, archive after 3 days, bots too\)/);
  assert.match(line, /auto-publish/);
});

// ── Auto-channels: manager ──────────────────────────────────────────────────

function memoryAutoStore(): AutoChannelStore & { rows: Map<string, AutoChannelRow> } {
  const map = new Map<string, AutoChannelRow>();
  return {
    rows: map,
    async all() {
      return [...map.values()];
    },
    async listGuild(g) {
      return [...map.values()].filter((r) => r.guildId === g);
    },
    async patch(guildId, channelId, patch) {
      const base: AutoChannelRow = map.get(channelId) ?? {
        guildId,
        channelId,
        thread: false,
        threadName: null,
        archiveMinutes: 1440,
        threadBots: false,
        publish: false,
        publishBots: false,
      };
      const next = { ...base, ...patch };
      if (!next.thread && !next.publish) {
        map.delete(channelId);
        return null;
      }
      map.set(channelId, next);
      return next;
    },
    async remove(id) {
      return map.delete(id);
    },
  };
}

test("auto-channel manager: turning both modes off deletes the row and the index entry", async () => {
  const store = memoryAutoStore();
  const m = new AutoChannelManager(store);
  await m.update(G, C1, { thread: true });
  assert.ok(m.get(C1));
  await m.update(G, C1, { publish: true });
  await m.update(G, C1, { thread: false });
  assert.equal(m.get(C1)?.publish, true);
  assert.equal(await m.update(G, C1, { publish: false }), null);
  assert.equal(m.get(C1), undefined);
  assert.equal(store.rows.size, 0);
});

test("auto-channel manager: opens a thread and publishes, then stops publishing at the hourly limit", async () => {
  const store = memoryAutoStore();
  const threads: string[] = [];
  let published = 0;
  const m = new AutoChannelManager(store, () => Date.UTC(2026, 0, 1));
  m.attach({
    startThread: async (_c, _m, name) => {
      threads.push(name);
      return true;
    },
    crosspost: async () => {
      published++;
      return true;
    },
    botUserId: () => BOT,
  });
  await m.update(G, C1, { thread: true, publish: true, threadName: "{user}: {content}" });
  const ev = {
    ...msg(),
    channelId: C1,
    messageId: "m",
    content: "Patch notes",
    userName: "Ana",
    crosspostable: true,
  };
  assert.deepEqual(await m.onMessage(ev), { thread: true, published: true, limited: false });
  assert.deepEqual(threads, ["Ana: Patch notes"]);
  for (let i = 1; i < PUBLISH_PER_HOUR; i++) await m.onMessage(ev);
  assert.equal(published, PUBLISH_PER_HOUR);
  assert.equal((await m.onMessage(ev)).limited, true);
  assert.equal(published, PUBLISH_PER_HOUR);
  assert.deepEqual(
    await m.onMessage({ ...ev, channelId: C2 }),
    { thread: false, published: false, limited: false },
    "unconfigured channel",
  );
});

test("auto-channels: capped per server, and a new row has both modes off", () => {
  assert.equal(AUTO_CHANNEL_MAX, 15);
  const doc = new AutoChannelModel({ guildId: G, channelId: C1 });
  assert.equal(doc.thread, false);
  assert.equal(doc.publish, false);
  assert.equal(doc.archiveMinutes, 1440);
});

test("system messages (joins, pins, boosts) never trigger channel features", () => {
  assert.equal(isSystemMessage(MessageType.Default), false);
  assert.equal(isSystemMessage(MessageType.Reply), false);
  assert.equal(isSystemMessage(MessageType.UserJoin), true);
  assert.equal(isSystemMessage(MessageType.ChannelPinnedMessage), true);
});
