/** Scheduled task run claims: two processes holding the same task fire it once. */
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import { installMemoryTaskModel, type MemoryTasks } from "./support/memoryTaskModel";
import { TASK_CLAIM_MS, claimTask, createTask, getTaskClaim, updateTaskNextRun } from "../src/services/scheduler";
import { TaskModel } from "../src/database/mongo";

const G = "800000000000000001";
const AT = new Date("2026-12-01T12:00:00Z");
const NOW = AT.getTime() + 5;

let tasks: MemoryTasks;
beforeEach(() => { tasks = installMemoryTaskModel(); });
afterEach(() => { tasks.restore(); });

const post = () => createTask(G, "700000000000000001", "900000000000000001", "reminder", "hi", AT, null);

test("two processes: the first claims, the second sees it taken until the claim ends", async () => {
  const t = await post();
  assert.equal(await claimTask(G, t.id!, AT, "a", NOW), true);
  assert.equal(await claimTask(G, t.id!, AT, "b", NOW + 1), false);
  const held = await getTaskClaim(G, t.id!);
  assert.equal(held?.claimedUntil?.getTime(), NOW + TASK_CLAIM_MS);
  assert.equal(await claimTask(G, t.id!, AT, "a", NOW + 2), true, "a retry by the holder re-claims");
  assert.equal(await claimTask(G, t.id!, AT, "b", NOW + 2 + TASK_CLAIM_MS), true, "an expired claim (crashed holder) is taken over");
});

test("a run that moved on (rescheduled or deleted) is not claimed again", async () => {
  const t = await post();
  assert.equal(await claimTask(G, t.id!, AT, "a", NOW), true);
  const next = new Date(AT.getTime() + 86_400_000);
  await updateTaskNextRun(G, t.id!, next);
  assert.equal(await claimTask(G, t.id!, AT, "b", NOW + 1), false, "the old run is gone");
  assert.equal((await getTaskClaim(G, t.id!))?.claimedUntil, null, "a new time clears the claim");
  assert.equal(await claimTask(G, t.id!, next, "b", next.getTime()), true, "the next run is free");
  tasks.docs.clear();
  assert.equal(await claimTask(G, t.id!, next, "a", next.getTime()), false);
  assert.equal(await getTaskClaim(G, t.id!), null);
});

test("a database error surfaces to the caller, which retries instead of losing the run", async () => {
  const model = TaskModel as unknown as Record<string, unknown>;
  const real = model.findOneAndUpdate;
  model.findOneAndUpdate = () => ({ lean: async () => { throw new Error("database down"); } });
  try {
    await assert.rejects(claimTask(G, "t1", AT, "a", NOW), /database down/);
  } finally {
    model.findOneAndUpdate = real;
  }
});
