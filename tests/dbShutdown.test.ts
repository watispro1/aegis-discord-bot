import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createShutdown, runStep, StepTimeoutError } from "../src/utils/shutdown";

function quietLog() {
  const lines: string[] = [];
  const push = (msg: string, err?: unknown) => lines.push(err instanceof Error ? `${msg} ${err.message}` : msg);
  return { lines, info: push, warn: push, error: push };
}

test("SIGTERM shutdown: a 20 s deadline, well before a host's 30 s hard kill (fly.toml removed in 4.5.0)", () => {
  assert.equal(fs.existsSync("fly.toml"), false, "the unused Fly.io config is gone");
  const main = fs.readFileSync("src/main.ts", "utf8");
  assert.match(main, /timeoutMs: 20_000/);
  assert.match(main, /process\.on\("SIGTERM"/);
  // The Docker image forwards SIGTERM to node (su-exec, no shell in between).
  assert.match(fs.readFileSync("Dockerfile", "utf8"), /su-exec/);
});

test("shutdown: a capped step that hangs is abandoned and later steps still run", async () => {
  const log = quietLog();
  const ran: string[] = [];
  const exits: number[] = [];
  const started = Date.now();
  const result = await createShutdown({
    log,
    exit: (c) => exits.push(c),
    timeoutMs: 2_000,
    steps: [
      { name: "aegis-db mirror", run: () => new Promise(() => {}), timeoutMs: 30 },
      { name: "aegis-db", run: () => { ran.push("aegis-db"); } },
    ],
  })("SIGTERM");
  assert.equal(result, "errors");
  assert.deepEqual(ran, ["aegis-db"]);
  assert.deepEqual(exits, [0]);
  assert.ok(Date.now() - started < 1_000, "finished long before the overall deadline");
  assert.ok(log.lines.some((l) => /gave up after 30ms/.test(l)));
});

test("runStep: an uncapped step and a fast capped step resolve normally", async () => {
  let n = 0;
  await runStep({ name: "a", run: () => { n++; } });
  await runStep({ name: "b", run: async () => { n++; }, timeoutMs: 1_000 });
  assert.equal(n, 2);
  await assert.rejects(runStep({ name: "c", run: () => new Promise(() => {}), timeoutMs: 5 }), StepTimeoutError);
});

test("main: AegisDB closes last, after capped database and mirror steps, inside a 20 s deadline", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  assert.match(main, /timeoutMs: 20_000/);
  const mirror = main.indexOf('name: "aegis-db mirror"');
  const engine = main.indexOf('name: "aegis-db",');
  assert.ok(mirror > 0 && engine > mirror);
  assert.match(main.slice(mirror, engine), /timeoutMs: \d/);
  assert.match(main, /name: "database", run: \(\) => closeDatabase\(\), timeoutMs: \d/);
});
