/**
 * Where dashboard rate-limit counters live. The default is the in-memory
 * RateLimiter: one process, no database round trip on every dashboard
 * request. Set RATE_LIMIT_STORE=mongo when running several instances so they
 * share one count (DashboardRateLimitModel, with an in-memory fallback).
 *
 * Windows are fixed and aligned to the clock (floor(now / window)), so two
 * processes agree on which window a request belongs to without talking to
 * each other.
 */
import { createHash } from "node:crypto";
import { DashboardRateLimitModel } from "../../database/mongo";
import { logger } from "../../utils/logger";
import { RateLimiter } from "./security";

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  /** Count one request for `key` in `bucket`; `limit` requests per `windowMs` are allowed. */
  hit(bucket: string, key: string, limit: number, windowMs: number, nowMs: number): Promise<RateLimitResult>;
}

/** Pure decision from a window's count, shared by the stores and unit-tested. */
export function decide(count: number, limit: number, windowStart: number, windowMs: number, nowMs: number): RateLimitResult {
  if (count <= limit) return { allowed: true, retryAfterSeconds: 0 };
  return { allowed: false, retryAfterSeconds: Math.max(1, Math.ceil((windowStart + windowMs - nowMs) / 1000)) };
}

export function windowStartFor(nowMs: number, windowMs: number): number {
  return Math.floor(nowMs / windowMs) * windowMs;
}

/** Client addresses are hashed before they reach the database. */
export function hashClientKey(key: string): string {
  return createHash("sha256").update(`aegis-dashboard-rl\n${key}`).digest("hex").slice(0, 32);
}

export function memoryRateLimitStore(): RateLimitStore {
  const limiters = new Map<string, RateLimiter>();
  return {
    async hit(bucket, key, limit, windowMs, nowMs) {
      const id = `${bucket}:${limit}:${windowMs}`;
      let limiter = limiters.get(id);
      if (!limiter) {
        limiter = new RateLimiter(limit, windowMs);
        limiters.set(id, limiter);
      }
      return limiter.hit(key, nowMs);
    },
  };
}

/** Adds `by` to one window's shared counter and returns the new total. */
export type CounterIncrement = (id: string, by: number, expiresAt: Date) => Promise<number>;

/** The Mongo increment: one upsert, retried once when two first requests race on the insert. */
export const mongoCounterIncrement: CounterIncrement = async (_id, by, expiresAt) => {
  const bump = () => DashboardRateLimitModel.findOneAndUpdate(
    { _id },
    { $inc: { count: by }, $setOnInsert: { expiresAt } },
    { upsert: true, returnDocument: "after", lean: true },
  );
  let doc;
  try {
    doc = await bump();
  } catch (err) {
    if ((err as { code?: number })?.code !== 11000) throw err;
    doc = await bump();
  }
  return Number(doc?.count ?? by);
};

export interface SharedStoreOptions {
  inc?: CounterIncrement;
  /** How often hits counted only in memory are written out (ms). */
  flushMs?: number;
  /** Most windows tracked at once; the oldest is dropped past it. */
  maxWindows?: number;
}

/** A store with batched shared counters, plus hooks for shutdown and tests. */
export interface SharedRateLimitStore extends RateLimitStore {
  /** Write every pending local count now (and drop windows that ended before `nowMs`). */
  flush(nowMs?: number): Promise<void>;
  /** Stop the background flush timer. */
  stop(): void;
  /** Windows tracked in memory (tests). */
  size(): number;
}

interface WindowState {
  /** Total from the last write. */
  shared: number;
  /** Hits counted here and not yet written. */
  pending: number;
  /** The shared total already went over the limit: refuse without writing again. */
  blocked: boolean;
  /** When this window ends (ms). */
  endsAt: number;
  limit: number;
}

/**
 * Shared counters (RATE_LIMIT_STORE=mongo), batched. Before this, every
 * dashboard and /api request (reads included) did one upsert. Now a hit far
 * below the limit is counted in memory and written in batches (every tenth of
 * the limit, or every `flushMs`); within one batch of the limit every hit is
 * written and answered from the shared total, so the cap holds across
 * instances (each one can let through at most one batch before its next write
 * shows it the shared total); once the shared total is over the limit the rest of the window is
 * refused locally with no writes. If the database fails, the hit is counted
 * in memory instead, so an outage degrades to per-process limits rather than
 * refusing every request or dropping the limit.
 */
