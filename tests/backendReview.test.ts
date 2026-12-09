/**
 * Follow-up review of src/ after 4.3.0: cache expiry, the Premium cache race,
 * gateway dedupe memory, reminder snooze timing, the database ping timer, and
 * the changelog's Unreleased section on the site.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { TtlCache } from "../src/utils/ttlCache";
import { clearPremiumCache, isPremium, setPremiumStore } from "../src/services/premium";
import { memoryPremiumStore } from "../src/services/premiumStore";
import type { Entitlement } from "../src/services/premiumState";
import {
  MAX_EVENT_KEYS,
  eventKey,
  isDuplicateEvent,
  resetDeletedMessageTracker,
  trackedEventKeyCount,
} from "../src/services/deletedMessages";
import { SNOOZE_LOCK_HOLD_MS } from "../src/bot/interactions/reminders";
import { BAN_LIST_CACHE_MAX } from "../src/commands/moderation/lib/bannedUsers";

const src = (...p: string[]) => readFileSync(join(__dirname, "..", "src", ...p), "utf8");

/* Review: TtlCache, ban list cache */

test("TtlCache drops expired entries on later writes instead of keeping them until it is full", () => {
  let now = 10_000;
  const cache = new TtlCache<string>(1_000, 100, () => now);
  for (let i = 0; i < 50; i++) cache.set(`k${i}`, "v");
  assert.equal(cache.size, 50);
  now += 1_500;
  cache.set("fresh", "v");
  assert.equal(cache.size, 1);
  assert.equal(cache.get("fresh"), "v");
  assert.ok(BAN_LIST_CACHE_MAX <= 50, "only a few 1,000-ban lists are cached at once");
});

/* Review: Premium cache race */

const GUILD = "300000000000000001";
function entitlement(status: Entitlement["status"]): Entitlement {
  const at = new Date(1_700_000_000_000);
  return {
    guildId: GUILD,
    userId: null,
    subscriptionId: "sub_1",
    customerId: null,
    status,
    currentPeriodEnd: null,
    pastDueSince: null,
    cancelAt: null,
    lastEventAt: at,
    createdAt: at,
    updatedAt: at,
  };
}

test("a Premium lookup that started before a webhook cleared the cache does not store its stale answer", async () => {
  const store = memoryPremiumStore();
  let gate!: () => void;
  let reads = 0;
  const realForGuild = store.forGuild.bind(store);
  store.forGuild = async (g) => {
    reads++;
    const rows = await realForGuild(g);
    await new Promise<void>((r) => {
      gate = r;
    });
    return rows;
  };
  setPremiumStore(store);
  try {
    const slow = isPremium(GUILD);
    const shared = isPremium(GUILD);
    await new Promise((r) => setImmediate(r));
    assert.equal(reads, 1, "concurrent misses share one read");
    await store.save(entitlement("active"));
    clearPremiumCache(GUILD); // the webhook
    gate();
    assert.equal(await slow, false, "that lookup read the old rows");
    assert.equal(await shared, false);
    store.forGuild = realForGuild;
    assert.equal(await isPremium(GUILD), true, "the stale answer was not cached");
  } finally {
    setPremiumStore(null);
  }
});

test("an entitlement that moves to another server clears the old server's cached answer", () => {
  assert.match(
    src("services", "premium.ts"),
    /existing\.guildId !== t\.entitlement\.guildId\) clearPremiumCache\(existing\.guildId\)/,
  );
});

/* Review: gateway dedupe */

test("dedupe keys holding a whole message are hashed, a longer ttl is honoured, and the map is capped", () => {
  resetDeletedMessageTracker();
  const long = `123:456:${"x".repeat(4000)}`;
  assert.ok(eventKey("log_edit", long).length < 64);
  assert.equal(eventKey("msg_create", "123"), "msg_create:123");
  assert.equal(isDuplicateEvent("log_edit", long), false);
  assert.equal(isDuplicateEvent("log_edit", long), true);
  assert.equal(
    isDuplicateEvent("log_edit", `${long}y`),
    false,
    "a different edit is not a duplicate",
  );
  assert.equal(isDuplicateEvent("member_join", "g:u", 30_000), false);
  assert.equal(isDuplicateEvent("member_join", "g:u", 30_000), true);
  for (let i = 0; i < MAX_EVENT_KEYS + 10; i++) isDuplicateEvent("msg_create", String(i));
  assert.equal(trackedEventKeyCount(), MAX_EVENT_KEYS);
  resetDeletedMessageTracker();
  const dm = src("services", "deletedMessages.ts");
  assert.match(
    dm,
    /if \(now >= until\) handledEventKeys\.delete\(key\)/,
    "the sweep uses each key's own expiry",
  );
});

/* Review: snooze, status ping */

test("reminder snooze acknowledges before the database work and keeps its lock after saving", () => {
  const r = src("bot", "interactions", "reminders.ts");
  const handler = r.slice(r.indexOf("snoozingMessages.add(lockKey)"));
  assert.ok(handler.indexOf("await interaction.deferUpdate()") < handler.indexOf("await snooze("));
  assert.match(r, /setTimeout\(\(\) => snoozingMessages\.delete\(lockKey\), SNOOZE_LOCK_HOLD_MS\)/);
  assert.ok(!/interaction\.update\(/.test(r), "no update() after deferUpdate");
  assert.ok(!/await interaction\.reply\(\{\s*content: `❌ You already have/.test(r));
  assert.ok(SNOOZE_LOCK_HOLD_MS >= 30_000);
});

test("the database ping clears its 2-second timer", () => {
  const s = src("services", "statusMonitor.ts");
  assert.match(s, /finally \{\s*if \(timer\) clearTimeout\(timer\);/);
});

/* Changelog: an Unreleased section at the top is not shown on the site */

test("the site's changelog lists released versions only, with or without an Unreleased section on top", async () => {
  const { getChangelog, parseChangelog } = await import("../src/web/changelog");
  const { VERSION } = await import("../src/version");
  const md = readFileSync(join(__dirname, "..", "CHANGELOG.md"), "utf8");
  const file = parseChangelog(md).releases;
  const pending = file.filter((r) => r.date === null);
  assert.ok(
    pending.length <= 1 && (pending.length === 0 || file[0] === pending[0]),
    "at most one Unreleased section, first",
  );
  const site = getChangelog().releases;
  assert.ok(site.every((r) => r.date !== null));
  assert.equal(site.length, file.length - pending.length);
  assert.equal(site[0].version, VERSION, "the newest shipped release is the running version");
});
