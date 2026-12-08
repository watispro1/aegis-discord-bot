import { after, mock, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { AegisDbEngine } from "../src/database/aegisDb/engine";
import { parseWal, TS_WAL_FILE } from "../src/database/aegisDb/wal";
import { logger } from "../src/utils/logger";

const dirs: string[] = [];
function tmpDir(name: string): string {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), `aegis-wal-${name}-`));
  dirs.push(d);
  return d;
}
after(() => {
  for (const d of dirs) fs.rmSync(d, { recursive: true, force: true });
});

const line = (key: string, n: number) => JSON.stringify({ ts: n, op: "put", col: "cases", key, val: { n } }) + "\n";

test("parseWal: only a torn final line ends the parse; bad complete lines are skipped", () => {
  const buf = Buffer.from(line("a", 1) + "{not json\n" + line("b", 2) + '{"ts":3,"op":"put"');
  const r = parseWal(buf);
  assert.deepEqual(r.entries.map((e) => e.key), ["a", "b"]);
  assert.deepEqual(r.badLines, [2]);
  assert.equal(r.validBytes, Buffer.byteLength(line("a", 1) + "{not json\n" + line("b", 2)));
  assert.ok(r.validBytes < r.fileBytes);
});

test("WAL: a torn final line is truncated, with no corrupt backup", () => {
  const dir = tmpDir("torn");
  const walPath = path.join(dir, TS_WAL_FILE);
  const good = line("a", 1) + line("b", 2);
  fs.writeFileSync(walPath, good + '{"ts":3,"op":"put","col":"cases","key":"c","val":{"n');
  const e = new AegisDbEngine(dir);
  assert.deepEqual(e.get("cases", "b"), { n: 2 });
  assert.equal(e.get("cases", "c"), null);
  assert.equal(fs.readFileSync(walPath, "utf8"), good, "cut back to the last complete line");
  assert.deepEqual(fs.readdirSync(dir).filter((f) => f.includes(".corrupt-")), []);
  e.close();
});

test("WAL: mid-file corruption is backed up, logged loudly, skipped, and later writes survive", () => {
  const dir = tmpDir("mid");
  const walPath = path.join(dir, TS_WAL_FILE);
  const original = line("a", 1) + "\u0000\u0000garbage}}\n" + line("b", 2) + JSON.stringify({ op: "nope" }) + "\n" + line("c", 3);
  fs.writeFileSync(walPath, original);
  const errors = mock.method(logger, "error", () => {});
  try {
    const e = new AegisDbEngine(dir);
    for (const [k, n] of [["a", 1], ["b", 2], ["c", 3]] as const) assert.deepEqual(e.get("cases", k), { n });
    const backups = fs.readdirSync(dir).filter((f) => /^ts-wal\.jsonl\.corrupt-\d+$/.test(f));
    assert.equal(backups.length, 1, "one backup of the corrupt WAL");
    assert.equal(fs.readFileSync(path.join(dir, backups[0]), "utf8"), original, "backup is the untouched original");
    assert.equal(errors.mock.callCount(), 1);
    assert.match(String(errors.mock.calls[0].arguments[0]), /WAL CORRUPTION: 2 malformed line\(s\) \(line 2, 4\)/);
    // The live WAL no longer holds the bad lines, so the next start is clean.
    assert.deepEqual(parseWal(fs.readFileSync(walPath)).badLines, []);
    e.put("cases", "d", { n: 4 });
    e.close();
  } finally {
    errors.mock.restore();
  }
  const e2 = new AegisDbEngine(dir);
  assert.deepEqual(e2.get("cases", "c"), { n: 3 });
  assert.deepEqual(e2.get("cases", "d"), { n: 4 });
  e2.close();
});