export function mongoRateLimitStore(opts: SharedStoreOptions = {}): SharedRateLimitStore {
  const inc = opts.inc ?? mongoCounterIncrement;
  const flushMs = opts.flushMs ?? 2_000;
  const maxWindows = opts.maxWindows ?? 10_000;
  const fallback = memoryRateLimitStore();
  const windows = new Map<string, WindowState>();
  let lastWarn = 0;
  /** After a failed write, answer from the in-memory count until this time (ms). */
  let degradedUntil = 0;
  let timer: ReturnType<typeof setInterval> | null = null;

  const warn = (err: unknown, nowMs: number) => {
    degradedUntil = nowMs + 30_000;
    if (nowMs - lastWarn <= 60_000) return;
    lastWarn = nowMs;
    logger.warn(`Dashboard rate limit store unavailable, counting in memory: ${(err as Error)?.message ?? err}`);
  };

  /** Write this window's pending hits; returns the new shared total. */
  const write = async (id: string, st: WindowState): Promise<number> => {
    const by = st.pending;
    st.pending = 0;
    try {
      const total = await inc(id, by, new Date(st.endsAt + 60_000));
      st.shared = Math.max(st.shared, total);
      if (st.shared > st.limit) st.blocked = true;
      return total;
    } catch (err) {
      st.pending += by;
      throw err;
    }
  };

  const flushAll = async (nowMs = Date.now()): Promise<void> => {
    const writes: Promise<unknown>[] = [];
    for (const [id, st] of windows) {
      if (st.endsAt <= nowMs) { windows.delete(id); continue; }
      if (st.pending > 0) writes.push(write(id, st).catch(err => warn(err, nowMs)));
    }
    await Promise.all(writes);
  };

  const ensureTimer = () => {
    if (timer || flushMs <= 0) return;
    timer = setInterval(() => { void flushAll(); }, flushMs);
    timer.unref?.();
  };

  return {
    async hit(bucket, key, limit, windowMs, nowMs) {
      const start = windowStartFor(nowMs, windowMs);
      const id = `${bucket}:${hashClientKey(key)}:${start}`;
      let st = windows.get(id);
      if (!st) {
        st = { shared: 0, pending: 0, blocked: false, endsAt: start + windowMs, limit };
        windows.set(id, st);
        while (windows.size > maxWindows) {
          const oldest = windows.keys().next().value;
          if (oldest === undefined) break;
          windows.delete(oldest);
        }
      }
      if (st.blocked) return decide(limit + 1, limit, start, windowMs, nowMs);
      // Every hit is also counted in memory, so a database outage falls back to a full per-process count.
      const local = await fallback.hit(bucket, key, limit, windowMs, nowMs);
      st.pending++;
      if (nowMs < degradedUntil) {
        ensureTimer();
        return local;
      }
      const batch = Math.max(1, Math.floor(limit / 10));
      if (st.shared + st.pending + batch <= limit) {
        // Far from the limit: answer now, write later.
        if (st.pending >= batch) void write(id, st).catch(err => warn(err, nowMs));
        else ensureTimer();
        return { allowed: true, retryAfterSeconds: 0 };
      }
      try {
        return decide(await write(id, st), limit, start, windowMs, nowMs);
      } catch (err) {
        warn(err, nowMs);
        // Pending hits stay queued for the timer to retry; this one is answered from memory.
        ensureTimer();
        return local;
      }
    },
    flush: (nowMs?: number) => flushAll(nowMs),
    stop() {
      if (timer) clearInterval(timer);
      timer = null;
    },
    size: () => windows.size,
  };
}

export type RateLimitStoreKind = "memory" | "mongo";

/** RATE_LIMIT_STORE: "mongo" opts in to shared counters; anything else (or unset) is memory. */
export function rateLimitStoreKind(env: NodeJS.ProcessEnv = process.env): RateLimitStoreKind {
  return env.RATE_LIMIT_STORE?.trim().toLowerCase() === "mongo" ? "mongo" : "memory";
}

/** The dashboard's rate-limit store for this deployment. Memory unless RATE_LIMIT_STORE=mongo. */
export function rateLimitStoreFromEnv(env: NodeJS.ProcessEnv = process.env): RateLimitStore {
  const kind = rateLimitStoreKind(env);
  if (kind === "mongo") {
    logger.info("Dashboard rate limits: shared Mongo counters (RATE_LIMIT_STORE=mongo)");
    return mongoRateLimitStore();
  }
  return memoryRateLimitStore();
}
