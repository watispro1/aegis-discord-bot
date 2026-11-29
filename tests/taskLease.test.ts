/** Scheduled task run leases: two processes holding the same task fire it once. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { TASK_LEASE_MS, claimFilter, claimTaskRun, type LeaseStore } from "../src/services/taskLease";

interface Row { guildId: string; executeAt: Date; leaseUntil: Date | null; leaseOwner: string | null }

/** One task document with the same match rules as the Mongo filter. */
function memoryStore(row: Row | null, failing = false): LeaseStore & { row: Row | null } {
  const store = {
    row,
    async claim(filter: Record<string, unknown>, until: Date, owner: string) {
      if (failing) throw new Error("database down");
      const r = store.row;
      if (!r || r.guildId !== filter.guildId || r.executeAt.getTime() !== (filter.executeAt as Date).getTime()) return false;
      const or = filter.$or as Array<Record<string, unknown>>;
      const now = ((or[1].leaseUntil as { $lte: Date }).$lte).getTime();
      const free = r.leaseUntil === null || r.leaseUntil.getTime() <= now || r.leaseOwner === owner;
      if (!free) return false;
      r.leaseUntil = until;
      r.leaseOwner = owner;
      return true;
    },
    async current() {
      return store.row ? { executeAt: store.row.executeAt, leaseUntil: store.row.leaseUntil } : null;
    },
  };
  return store;
}

const AT = new Date("2026-12-01T12:00:00Z");
const NOW = AT.getTime() + 5;
const task = { guildId: "800000000000000001", _id: "t1", id: "t1", executeAt: AT };

test("claim filter: same run only, and only when the lease is free, expired or ours", () => {
  const f = claimFilter("g", "t1", AT, "a", NOW);
  assert.equal(f._id, "t1");
  assert.equal((f.executeAt as Date).getTime(), AT.getTime());
  assert.deepEqual(f.$or, [{ leaseUntil: null }, { leaseUntil: { $lte: new Date(NOW) } }, { leaseOwner: "a" }]);
});

test("two processes: the first claims, the second sees it taken until the lease ends", async () => {
  const store = memoryStore({ guildId: task.guildId, executeAt: AT, leaseUntil: null, leaseOwner: null });
  assert.deepEqual(await claimTaskRun(task, store, NOW, "a"), { kind: "claimed" });
  const second = await claimTaskRun(task, store, NOW + 1, "b");
  assert.equal(second.kind, "taken");
  assert.equal(second.kind === "taken" && second.until.getTime(), NOW + TASK_LEASE_MS);
  assert.deepEqual(await claimTaskRun(task, store, NOW + 2, "a"), { kind: "claimed" }, "a retry by the holder re-claims");
  assert.deepEqual(await claimTaskRun(task, store, NOW + 2 + TASK_LEASE_MS, "b"), { kind: "claimed" }, "an expired lease (crashed holder) is taken over");
});

test("a run that moved on (rescheduled or deleted) is dropped, not fired again", async () => {
  const store = memoryStore({ guildId: task.guildId, executeAt: new Date(AT.getTime() + 86_400_000), leaseUntil: null, leaseOwner: null });
  assert.deepEqual(await claimTaskRun(task, store, NOW, "b"), { kind: "gone" });
  assert.deepEqual(await claimTaskRun(task, memoryStore(null), NOW, "b"), { kind: "gone" });
});

test("a database error does not stop a single process from running its task", async () => {
  assert.deepEqual(await claimTaskRun(task, memoryStore(null, true), NOW, "a"), { kind: "claimed" });
});
