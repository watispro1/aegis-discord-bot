/**
 * Sticky messages (Unreleased): the pure rules, the manager with a fake store,
 * fake timers and fake Discord, and the off-by-default guarantees.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  STICKY_DELAY_MS,
  STICKY_HEADER,
  STICKY_MAX_LENGTH,
  STICKY_MIN_INTERVAL_MS,
  nextRepostDelay,
  normalizeStickyText,
  shouldBump,
  stickyListLine,
  stickyPayload,
} from "../src/services/stickyLogic";
import { StickyManager, type StickyRow, type StickyStore } from "../src/services/stickyService";
import { StickyMessageModel } from "../src/database/featureModels";
import { PREMIUM_LIMITS, limitValue } from "../src/config/premium";

const G = "100000000000000001";
const C1 = "200000000000000001";
const C2 = "200000000000000002";
const BOT = "900000000000000009";

// ── Sticky: pure rules ──────────────────────────────────────────────────────

test("sticky text: \\n becomes a line break, blank and over-long text is refused", () => {
  assert.deepEqual(normalizeStickyText("  Rules\\nBe kind  "), {
    ok: true,
    text: "Rules\nBe kind",
  });
  assert.equal(normalizeStickyText("   ").ok, false);
  const long = normalizeStickyText("x".repeat(STICKY_MAX_LENGTH + 1));
  assert.equal(long.ok, false);
  assert.match((long as { error: string }).error, /under 1,800 characters/);
  assert.equal(normalizeStickyText("x".repeat(STICKY_MAX_LENGTH)).ok, true);
});

test("sticky payload: a card by default, plain text under a header, never over 2,000 characters", () => {
  const card = stickyPayload("Hello", true);
  assert.equal(card.content, undefined);
  assert.equal(card.embeds?.[0].description, "Hello");
  const text = stickyPayload("x".repeat(STICKY_MAX_LENGTH), false);
  assert.ok(text.content!.startsWith(STICKY_HEADER));
  assert.ok(text.content!.length <= 2000);
});

test("sticky timing: first re-post waits the delay, a recent re-post pushes the next one out", () => {
  assert.equal(nextRepostDelay(1_000_000, null), STICKY_DELAY_MS);
  assert.equal(nextRepostDelay(1_000_000, 1_000_000 - 1_000), STICKY_MIN_INTERVAL_MS - 1_000);
  assert.equal(nextRepostDelay(1_000_000, 1_000_000 - 60_000), STICKY_DELAY_MS);
});

test("sticky bump: only in sticky channels, never for Thalor's own posts or system messages", () => {
  assert.equal(shouldBump({ hasSticky: true, authorId: "1", botUserId: BOT, system: false }), true);
  assert.equal(
    shouldBump({ hasSticky: false, authorId: "1", botUserId: BOT, system: false }),
    false,
  );
  assert.equal(
    shouldBump({ hasSticky: true, authorId: BOT, botUserId: BOT, system: false }),
    false,
  );
  assert.equal(shouldBump({ hasSticky: true, authorId: "1", botUserId: BOT, system: true }), false);
});

test("sticky list line: flattened, shortened preview with the channel", () => {
  const line = stickyListLine({
    channelId: C1,
    content: `line one\nline two ${"y".repeat(100)}`,
    embed: false,
  });
  assert.match(line, new RegExp(`^<#${C1}> · text · line one line two`));
  assert.ok(line.endsWith("…"));
});

// ── Sticky: manager ─────────────────────────────────────────────────────────

function memoryStickyStore(rows: StickyRow[] = []): StickyStore & { rows: Map<string, StickyRow> } {
  const map = new Map(rows.map((r) => [r.channelId, { ...r }]));
  return {
    rows: map,
    async allChannels() {
      return [...map.values()].map((r) => ({ guildId: r.guildId, channelId: r.channelId }));
    },
    async get(id) {
      return map.get(id) ?? null;
    },
    async listGuild(g) {
      return [...map.values()].filter((r) => r.guildId === g);
    },
    async upsert(r) {
      const row = { ...r, lastMessageId: map.get(r.channelId)?.lastMessageId ?? null };
      map.set(r.channelId, row);
      return row;
    },
    async setLastMessage(id, m) {
      const r = map.get(id);
      if (r) r.lastMessageId = m;
    },
    async remove(id) {
      const r = map.get(id) ?? null;
      map.delete(id);
      return r;
    },
  };
}

function fakeTimers() {
  const armed: { fn: () => void; ms: number }[] = [];
  return {
    armed,
    setTimer: (fn: () => void, ms: number) => {
      armed.push({ fn, ms });
      return armed.length as unknown as ReturnType<typeof setTimeout>;
    },
    clearTimer: () => undefined,
  };
}

const row = (channelId: string, extra: Partial<StickyRow> = {}): StickyRow => ({
  guildId: G,
  channelId,
  content: "Read the rules",
  embed: true,
  lastMessageId: null,
  createdBy: "1",
  ...extra,
});

test("sticky manager: one timer per burst, Thalor's own messages ignored", async () => {
  const store = memoryStickyStore([row(C1)]);
  const timers = fakeTimers();
  const m = new StickyManager({
    store,
    setTimer: timers.setTimer,
    clearTimer: timers.clearTimer,
    now: () => 0,
  });
  m.attach({ post: async () => "m1", remove: async () => undefined, botUserId: () => BOT });
  assert.equal(await m.load(), 1);
  assert.equal(
    m.onMessage({ channelId: C2, authorId: "1", system: false }),
    false,
    "no sticky there",
  );
  assert.equal(m.onMessage({ channelId: C1, authorId: BOT, system: false }), false, "own post");
  assert.equal(m.onMessage({ channelId: C1, authorId: "1", system: false }), true);
  assert.equal(
    m.onMessage({ channelId: C1, authorId: "2", system: false }),
    false,
    "already armed",
  );
  assert.equal(timers.armed.length, 1);
  assert.equal(timers.armed[0].ms, STICKY_DELAY_MS);
  assert.equal(m.pending, 1);
});

test("sticky manager: re-post posts a fresh copy, deletes the old one and remembers the new ID", async () => {
  const store = memoryStickyStore([row(C1, { lastMessageId: "old" })]);
  const removed: string[] = [];
  const m = new StickyManager({ store });
  m.attach({
    post: async () => "new",
    remove: async (_c, id) => {
      removed.push(id);
    },
    botUserId: () => BOT,
  });
  await m.load();
  assert.equal(await m.repost(C1), "new");
  assert.deepEqual(removed, ["old"]);
  assert.equal(store.rows.get(C1)!.lastMessageId, "new");
});

test("sticky manager: a failed post keeps the old copy; a removed row drops the channel", async () => {
  const store = memoryStickyStore([row(C1, { lastMessageId: "old" })]);
  const removed: string[] = [];
  const m = new StickyManager({ store });
  m.attach({
    post: async () => null,
    remove: async (_c, id) => {
      removed.push(id);
    },
    botUserId: () => BOT,
  });
  await m.load();
  assert.equal(await m.repost(C1), null);
  assert.deepEqual(removed, []);
  assert.equal(store.rows.get(C1)!.lastMessageId, "old");
  store.rows.delete(C1);
  await m.repost(C1);
  assert.equal(m.has(C1), false);
});

test("sticky manager: clear deletes the last copy; forgetGuild drops only that server", async () => {
  const store = memoryStickyStore([
    row(C1, { lastMessageId: "last" }),
    { ...row(C2), guildId: "100000000000000002" },
  ]);
  const removed: string[] = [];
  const m = new StickyManager({ store });
  m.attach({
    post: async () => "x",
    remove: async (_c, id) => {
      removed.push(id);
    },
    botUserId: () => BOT,
  });
  await m.load();
  assert.ok(await m.clear(C1));
  assert.deepEqual(removed, ["last"]);
  assert.equal(m.has(C1), false);
  assert.equal(m.forgetGuild("100000000000000002"), 1);
  assert.equal(m.has(C2), false);
  assert.equal(await m.clear(C1), null, "nothing left to clear");
});

test("sticky: free servers get 3, Premium 10, and the schema needs no setting to stay off", () => {
  assert.equal(limitValue("stickyMessages", false), 3);
  assert.equal(limitValue("stickyMessages", true), 10);
  assert.ok(PREMIUM_LIMITS.stickyMessages.premium > PREMIUM_LIMITS.stickyMessages.free);
  const doc = new StickyMessageModel({ guildId: G, channelId: C1, content: "x", createdBy: "1" });
  assert.equal(doc.embed, true);
  assert.equal(doc.lastMessageId, null);
});
