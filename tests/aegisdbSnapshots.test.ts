import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbEngine } from "../src/database/aegisDb/engine";
import { LEGACY_SNAPSHOT_FILE, listSnapshots, SNAPSHOTS_KEPT } from "../src/database/aegisDb/snapshots";
import { logger } from "../src/utils/logger";

const dirs: string[] = [];
function tmpDir(name: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `aegis-snap-${name}-`));
  dirs.push(d);
  return d;
}
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

const names = (dir: string) => listSnapshots(dir).map((c) => c.file);

test("snapshots rotate as ts-snapshot.<ts>.json and only the newest three are kept", () => {
  const dir = tmpDir("rotate");
  const e = new AegisDbEngine(dir);
  for (let i = 1; i <= 5; i++) {
    e.put("cases", "k", { n: i });
    e.compact();
  }
  const files = names(dir);
  assert.equal(files.length, SNAPSHOTS_KEPT);
  for (const f of files) assert.match(f, /^ts-snapshot\.\d+\.json$/);
  const newest = JSON.parse(fs.readFileSync(path.join(dir, files[0]), "utf8"));
  assert.deepEqual(newest.cases.k, { n: 5 });
  e.close();
});

test("load falls back to the newest snapshot that parses, and says so loudly", () => {
  const dir = tmpDir("fallback");
  const e = new AegisDbEngine(dir);
  e.put("cases", "k", { n: 1 });
  e.compact();
  e.put("cases", "k", { n: 2 });
  e.close(); // close compacts: a second, newer snapshot holds n: 2
  const [newest, older] = names(dir);
  assert.ok(newest && older);
  fs.writeFileSync(path.join(dir, newest), '{"cases": {"k": {"n": 2'); // damaged

  const errors = mock.method(logger, "error", () => {});
  try {
    const e2 = new AegisDbEngine(dir);
    assert.deepEqual(e2.get("cases", "k"), { n: 1 }, "older snapshot used");
    assert.equal(errors.mock.callCount(), 1);
    const msg = String(errors.mock.calls[0].arguments[0]);
    assert.match(msg, /SNAPSHOT FALLBACK/);
    assert.ok(msg.includes(newest) && msg.includes(older));
    e2.close();
  } finally {
    errors.mock.restore();
  }
});

test("startup still refuses to run empty when every snapshot is unreadable", () => {
  const dir = tmpDir("allbad");
  fs.writeFileSync(path.join(dir, "ts-snapshot.100.json"), "{");
  fs.writeFileSync(path.join(dir, "ts-snapshot.200.json"), "[]");
  assert.throws(() => new AegisDbEngine(dir), /no snapshot .* could be read/);
});

test("a legacy ts-snapshot.json is still loaded and retired once three rotated snapshots exist", () => {
  const dir = tmpDir("legacy");
  fs.writeFileSync(path.join(dir, LEGACY_SNAPSHOT_FILE), JSON.stringify({ cases: { old: { n: 0 } } }));
  const e = new AegisDbEngine(dir);
  assert.deepEqual(e.get("cases", "old"), { n: 0 });
  e.compact();
  assert.ok(fs.existsSync(path.join(dir, LEGACY_SNAPSHOT_FILE)), "kept as a fallback for now");
  e.compact();
  e.compact();
  assert.ok(!fs.existsSync(path.join(dir, LEGACY_SNAPSHOT_FILE)));
  assert.equal(names(dir).length, SNAPSHOTS_KEPT);
  e.close();
});

test("periodic compaction is skipped while the WAL is empty", () => {
  const dir = tmpDir("idle");
  const e = new AegisDbEngine(dir);
  assert.equal(e.autoCompact(), false, "fresh engine, empty WAL");
  assert.deepEqual(names(dir), []);
  e.put("cases", "k", { n: 1 });
  assert.equal(e.autoCompact(), true, "WAL has a write");
  const after1 = names(dir);
  assert.equal(after1.length, 1);
  assert.equal(e.autoCompact(), false, "WAL was cut by the compaction");
  assert.deepEqual(names(dir), after1, "no new snapshot written");
  e.close();
  assert.equal(e.autoCompact(), false, "closed engine never compacts");
});
