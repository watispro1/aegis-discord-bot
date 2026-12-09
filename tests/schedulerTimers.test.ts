/**
 * The task scheduler end to end on a fake clock and an in-memory task store:
 * tasks survive a restart, delays past Node's ~24.8-day timer limit are
 * chunked, one failing task neither blocks nor takes down the others and is
 * retried then dropped (or skipped, when recurring), and two runners never
 * deliver the same task twice.
 */
import { test, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { ChannelType } from "discord.js";
import { installMemoryTaskModel, type MemoryTasks } from "./support/memoryTaskModel";
import { MAX_TIMEOUT_MS } from "../src/services/timedActions";
import { createTask } from "../src/services/scheduler";
import * as runner from "../src/services/schedulerRunner";

const G = "800000000000000001";
const OK = "700000000000000001";
const BROKEN = "700000000000000002";
const H = 3_600_000, D = 24 * H;
const T0 = Date.parse("2026-11-28T12:00:00Z");

let tasks: MemoryTasks;
let sent: Array<{ channel: string; text: string }>;

function fakeClient() {
  const channel = (id: string) => ({
    id, type: ChannelType.GuildText, flags: 0, guild: { id: G },
    send: async (msg: { embeds?: Array<{ data: { description?: string } }> }) => {
      if (id === BROKEN) throw new Error("Missing Access");
      sent.push({ channel: id, text: msg.embeds?.[0]?.data.description ?? "" });
    },
  });
  return {
    channels: { fetch: async (id: string) => channel(id), cache: new Map() },
    users: { cache: new Map(), fetch: async () => null },
  } as never;
}

/** Let pending promise chains (DB calls, sends) run; setImmediate is not faked. */
async function settle(): Promise<void> {
  for (let i = 0; i < 30; i++) await new Promise(r => setImmediate(r));
}

async function advance(ms: number): Promise<void> {
  // Tick in steps no larger than Node's timer limit so chunked timers re-arm in between.
  while (ms > 0) {
    const step = Math.min(ms, MAX_TIMEOUT_MS);
    mock.timers.tick(step);
    ms -= step;
    await settle();
  }
}

const post = (text: string, executeAt: number, channel = OK, intervalMs: number | null = null, type: "scheduled" | "reminder" = "scheduled") =>
  createTask(G, channel, "900000000000000001", type, text, new Date(executeAt), intervalMs);

beforeEach(() => {
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: T0 });
  tasks = installMemoryTaskModel();
  sent = [];
});
afterEach(() => {
  runner.shutdownScheduler();
  tasks.restore();
  mock.timers.reset();
});

test("restart: future tasks are re-armed, recent overdue ones fire once, stale one-offs are dropped, missed recurring runs resume", async () => {
  await post("in two hours", T0 + 2 * H);
  await post("missed by 30 minutes", T0 - 30 * 60_000);
  await post("daily, missed for 3 days", T0 - 3 * D - H, OK, D);
  await post("one-off, two days stale", T0 - 2 * D);
  await runner.initScheduler(fakeClient());
  await settle();
  assert.deepEqual(sent.map(s => s.text), ["missed by 30 minutes"]);
  assert.equal(tasks.all().length, 2, "the delivered and the stale one-off are gone");
  const daily = tasks.all().find(d => d.payload === "daily, missed for 3 days")!;
  assert.equal(new Date(daily.executeAt as Date).getTime(), T0 + D - H, "resumes at its next daily slot");

  // The process dies an hour later, before anything else is due, and comes back.
  await advance(H);
  runner.shutdownScheduler();
  assert.deepEqual(runner.getActiveTaskIds(), []);
  await advance(30 * 60_000);
  await runner.initScheduler(fakeClient());
  await settle();
  assert.equal(sent.length, 1, "nothing re-delivered on boot");
  assert.equal(runner.getActiveTaskIds().length, 2, "both remaining tasks are armed again");
  await advance(30 * 60_000);
  assert.deepEqual(sent.map(s => s.text), ["missed by 30 minutes", "in two hours"]);
  await advance(D);
  assert.deepEqual(sent.map(s => s.text).slice(2), ["daily, missed for 3 days"]);
  assert.equal(tasks.all().length, 1, "the recurring task stays, rescheduled");
});

test("Node fires a timer over 2^31-1 ms almost at once, which is why the scheduler chunks", async () => {
  mock.timers.reset();
  const warn = mock.method(process, "emitWarning", () => undefined);
  try {
    const started = Date.now();
    // Not unref'd: the pending timer must keep the event loop alive until it fires.
    const fired = await new Promise<number>(r => { setTimeout(() => r(Date.now()), MAX_TIMEOUT_MS + 1); });
    assert.ok(fired - started < 1000, "an overflowing delay runs after ~1 ms");
  } finally {
    warn.mock.restore();
    mock.timers.enable({ apis: ["setTimeout", "Date"], now: T0 });
  }
});

test("a 40-day task waits through chunked timers and fires once at its time, not early", async () => {
  const due = T0 + 40 * D;
  const task = await post("forty days", due);
  runner.scheduleTask(fakeClient(), task);
  await advance(MAX_TIMEOUT_MS);
  assert.equal(sent.length, 0, "first chunk (~24.8 days) re-arms instead of firing");
  assert.deepEqual(runner.getActiveTaskIds(), [task.id]);
  await advance(due - Date.now() - 1000);
  assert.equal(sent.length, 0, "still a second early");
  await advance(1000);
  assert.deepEqual(sent.map(s => s.text), ["forty days"]);
  assert.equal(tasks.all().length, 0);
  assert.deepEqual(runner.getActiveTaskIds(), []);
});

