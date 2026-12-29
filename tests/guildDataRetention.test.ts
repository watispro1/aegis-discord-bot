import { test } from "node:test";
import assert from "node:assert/strict";
import { MONGO_GUILD_STORES } from "../src/services/guildData/registry";
import { sweepRetention } from "../src/services/guildData/retention";
import { memoryModels } from "./helpers/memoryGuildModels";

const G = "222222222222222222";
const DAY = 86_400_000;
const NOW = Date.parse("2026-11-28T12:00:00Z");

test("the sweep removes only rows past their documented window", async () => {
  const models = memoryModels();
  for (const store of MONGO_GUILD_STORES) {
    const field = store.retention?.field ?? "createdAt";
    const days = store.retention?.days ?? 0;
    models[store.model].insert(
      { guildId: G, tag: "expired", [field]: new Date(NOW - (days + 1) * DAY) },
      { guildId: G, tag: "fresh", [field]: new Date(NOW - Math.max(0, days - 1) * DAY + 60_000) },
      { guildId: G, tag: "no date", [field]: null },
    );
  }

  const results = await sweepRetention(NOW, { model: name => models[name] });

  for (const store of MONGO_GUILD_STORES) {
    const tags = models[store.model].rows.map(r => r.tag).sort();
    if (store.retention) {
      assert.deepEqual(tags, ["fresh", "no date"], `${store.model} should drop only the expired row`);
      assert.equal(results.find(r => r.store === store.model)?.deleted, 1);
    } else {
      assert.deepEqual(tags, ["expired", "fresh", "no date"], `${store.model} has no window and must be untouched`);
    }
  }
});

test("watchlist entries and ModMail transcripts go once their expiry passes", async () => {
  const models = memoryModels();
  models.WatchlistEntry.insert({ guildId: G, expiresAt: new Date(NOW - 1000) }, { guildId: G, expiresAt: new Date(NOW + 1000) }, { guildId: G, expiresAt: null });
  models.ModmailThread.insert({ guildId: G, status: "closed", expiresAt: new Date(NOW - 1000) }, { guildId: G, status: "open", expiresAt: null });
  await sweepRetention(NOW, { model: name => models[name] });
  assert.equal(models.WatchlistEntry.rows.length, 2);
  assert.deepEqual(models.ModmailThread.rows.map(r => r.status), ["open"]);
});

test("one failing store does not stop the sweep", async () => {
  const models = memoryModels();
  models.Warning.failNext = 1;
  models.StaffNote.insert({ guildId: G, createdAt: new Date(NOW - 400 * DAY) });
  const results = await sweepRetention(NOW, { model: name => models[name] });
  assert.match(results.find(r => r.store === "Warning")?.error ?? "", /injected/);
  assert.equal(models.StaffNote.rows.length, 0);
});
