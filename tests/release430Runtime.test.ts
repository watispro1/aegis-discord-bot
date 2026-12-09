/** 4.3.0: memory guard, ModMail lookup budget, TtlCache leak, Stripe event ordering, CI checks. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import {
  createMemoryGuard,
  heapLimitWarning,
  memoryLimitBytes,
  MEMORY_SOFT_RATIO,
} from "../src/utils/memoryGuard";
import {
  ModmailEligibility,
  MODMAIL_FETCHES_PER_LOOKUP,
  ELIGIBILITY_TTL_MS,
  type EligibilityGuild,
} from "../src/services/modmailEligibility";
import { TtlCache } from "../src/utils/ttlCache";
import { applyStripeEvent, type Entitlement, type StripeEvent } from "../src/services/premiumState";
import { memoryPremiumStore, type PremiumStore } from "../src/services/premiumStore";
import { handleStripeEvent } from "../src/services/premium";

const MB = 1_048_576;

// ── Memory guard ────────────────────────────────────────────────────────────

test("memoryLimitBytes reads cgroup v2, then v1, and ignores 'max' and huge values", () => {
  const files = (m: Record<string, string>) => (f: string) => {
    if (f in m) return m[f];
    throw new Error("ENOENT");
  };
  const total = 8 * 1024 * MB;
  assert.equal(
    memoryLimitBytes(files({ "/sys/fs/cgroup/memory.max": "268435456\n" }), total),
    256 * MB,
  );
  assert.equal(memoryLimitBytes(files({ "/sys/fs/cgroup/memory.max": "max\n" }), total), total);
  assert.equal(
    memoryLimitBytes(files({ "/sys/fs/cgroup/memory/memory.limit_in_bytes": "268435456" }), total),
    256 * MB,
  );
  assert.equal(
    memoryLimitBytes(
      files({ "/sys/fs/cgroup/memory/memory.limit_in_bytes": "9223372036854771712" }),
      total,
    ),
    total,
  );
  assert.equal(memoryLimitBytes(files({}), total), total);
});

test("heapLimitWarning only fires when the heap may outgrow 75% of the limit", () => {
  assert.equal(heapLimitWarning(256 * MB, 150 * MB), null);
  const w = heapLimitWarning(256 * MB, 2_048 * MB);
  assert.match(w ?? "", /--max-old-space-size=192/);
  assert.match(w ?? "", /NODE_OPTIONS/);
});

test("the memory guard trims caches past the soft limit and warns at most every 10 minutes", () => {
  let rss = 100 * MB;
  let t = 0;
  const trimmed: string[] = [];
  const warnings: string[] = [];
  const guard = createMemoryGuard({
    limitBytes: 256 * MB,
    rss: () => rss,
    now: () => t,
    log: { warn: (m) => warnings.push(m) },
    trims: [
      { name: "a", run: () => trimmed.push("a") },
      {
        name: "b",
        run: () => {
          throw new Error("x");
        },
      },
      { name: "c", run: () => trimmed.push("c") },
    ],
  });
  assert.equal(guard.check().trimmed, false);
  rss = Math.ceil(256 * MB * MEMORY_SOFT_RATIO);
  assert.equal(guard.check().trimmed, true);
  assert.deepEqual(trimmed, ["a", "c"], "a failing trim does not stop the others");
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /205 MB of 256 MB.*failed: b/);
  t += 60_000;
  guard.check();
  assert.equal(warnings.length, 1, "no repeat warning within 10 minutes");
  t += 10 * 60_000;
  guard.check();
  assert.equal(warnings.length, 2);
  guard.start(1_000);
  guard.start(1_000);
  guard.stop();
});

test("main starts the memory guard and stops it on shutdown", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  assert.match(main, /createMemoryGuard\(/);
  assert.match(main, /memoryGuard\.start\(\)/);
  assert.match(main, /name: "memory guard", run: \(\) => memoryGuard\.stop\(\)/);
});

// ── ModMail eligibility budget ──────────────────────────────────────────────

const USER = "300000000000000001";

function guilds(
  n: number,
  opts: { cachedIn?: number[]; memberOf?: number[]; errorIn?: number[] } = {},
) {
  const calls: string[] = [];
  const list: EligibilityGuild[] = Array.from({ length: n }, (_, i) => ({
    id: `40000000000000${String(i).padStart(4, "0")}`,
    cached: () => (opts.cachedIn ?? []).includes(i),
    fetch: async () => {
      calls.push(String(i));
      if ((opts.errorIn ?? []).includes(i)) return null;
      return (opts.memberOf ?? []).includes(i);
    },
  }));
  return { list, calls };
}

test("ModMail: cached servers cost nothing and one DM makes at most 10 member fetches", async () => {
  const { list, calls } = guilds(40, { cachedIn: [39], memberOf: [2, 30] });
  const e = new ModmailEligibility({ guilds: () => list, accepts: async () => true });
  const r = await e.find(USER);
  assert.equal(calls.length, MODMAIL_FETCHES_PER_LOOKUP);
  assert.equal(r.complete, false);
  assert.deepEqual(r.guildIds, [list[39].id, list[2].id], "cached server first, then fetched ones");
});

test("ModMail: a complete answer is remembered; not-a-member answers skip later fetches", async () => {
  let t = 0;
  const { list, calls } = guilds(5, { memberOf: [1] });
  const e = new ModmailEligibility({ guilds: () => list, accepts: async () => true, now: () => t });
  const first = await e.find(USER);
  assert.equal(first.complete, true);
  assert.deepEqual(first.guildIds, [list[1].id]);
  assert.equal(calls.length, 5);
  await e.find(USER);
  assert.equal(calls.length, 5, "second DM within the TTL makes no fetches");
  t += ELIGIBILITY_TTL_MS + 1;
  await e.find(USER);
  assert.equal(calls.length, 6, "after the answer expires only the member server is fetched again");
});

test("ModMail: servers that don't accept ModMail are never fetched; errors are not remembered", async () => {
  const { list, calls } = guilds(4, { memberOf: [0], errorIn: [3] });
  const e = new ModmailEligibility({
    guilds: () => list,
    accepts: async (id) => id !== list[1].id,
  });
  const r = await e.find(USER);
  assert.ok(!calls.includes("1"));
  assert.equal(r.complete, false, "a lookup Discord could not answer makes the result incomplete");
  await e.find(USER);
  assert.ok(calls.filter((c) => c === "3").length === 2, "the failed server is asked again");
  assert.ok(calls.filter((c) => c === "2").length === 1, "the not-a-member server is not");
});

test("ModMail: all DMs share a per-minute fetch budget", async () => {
  const { list, calls } = guilds(10);
  const e = new ModmailEligibility(
    { guilds: () => list, accepts: async () => true },
    { perMinute: 15 },
  );
  await e.find("300000000000000002");
  const second = await e.find("300000000000000003");
  assert.equal(calls.length, 15);
  assert.equal(second.complete, false);
});

test("ModMail DMs go through the budgeted lookup", () => {
  const src = fs.readFileSync("src/services/modmailService.ts", "utf8");
  assert.match(src, /new ModmailEligibility\(/);
  assert.doesNotMatch(
    src,
    /guild\.members\.cache\.get\(user\.id\) \?\? await guild\.members\.fetch\(user\.id\)/,
  );
});

// ── TtlCache ────────────────────────────────────────────────────────────────

test("TtlCache: deleting keys leaves no per-key bookkeeping behind", () => {
  const c = new TtlCache<number>(60_000, 100);
  for (let i = 0; i < 1_000; i++) c.delete(`k${i}`);
  const internals = c as unknown as Record<string, unknown>;
  for (const v of Object.values(internals)) {
    if (v instanceof Map) assert.equal(v.size, 0);
  }
});

test("TtlCache: a load that started before a delete does not store its value", async () => {
  const c = new TtlCache<string>(60_000);
  let release!: (v: string) => void;
  const slow = c.getOrLoad(
    "k",
    () =>
      new Promise<string>((r) => {
        release = r;
      }),
  );
  c.delete("k");
  const fresh = c.getOrLoad("k", async () => "new");
  release("old");
  assert.equal(await slow, "old");
  assert.equal(await fresh, "new");
  assert.equal(c.get("k"), "new");
  // Concurrent misses still share one load.
  let loads = 0;
  const [a, b] = await Promise.all([
    c.getOrLoad("x", async () => {
      loads++;
      return "v";
    }),
    c.getOrLoad("x", async () => {
      loads++;
      return "v";
    }),
  ]);
  assert.equal(a + b, "vv");
  assert.equal(loads, 1);
});

// ── Stripe ordering ─────────────────────────────────────────────────────────

const GUILD = "123456789012345678";
const BUYER = "223456789012345678";
const SUB = "sub_1ORDERING01234567890abcd";
const T0 = 1_765_756_800;
let seq = 0;
const evtId = () => `evt_1ORDERING0123456789${String(++seq).padStart(5, "0")}`;

function subEvent(type: string, status: string, atSec: number): StripeEvent {
  return {
    eventId: evtId(),
    eventType: type,
    occurredAt: new Date(atSec * 1000),
    data: {
      id: SUB,
      customer: "cus_1ORDER",
      status,
      current_period_end: atSec + 30 * 86400,
      metadata: { guildId: GUILD, userId: BUYER },
    },
  };
}

function ent(status: Entitlement["status"]): Entitlement {
  const at = new Date(T0 * 1000);
  return {
    guildId: GUILD,
    userId: BUYER,
    subscriptionId: SUB,
    customerId: null,
    status,
    currentPeriodEnd: null,
    pastDueSince: null,
    cancelAt: null,
    lastEventAt: at,
    createdAt: at,
    updatedAt: at,
  };
}

test("Stripe: a late 'incomplete' subscription event never switches paid Premium off", () => {
  const now = new Date(T0 * 1000);
  for (const status of ["active", "trialing", "past_due", "canceled"] as const) {
    const t = applyStripeEvent(
      ent(status),
      subEvent("customer.subscription.created", "incomplete", T0),
      now,
    );
    assert.deepEqual(t, { kind: "ignore", reason: "stale" }, status);
  }
  const fromIncomplete = applyStripeEvent(
    ent("incomplete"),
    subEvent("customer.subscription.updated", "incomplete", T0),
    now,
  );
  assert.equal(fromIncomplete.kind, "apply");
  const active = applyStripeEvent(
    ent("incomplete"),
    subEvent("customer.subscription.updated", "active", T0),
    now,
  );
  assert.equal(active.kind === "apply" && active.entitlement.status, "active");
});

test("Stripe: events for one subscription are applied one at a time", async () => {
  const base = memoryPremiumStore();
  let inside = 0;
  let maxInside = 0;
  const slow: PremiumStore = {
    ...base,
    bySubscription: async (id: string) => {
      inside++;
      maxInside = Math.max(maxInside, inside);
      await new Promise((r) => setTimeout(r, 5));
      return base.bySubscription(id);
    },
    save: async (e: Entitlement) => {
      await base.save(e);
      inside--;
    },
  };
  const now = T0 * 1000;
  const results = await Promise.all([
    handleStripeEvent(subEvent("customer.subscription.created", "active", T0), slow, now),
    handleStripeEvent(subEvent("customer.subscription.updated", "active", T0 + 1), slow, now),
    handleStripeEvent(subEvent("customer.subscription.updated", "past_due", T0 + 2), slow, now),
  ]);
  assert.deepEqual(
    results.map((r) => r.outcome),
    ["applied", "applied", "applied"],
  );
  assert.equal(maxInside, 1);
  assert.equal((await base.bySubscription(SUB))?.status, "past_due");
});

// ── CI ──────────────────────────────────────────────────────────────────────

test("CI runs the format ratchet and builds the Docker image", () => {
  const ci = fs.readFileSync(".github/workflows/ci.yml", "utf8");
  assert.match(ci, /npm run format:check:changed -- HEAD\^1/);
  assert.match(ci, /fetch-depth: 2/);
  assert.match(ci, /docker build --pull --tag thalor:ci \./);
  const pkg = JSON.parse(fs.readFileSync("package.json", "utf8")) as {
    scripts: Record<string, string>;
  };
  assert.equal(pkg.scripts["format:check:changed"], "bash scripts/format-changed.sh");
  const script = fs.readFileSync("scripts/format-changed.sh", "utf8");
  assert.match(script, /git cat-file -e "\$base:\$file"/);
  assert.match(script, /--check/);
});

test("the Docker entrypoint only chowns what the node user does not already own", () => {
  const sh = fs.readFileSync("docker/entrypoint.sh", "utf8");
  assert.doesNotMatch(sh, /chown -R/);
  assert.match(sh, /find \/data ! -user node -exec chown node:node \{\} \+/);
  assert.match(sh, /exec su-exec node "\$@"/);
});
