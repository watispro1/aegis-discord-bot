/** 4.3.0: AegisDB guild index (prefixScan without a full scan) and streamed snapshots. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbEngine, guildOfKey } from "../src/database/aegisDb/engine";
import { aegisGuildIds, purgeAegisGuild } from "../src/database/aegisDb/guildData";
import { listCases, leaderboard } from "../src/database/aegisDb/operations";
import { listSnapshots, snapshotJsonChunks } from "../src/database/aegisDb/snapshots";
import { writeChunksAtomic } from "../src/database/aegisDb/atomicFile";

const G1 = "100000000000000001";
const G2 = "100000000000000002";
const U1 = "200000000000000001";
const U2 = "200000000000000002";

const dirs: string[] = [];
function tmpDir(name: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `thalor-430-${name}-`));
  dirs.push(d);
  return d;
}
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

const keys = (rows: Array<[string, unknown]>) => rows.map(([k]) => k).sort();

test("guildOfKey reads the second segment of a key", () => {
  assert.equal(guildOfKey(`case:${G1}:4`), G1);
  assert.equal(guildOfKey(`cfg:${G1}`), G1);
  assert.equal(guildOfKey(`warn:${G1}:${U1}:w1`), G1);
  assert.equal(guildOfKey("plain"), null);
  assert.equal(guildOfKey("case::4"), null);
});

test("a guild-scoped prefixScan matches a full scan, and follows puts and deletes", () => {
  const e = new AegisDbEngine(tmpDir("index"));
  for (let i = 1; i <= 5; i++) e.put("cases", `case:${G1}:${i}`, { case_id: i });
  e.put("cases", `case:${G2}:1`, { case_id: 1 });
  e.put("cases", `case:${G1}0:1`, { case_id: 1 }); // a longer id sharing the prefix digits
  e.put("counters", `case:${G1}`, 5);
  const full = (prefix: string) =>
    keys(e.prefixScan("cases", "").filter(([k]) => k.startsWith(prefix)));
  assert.deepEqual(keys(e.prefixScan("cases", `case:${G1}:`)), full(`case:${G1}:`));
  assert.equal(e.prefixScan("cases", `case:${G1}:`).length, 5);
  assert.deepEqual(keys(e.prefixScan("cases", `case:${G1}:1`)), [`case:${G1}:1`]);
  e.delete("cases", `case:${G1}:3`);
  e.put("cases", `case:${G1}:6`, { case_id: 6 });
  assert.deepEqual(keys(e.prefixScan("cases", `case:${G1}:`)), full(`case:${G1}:`));
  assert.ok(!keys(e.prefixScan("cases", `case:${G1}:`)).includes(`case:${G1}:3`));
  // Values come back too, and an updated value is the new one.
  e.put("cases", `case:${G1}:1`, { case_id: 1, reason: "edited" });
  const one = e.prefixScan("cases", `case:${G1}:1`)[0][1] as { reason?: string };
  assert.equal(one.reason, "edited");
  e.close();
});

test("the index is rebuilt from the snapshot and the WAL after a restart", () => {
  const dir = tmpDir("restart");
  const a = new AegisDbEngine(dir);
  a.put("economy", `eco:${G1}:${U1}`, { guild_id: G1, user_id: U1, wallet: 10, bank: 0 });
  a.compact();
  a.put("economy", `eco:${G1}:${U2}`, { guild_id: G1, user_id: U2, wallet: 50, bank: 5 });
  a.put("economy", `eco:${G2}:${U1}`, { guild_id: G2, user_id: U1, wallet: 1, bank: 0 });
  a.delete("economy", `eco:${G1}:${U1}`);
  a.close();
  const b = new AegisDbEngine(dir);
  assert.deepEqual(keys(b.prefixScan("economy", `eco:${G1}:`)), [`eco:${G1}:${U2}`]);
  const lb = leaderboard(b, G1).body as { leaderboard: Array<{ user_id: string }> };
  assert.deepEqual(
    lb.leaderboard.map((r) => r.user_id),
    [U2],
  );
  b.close();
});

test("listCases, purge and guild IDs use the index and give the same answers", () => {
  const e = new AegisDbEngine(tmpDir("ops"));
  for (let i = 1; i <= 3; i++)
    e.put("cases", `case:${G1}:${i}`, { case_id: i, action: "warn", target_id: U1 });
  e.put("cases", `case:${G2}:1`, { case_id: 1, action: "ban", target_id: U2 });
  e.put("guild_configs", `cfg:${G1}`, { a: 1 });
  e.put("counters", `case:${G1}`, 3);
  const listed = listCases(e, G1).body as { total: number; cases: Array<{ case_id: number }> };
  assert.equal(listed.total, 3);
  assert.deepEqual(
    listed.cases.map((c) => c.case_id),
    [3, 2, 1],
  );
  assert.deepEqual(aegisGuildIds(e).sort(), [G1, G2]);
  assert.equal(purgeAegisGuild(e, G1), 5);
  assert.equal(e.prefixScan("cases", `case:${G1}:`).length, 0);
  assert.equal(e.get("guild_configs", `cfg:${G1}`), null);
  assert.deepEqual(aegisGuildIds(e), [G2]);
  assert.equal(e.prefixScan("cases", `case:${G2}:`).length, 1);
  e.close();
});

test("purge still works on an engine without the index (the HTTP fake)", () => {
  const store = new Map<string, string>([
    [`case:${G1}:1`, "a"],
    [`case:${G2}:1`, "b"],
  ]);
  const fake = {
    prefixScan: (_c: string, p: string) =>
      [...store].filter(([k]) => k.startsWith(p)) as Array<[string, unknown]>,
    delete: (_c: string, k: string) => store.delete(k),
  };
  assert.equal(purgeAegisGuild(fake as never, G1), 1);
  assert.deepEqual([...store.keys()], [`case:${G2}:1`]);
  assert.deepEqual(aegisGuildIds(fake as never), [G2]);
});

test("streamed snapshot JSON equals JSON.stringify of the same data", () => {
  const data = {
    cases: {
      [`case:${G1}:1`]: { case_id: 1, reason: 'quote " and \\ and \u2028 and emoji 🛡️' },
      k2: [1, null, { a: true }],
    },
    warnings: {},
    economy: { [`eco:${G1}:${U1}`]: { wallet: 0.5, bank: -1 } },
  };
  assert.equal([...snapshotJsonChunks(data as never)].join(""), JSON.stringify(data));
  const asMaps = new Map(
    Object.entries(data).map(([c, recs]) => [c, new Map(Object.entries(recs))]),
  );
  assert.equal([...snapshotJsonChunks(asMaps)].join(""), JSON.stringify(data));
  // A record whose value is undefined is left out, as JSON.stringify does.
  const withUndef = new Map([
    [
      "cases",
      new Map<string, unknown>([
        ["a", 1],
        ["b", undefined],
        ["c", 2],
      ]),
    ],
  ]);
  assert.equal(
    [...snapshotJsonChunks(withUndef)].join(""),
    JSON.stringify({ cases: { a: 1, b: undefined, c: 2 } }),
  );
});

test("compaction streams the live collections and the snapshot reads back", () => {
  const dir = tmpDir("stream");
  const a = new AegisDbEngine(dir);
  const big = "x".repeat(2_000);
  for (let i = 0; i < 500; i++) a.put("cases", `case:${G1}:${i}`, { case_id: i, reason: big });
  a.compact();
  const [newest] = listSnapshots(dir);
  const parsed = JSON.parse(fs.readFileSync(path.join(dir, newest.file), "utf8"));
  assert.equal(Object.keys(parsed.cases).length, 500);
  assert.ok(fs.readdirSync(dir).every((f) => !f.endsWith(".tmp")));
  a.close();
  const b = new AegisDbEngine(dir);
  assert.equal(b.prefixScan("cases", `case:${G1}:`).length, 500);
  b.close();
});

test("a failed streamed write leaves the old file and no temp file behind", () => {
  const dir = tmpDir("atomic");
  const file = path.join(dir, "out.json");
  fs.writeFileSync(file, "old");
  function* broken(): Generator<string> {
    yield "{";
    throw new Error("boom");
  }
  assert.throws(() => writeChunksAtomic(file, broken()), /boom/);
  assert.equal(fs.readFileSync(file, "utf8"), "old");
  assert.ok(!fs.existsSync(`${file}.tmp`));
  writeChunksAtomic(file, ["a".repeat(300_000), "b", "c".repeat(300_000)]);
  assert.equal(fs.readFileSync(file, "utf8").length, 600_001);
});
