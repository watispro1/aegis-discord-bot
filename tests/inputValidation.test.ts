/**
 * Central input guards: plain-data checks at the edges (settings import),
 * the global Mongoose plugin under every query, and the length caps on
 * free-text slash command options. No database or network.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import mongoose from "mongoose";
import { UnsafeInputError, assertPlain, plainInputProblem, unsafeQueryProblem } from "../src/utils/mongoSafe";
import { checkQuery } from "../src/database/querySafety";
import { exportSettings, parseSettingsImport } from "../src/web/dashboard/settingsTransfer";
import { normalizeGuildConfig } from "../src/services/guildConfigNormalize";
import { DEFAULT_ECONOMY_CONFIG } from "../src/services/economyLogic";
import { GuildConfigModel } from "../src/database/mongo";
import type { AutomodConfig } from "../src/services/automod";

test("plainInputProblem: plain data passes; operators, dotted and prototype keys, odd types and oversize fail", () => {
  assert.equal(plainInputProblem({ a: "x", b: [1, true, null], c: { d: "y" } }), null);
  const bad: unknown[] = [
    { $ne: null }, { a: { $gt: "" } }, { "a.b": 1 }, JSON.parse('{"__proto__": {"admin": true}}'), { constructor: 1 },
    { a: "x".repeat(10_001) }, { a: new Array(1001).fill(0) }, { a: Number.NaN }, { a: new Date() }, { a: () => 1 },
    Object.fromEntries(Array.from({ length: 201 }, (_, i) => [`k${i}`, 1])),
  ];
  for (const value of bad) assert.notEqual(plainInputProblem(value), null, JSON.stringify(value)?.slice(0, 60));
  let deep: unknown = "x";
  for (let i = 0; i < 9; i++) deep = { n: deep };
  assert.notEqual(plainInputProblem(deep), null, "nesting past the limit");
  assert.throws(() => assertPlain({ $where: "1" }), UnsafeInputError);
  assert.doesNotThrow(() => assertPlain({ list: ["a", "b"] }));
});

test("unsafeQueryProblem: allows the operators Thalor builds, refuses server-side JavaScript and prototype keys", () => {
  assert.equal(unsafeQueryProblem({ guildId: "1", createdAt: { $gte: new Date() }, status: { $in: ["a"] } }), null);
  assert.equal(unsafeQueryProblem({ $expr: { $gt: ["$a", 1] } }), null);
  assert.equal(unsafeQueryProblem({ $set: { "votes.123": [1] } }), null);
  assert.match(String(unsafeQueryProblem({ $where: "sleep(1000)" })), /\$where/);
  assert.match(String(unsafeQueryProblem({ a: { $elemMatch: { $where: "1" } } })), /\$where/);
  assert.match(String(unsafeQueryProblem({ $expr: { $function: { body: "", args: [], lang: "js" } } })), /\$function/);
  assert.notEqual(unsafeQueryProblem({ $set: JSON.parse('{"__proto__": {"x": 1}}') }), null);
});

test("the Mongoose plugin refuses unsafe filters and updates before anything is sent", async () => {
  assert.throws(() => checkQuery({ getFilter: () => ({ $where: "1" }), getUpdate: () => null }), UnsafeInputError);
  assert.throws(() => checkQuery({ getFilter: () => ({}), getUpdate: () => ({ $set: JSON.parse('{"constructor": 1}') }) }), UnsafeInputError);
  assert.doesNotThrow(() => checkQuery({ getFilter: () => ({ guildId: "1" }), getUpdate: () => ({ $set: { prefix: "!" } }) }));
  // On a real model the hook rejects without a connection, so nothing is buffered or sent.
  mongoose.set("bufferCommands", false);
  await assert.rejects(GuildConfigModel.findOne({ $where: "true" }).exec(), UnsafeInputError);
  await assert.rejects(GuildConfigModel.updateOne({ guildId: "1" }, { $set: { a: { $function: {} } } }).exec(), UnsafeInputError);
  await assert.rejects(GuildConfigModel.aggregate([{ $match: { $where: "1" } }]).exec(), UnsafeInputError);
});

const GUILD = "800000000000000001";
const ctx = { textChannelIds: new Set<string>(), hiddenChannelIds: new Set<string>(), roles: new Map() };
const validExport = (): Record<string, unknown> => JSON.parse(JSON.stringify(exportSettings(
  GUILD, "x", normalizeGuildConfig(GUILD), { guildId: GUILD } as unknown as AutomodConfig, DEFAULT_ECONOMY_CONFIG,
)));

test("settings import: $-keys, dotted keys, prototype keys, arrays where text belongs and oversized values are rejected", () => {
  assert.equal(parseSettingsImport(JSON.stringify(validExport()), ctx).ok, true);
  const mutate = (fn: (doc: Record<string, unknown>) => void): string => {
    const doc = validExport();
    fn(doc);
    return JSON.stringify(doc);
  };
  const config = (doc: Record<string, unknown>) => doc.config as Record<string, unknown>;
  const cases: Array<[string, string]> = [
    ["$ key", mutate(d => { config(d).welcomeChannelId = { $ne: null }; })],
    ["dotted key", mutate(d => { config(d)["escalation.enabled"] = true; })],
    ["prototype key", mutate(d => { d.config = JSON.parse(`{"__proto__": {"isAdmin": true}, "prefix": "!"}`); })],
    ["oversized string", mutate(d => { config(d).welcomeMessage = "x".repeat(6_001); })],
    ["oversized array", mutate(d => { d.automod = { words: { list: new Array(1_001).fill("w") } }; })],
  ];
  for (const [label, text] of cases) {
    const r = parseSettingsImport(text, ctx);
    assert.equal(r.ok, false, label);
  }
  // An array or object where a string belongs is dropped by normalisation, never saved as-is.
  const typed = parseSettingsImport(mutate(d => { config(d).prefix = ["!", "?"]; config(d).welcomeMessage = { text: "hi" }; }), ctx);
  assert.ok(typed.ok);
  const saved = typed.update as Record<string, unknown>;
  assert.ok(saved && typeof saved === "object");
  for (const key of ["prefix", "welcomeMessage"]) {
    const v = saved[key];
    assert.ok(v === undefined || typeof v === "string", `${key} stays a string`);
  }
});

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? walk(p) : p.endsWith(".ts") ? [p] : [];
  });
}

test("every free-text slash command option and modal text box has a maximum length or fixed choices", () => {
  const missing: string[] = [];
  for (const file of [...walk("src/commands"), ...walk("src/bot"), ...walk("src/services")]) {
    const src = readFileSync(file, "utf8").replace(/^\s*\/\/.*$/gm, "");
    for (let at = src.indexOf("addStringOption("); at !== -1; at = src.indexOf("addStringOption(", at + 1)) {
      let depth = 0, i = at + "addStringOption".length;
      do { depth += src[i] === "(" ? 1 : src[i] === ")" ? -1 : 0; i++; } while (depth > 0 && i < src.length);
      const block = src.slice(at, i);
      if (!block.includes("setMaxLength") && !block.includes("addChoices")) missing.push(`${file}: ${block.slice(0, 60)}`);
    }
    // A modal text box: the builder chain up to the next statement end.
    for (let at = src.indexOf("new TextInputBuilder("); at !== -1; at = src.indexOf("new TextInputBuilder(", at + 1)) {
      const end = src.indexOf(";", at);
      const chain = src.slice(at, end === -1 ? undefined : end);
      if (!/setMaxLength|maxLength|max_length/.test(chain)) missing.push(`${file}: ${chain.slice(0, 60)}`);
    }
  }
  assert.deepEqual(missing, []);
});