test("a failing task doesn't block others; it retries every minute and is dropped after 3 attempts", async () => {
  const bad = await post("to a channel Thalor lost access to", T0 + 1000, BROKEN);
  const good = await post("fine", T0 + 1000);
  const later = await post("also fine", T0 + 90_000);
  for (const t of [bad, good, later]) runner.scheduleTask(fakeClient(), t);
  await advance(1000);
  assert.deepEqual(sent.map(s => s.text), ["fine"], "the healthy task at the same time was delivered");
  assert.ok(tasks.docs.has(bad.id!), "the failed task is kept for a retry");
  await advance(60_000);
  assert.ok(tasks.docs.has(bad.id!), "attempt 2 failed, still kept");
  await advance(30_000);
  assert.deepEqual(sent.map(s => s.text), ["fine", "also fine"], "a later task still runs while the retry is pending");
  await advance(30_000);
  assert.equal(tasks.docs.has(bad.id!), false, "dropped after the third failed attempt");
  assert.deepEqual(runner.getActiveTaskIds(), []);
});

test("a failing recurring task skips this run and keeps its schedule instead of being deleted", async () => {
  const daily = await post("daily to a broken channel", T0 + 1000, BROKEN, D);
  runner.scheduleTask(fakeClient(), daily);
  await advance(1000);
  await advance(60_000);
  await advance(60_000);
  const doc = tasks.docs.get(daily.id!);
  assert.ok(doc, "kept");
  assert.equal(new Date(doc.executeAt as Date).getTime(), Date.now() + D, "next run one interval after the last failure");
  assert.deepEqual(runner.getActiveTaskIds(), [daily.id], "and re-armed");
});

test("scheduling the same task twice in one process arms one timer and delivers once", async () => {
  const task = await post("once", T0 + 5000);
  runner.scheduleTask(fakeClient(), task);
  runner.scheduleTask(fakeClient(), task);
  await advance(5000);
  assert.equal(sent.length, 1);
});

/** A second scheduler process sharing the same database: a fresh copy of the runner module. */
function secondRunner(): typeof runner {
  const path = require.resolve("../src/services/schedulerRunner");
  const saved = require.cache[path];
  delete require.cache[path];
  try {
    return require(path) as typeof runner;
  } finally {
    require.cache[path] = saved;
  }
}

test("two runners booting together deliver an overdue task once", async () => {
  await post("overdue", T0 - 60_000);
  const other = secondRunner();
  try {
    await Promise.all([runner.initScheduler(fakeClient()), other.initScheduler(fakeClient())]);
    await settle();
    assert.equal(sent.length, 1, "claimed by one runner only");
    assert.equal(tasks.all().length, 0);
  } finally {
    other.shutdownScheduler();
  }
});

test("two runners holding the same due task deliver it once, and a recurring task advances once per run", async () => {
  const oneOff = await post("one-off", T0 + 1000);
  const daily = await post("daily", T0 + 2000, OK, D);
  const other = secondRunner();
  try {
    for (const r of [runner, other]) { r.scheduleTask(fakeClient(), oneOff); r.scheduleTask(fakeClient(), daily); }
    await advance(2000);
    assert.deepEqual(sent.map(s => s.text).sort(), ["daily", "one-off"]);
    const doc = tasks.docs.get(daily.id!)!;
    assert.equal(new Date(doc.executeAt as Date).getTime(), T0 + 2000 + D, "next run moved forward exactly one interval");
    await advance(D);
    assert.deepEqual(sent.map(s => s.text).filter(t => t === "daily").length, 2, "next day: delivered once more, not twice");
  } finally {
    other.shutdownScheduler();
  }
});

test("a run claimed by a runner that then died is delivered once its claim lapses", async () => {
  const task = await post("claimed then crashed", T0 - 60_000);
  Object.assign(tasks.docs.get(task.id!)!, { claimedBy: "dead-runner", claimedUntil: new Date(T0 + 5 * 60_000) });
  await runner.initScheduler(fakeClient());
  await settle();
  assert.equal(sent.length, 0, "the other runner's claim is respected while it holds");
  assert.deepEqual(runner.getActiveTaskIds(), [task.id], "but a re-check is armed");
  await advance(5 * 60_000);
  assert.deepEqual(sent.map(s => s.text), ["claimed then crashed"]);
  assert.equal(tasks.all().length, 0);
});

test("a database error while claiming retries the run instead of losing it", async () => {
  const task = await post("claim fails once", T0 + 1000);
  const model = (await import("../src/database/mongo")).TaskModel as unknown as Record<string, (...a: unknown[]) => unknown>;
  const real = model.findOneAndUpdate;
  let failures = 1;
  model.findOneAndUpdate = (...a: unknown[]) => (failures-- > 0 ? { lean: async () => { throw new Error("MongoNetworkError"); } } : real(...a));
  try {
    runner.scheduleTask(fakeClient(), task);
    await advance(1000);
    assert.equal(sent.length, 0);
    await advance(60_000);
    assert.deepEqual(sent.map(s => s.text), ["claim fails once"]);
  } finally {
    model.findOneAndUpdate = real;
  }
});
