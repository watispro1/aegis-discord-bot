/**
 * Bot and backend fixes after 4.3.0, items 4 and 5 of the 4.3.0 review: bulk
 * ban in /massban, and timeout extension cases revoked on undo.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { runMassBan, type BanApi } from "../src/services/massBan";
import { TimeoutActionState } from "../src/commands/moderation/timeout/logic";

const src = (...p: string[]) => readFileSync(join(__dirname, "..", "src", ...p), "utf8");

/* 4. Bulk ban */

function fakeBans(opts: { bulkFails?: boolean; refuse?: string[] } = {}) {
  const calls = { bulk: 0, one: [] as string[] };
  const api: BanApi = {
    async bulk(ids) {
      calls.bulk++;
      if (opts.bulkFails) throw Object.assign(new Error("Missing Permissions"), { code: 50013 });
      return {
        bannedUsers: ids.filter((id) => !opts.refuse?.includes(id)),
        failedUsers: ids.filter((id) => opts.refuse?.includes(id)),
      };
    },
    async one(id) {
      calls.one.push(id);
      if (opts.refuse?.includes(id)) throw new Error("nope");
    },
  };
  return { api, calls };
}

test("runMassBan uses one bulk request when it may, and reports the users Discord refused", async () => {
  const { api, calls } = fakeBans({ refuse: ["3"] });
  const r = await runMassBan(["1", "2", "3", "2"], api, {
    reason: "raid",
    deleteMessageSeconds: 86_400,
    canBulk: true,
  });
  assert.equal(calls.bulk, 1);
  assert.deepEqual(calls.one, []);
  assert.deepEqual(r, { banned: ["1", "2"], failed: ["3"], bulk: true });
});

test("runMassBan falls back to one at a time when bulk is refused or not allowed", async () => {
  const errors: Array<string | null> = [];
  const progress: number[] = [];
  const a = fakeBans({ bulkFails: true, refuse: ["2"] });
  const r = await runMassBan(
    ["1", "2", "3"],
    a.api,
    { reason: "raid", deleteMessageSeconds: 0, canBulk: true, onProgress: (d) => progress.push(d) },
    (id) => errors.push(id),
  );
  assert.deepEqual(r, { banned: ["1", "3"], failed: ["2"], bulk: false });
  assert.deepEqual(errors, [null, "2"]);
  assert.deepEqual(progress, [1, 2, 3]);

  const b = fakeBans();
  await runMassBan(["1"], b.api, { reason: "r", deleteMessageSeconds: 0, canBulk: false });
  assert.equal(b.calls.bulk, 0);
  assert.deepEqual(b.calls.one, ["1"]);
  assert.deepEqual(
    await runMassBan([], b.api, { reason: "r", deleteMessageSeconds: 0, canBulk: true }),
    { banned: [], failed: [], bulk: false },
  );
});

test("/massban bans through guild.bans.bulkCreate when Thalor has Ban Members and Manage Server", () => {
  const massban = src("commands", "moderation", "massban.ts");
  assert.match(massban, /guild\.bans\.bulkCreate\(ids, opts\)/);
  assert.match(
    massban,
    /permissions\.has\(\[PermissionFlagsBits\.BanMembers, PermissionFlagsBits\.ManageGuild\]\)/,
  );
  assert.ok(
    !/for \(const \[n, id\] of fresh\.ban\.entries\(\)\)/.test(massban),
    "no hand-rolled ban loop left",
  );
});

/* 5. Timeout extension cases */

test("TimeoutActionState revokes the timeout's case and every extension, once each", () => {
  const s = new TimeoutActionState("case1");
  s.recordExtension("ext1");
  s.recordExtension(null);
  s.recordExtension("ext2");
  s.recordExtension("ext1");
  assert.deepEqual(s.casesToRevoke(), ["case1", "ext1", "ext2"]);
  const noCase = new TimeoutActionState(null);
  noCase.recordExtension("ext1");
  assert.deepEqual(noCase.casesToRevoke(), ["ext1"]);
});

test("TimeoutActionState runs presses one at a time, and a failed press does not block the next", async () => {
  const s = new TimeoutActionState("c");
  const order: string[] = [];
  let release!: () => void;
  const first = s.run(async () => {
    order.push("undo:start");
    await new Promise<void>((r) => {
      release = r;
    });
    order.push("undo:end");
  });
  const second = s.run(async () => {
    order.push("extend");
  });
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(order, ["undo:start"]);
  release();
  await Promise.all([first, second]);
  assert.deepEqual(order, ["undo:start", "undo:end", "extend"]);
  await assert.rejects(
    s.run(async () => {
      throw new Error("boom");
    }),
  );
  assert.equal(await s.run(async () => 42), 42);
});

test("the timeout buttons revoke extension cases on undo and refuse presses after it", () => {
  const actions = src("commands", "moderation", "timeout", "actions.ts");
  assert.match(actions, /state\.casesToRevoke\(\)/);
  assert.match(actions, /state\.recordExtension\(extendCaseId\)/);
  assert.match(actions, /state\.undone && bi\.customId !== `timeout_cases_\$\{target\.id\}`/);
  assert.match(actions, /state\.run\(fn\)/);
});
