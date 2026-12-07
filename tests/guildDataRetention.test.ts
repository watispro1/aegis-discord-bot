import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbEngine } from "../src/database/aegisDb/engine";
import { MONGO_GUILD_STORES } from "../src/services/guildData/registry";
import { sweepRetention } from "../src/services/guildData/retention";
import { memoryModels } from "./helpers/memoryGuildModels";

// These tests exercise the AegisDB mirror, which is off by default since 4.2.0.
process.env.AEGIS_DB_ENABLED = "true";

const G = "222222222222222222";
const DAY = 86_400_000;
const NOW = Date.parse("2026-11-28T12:00:00Z");

const dirs: string[] = [];
const engines: AegisDbEngine[] = [];
after(() => {
  for (const e of engines) e.close();
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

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

  const results = await sweepRetention(NOW, { model: name => models[name], aegis: () => null });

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
  await sweepRetention(NOW, { model: name => models[name], aegis: () => null });
  assert.equal(models.WatchlistEntry.rows.length, 2);
  assert.deepEqual(models.ModmailThread.rows.map(r => r.status), ["open"]);
});

test("AegisDB copies of cases and warnings expire with their Mongo originals", async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aegis-retention-"));
  dirs.push(dir);
  const e = new AegisDbEngine(dir);
  engines.push(e);
  const old = NOW - 366 * DAY;
  const recent = NOW - 10 * DAY;
  e.put("cases", `case:${G}:1`, { case_id: 1, created_at: old });
  e.put("cases", `case:${G}:2`, { case_id: 2, created_at: recent });
  e.put("case_refs", `case_ref:${G}:a`, 1);
  e.put("case_refs", `case_ref:${G}:b`, 2);
  e.put("warnings", `warn:${G}:u:1`, { created_at: old });
  e.put("warnings", `warn:${G}:u:2`, { created_at: recent });
  e.put("guild_configs", `cfg:${G}`, { created_at: old });

  const models = memoryModels();
  const results = await sweepRetention(NOW, { model: name => models[name], aegis: () => e });

  assert.deepEqual(e.prefixScan("cases", "").map(([k]) => k), [`case:${G}:2`]);
  assert.deepEqual(e.prefixScan("case_refs", "").map(([k]) => k), [`case_ref:${G}:b`]);
  assert.deepEqual(e.prefixScan("warnings", "").map(([k]) => k), [`warn:${G}:u:2`]);
  assert.equal(e.prefixScan("guild_configs", "").length, 1, "settings have no window");
  assert.equal(results.find(r => r.store === "aegisdb:cases")?.deleted, 1);
});

test("one failing store does not stop the sweep", async () => {
  const models = memoryModels();
  models.Warning.failNext = 1;
  models.StaffNote.insert({ guildId: G, createdAt: new Date(NOW - 400 * DAY) });
  const results = await sweepRetention(NOW, { model: name => models[name], aegis: () => null });
  assert.match(results.find(r => r.store === "Warning")?.error ?? "", /injected/);
  assert.equal(models.StaffNote.rows.length, 0);
});
