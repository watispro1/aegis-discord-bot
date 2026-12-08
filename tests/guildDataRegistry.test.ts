import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import mongoose from "mongoose";
import {
  AEGIS_GUILD_COLLECTIONS, AEGIS_RETENTION, MEMORY_GUILD_STORES, MONGO_GUILD_STORES, NOT_GUILD_SCOPED, mongoModel,
} from "../src/services/guildData/registry";
import { VALID_COLLECTIONS } from "../src/database/aegisDb/engine";
import { defaultPurgeDeps } from "../src/services/guildData/purge";

const SRC = path.join(__dirname, "..", "src");

function sourceFiles(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(e => {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) return sourceFiles(p);
    return e.name.endsWith(".ts") ? [p] : [];
  });
}

/** Every `mongoose.model("Name", …)` in the source, with the file that declares it. */
function declaredModels(): Map<string, string> {
  const out = new Map<string, string>();
  for (const file of sourceFiles(SRC)) {
    for (const m of fs.readFileSync(file, "utf8").matchAll(/mongoose\.model\(\s*["'](\w+)["']/g)) out.set(m[1], file);
  }
  return out;
}

const registered = new Set(MONGO_GUILD_STORES.map(s => s.model));

test("every Mongo model in src is in the purge registry or listed as not guild-scoped", () => {
  const declared = declaredModels();
  assert.ok(declared.size >= 30, `found only ${declared.size} models; the scan is broken`);
  const missing = [...declared.keys()].filter(name => !registered.has(name) && !(name in NOT_GUILD_SCOPED));
  assert.deepEqual(missing, [], `add these to MONGO_GUILD_STORES (or NOT_GUILD_SCOPED with a reason): ${missing.join(", ")}`);
});

test("a model with a guildId field is never filed as not guild-scoped", () => {
  for (const file of new Set(declaredModels().values())) require(file);
  const withGuild = mongoose.modelNames().filter(name => mongoose.model(name).schema.path("guildId"));
  assert.ok(withGuild.length >= 30);
  const unlisted = withGuild.filter(name => !registered.has(name));
  assert.deepEqual(unlisted, [], `models with guildId missing from the registry: ${unlisted.join(", ")}`);
  for (const name of Object.keys(NOT_GUILD_SCOPED)) {
    if (mongoose.modelNames().includes(name)) assert.equal(mongoose.model(name).schema.path("guildId"), undefined, `${name} has guildId`);
  }
});

test("each registry entry resolves to its model, and retention fields exist on the schema", () => {
  assert.equal(new Set(MONGO_GUILD_STORES.map(s => s.model)).size, MONGO_GUILD_STORES.length, "duplicate entry");
  for (const store of MONGO_GUILD_STORES) {
    const model = mongoModel(store.model) as unknown as mongoose.Model<unknown>;
    assert.equal(model.modelName, store.model);
    assert.ok(model.schema.path("guildId"), `${store.model} has no guildId`);
    if (store.retention) assert.ok(model.schema.path(store.retention.field), `${store.model}.${store.retention.field} missing`);
  }
});

test("every AegisDB collection is purged", () => {
  assert.deepEqual([...VALID_COLLECTIONS].sort(), [...AEGIS_GUILD_COLLECTIONS].sort());
  for (const col of Object.keys(AEGIS_RETENTION)) assert.ok(AEGIS_GUILD_COLLECTIONS.includes(col as never));
});

test("every memory store has a purge step", () => {
  const steps = defaultPurgeDeps().memory;
  assert.deepEqual(Object.keys(steps).sort(), MEMORY_GUILD_STORES.map(s => s.name).sort());
});

test("retention windows match the privacy page", () => {
  const legal = fs.readFileSync(path.join(SRC, "web", "pages", "legal.ts"), "utf8");
  const days = (model: string) => MONGO_GUILD_STORES.find(s => s.model === model)?.retention?.days;
  assert.equal(days("Warning"), 365);
  assert.equal(days("ModerationCase"), 365);
  assert.equal(days("StaffNote"), 365);
  assert.equal(days("UserActivity"), 180);
  assert.equal(days("DashboardAudit"), 180);
  assert.equal(days("MemberFlow"), 120);
  assert.equal(days("EconomyTransaction"), 90);
  assert.equal(days("Incident"), 90);
  assert.match(legal, /deleted automatically 90 days after it closes/);
  assert.match(legal, /Deleted automatically 90 days after the incident ends/);
  assert.match(legal, /Deleted automatically after 120 days/);
  assert.match(legal, /Deleted automatically after 180 days/);
  assert.match(legal, /14 days after Thalor is removed/);
});
