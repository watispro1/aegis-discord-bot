/**
 * A memory guard for small hosts (the FadeHost free plan gives Thalor 256 MB).
 *
 * The process is killed by the host, with no log line and no clean shutdown,
 * when it goes over its memory limit. The guard reads that limit from the
 * container (cgroup v2 `memory.max`, then cgroup v1), checks the resident size
 * once a minute and, past MEMORY_SOFT_RATIO of the limit, drops what can be
 * rebuilt on demand (cached messages, trust scores) and logs a warning, at most
 * once per WARN_EVERY_MS. At startup it warns when V8's heap limit leaves too
 * little room under the container limit for everything outside the heap.
 */
import fs from "node:fs";
import os from "node:os";
import v8 from "node:v8";

/** Past this share of the memory limit the guard trims caches. */
export const MEMORY_SOFT_RATIO = 0.8;
/** The heap may use at most this share of the limit; the rest is buffers, code and native memory. */
export const HEAP_SHARE_MAX = 0.75;
export const MEMORY_CHECK_MS = 60_000;
const WARN_EVERY_MS = 10 * 60_000;
/** cgroup files report "max" or a huge number when there is no limit. */
const NO_LIMIT = 2 ** 60;

const CGROUP_FILES = ["/sys/fs/cgroup/memory.max", "/sys/fs/cgroup/memory/memory.limit_in_bytes"];

/** The container's memory limit in bytes, or the machine's memory when there is none. */
export function memoryLimitBytes(
  read: (file: string) => string = (f) => fs.readFileSync(f, "utf8"),
  total = os.totalmem(),
): number {
  for (const file of CGROUP_FILES) {
    let text: string;
    try {
      text = read(file).trim();
    } catch {
      continue;
    }
    const n = Number(text);
    if (/^\d+$/.test(text) && n > 0 && n < NO_LIMIT) return Math.min(n, total);
  }
  return total;
}

const mb = (bytes: number) => `${Math.round(bytes / 1_048_576)} MB`;

/** A warning when V8 may grow the heap too close to the limit, else null. */
export function heapLimitWarning(
  limitBytes: number,
  heapLimitBytes = v8.getHeapStatistics().heap_size_limit,
): string | null {
  if (heapLimitBytes <= limitBytes * HEAP_SHARE_MAX) return null;
  const suggested = Math.floor((limitBytes * HEAP_SHARE_MAX) / 1_048_576);
  return (
    `memory: the heap may grow to ${mb(heapLimitBytes)} but the host allows ${mb(limitBytes)}; ` +
    `start Node with --max-old-space-size=${suggested} (for example in NODE_OPTIONS) so it collects garbage before the host kills it.`
  );
}

export interface MemoryTrim {
  name: string;
  run: () => void;
}

export interface MemoryGuardOptions {
  limitBytes: number;
  trims: MemoryTrim[];
  rss?: () => number;
  log: { warn: (msg: string) => void };
  now?: () => number;
}

export interface MemoryCheck {
  rssBytes: number;
  limitBytes: number;
  trimmed: boolean;
}

export function createMemoryGuard(o: MemoryGuardOptions) {
  const rss = o.rss ?? (() => process.memoryUsage().rss);
  const now = o.now ?? Date.now;
  let lastWarn = -Infinity;
  let timer: ReturnType<typeof setInterval> | null = null;

  function check(): MemoryCheck {
    const before = rss();
    if (before < o.limitBytes * MEMORY_SOFT_RATIO)
      return { rssBytes: before, limitBytes: o.limitBytes, trimmed: false };
    const failed: string[] = [];
    for (const t of o.trims) {
      try {
        t.run();
      } catch {
        failed.push(t.name);
      }
    }
    if (now() - lastWarn >= WARN_EVERY_MS) {
      lastWarn = now();
      o.log.warn(
        `memory: ${mb(before)} of ${mb(o.limitBytes)} in use; trimmed ${o.trims.map((t) => t.name).join(", ") || "nothing"}` +
          `${failed.length ? ` (failed: ${failed.join(", ")})` : ""}.`,
      );
    }
    return { rssBytes: before, limitBytes: o.limitBytes, trimmed: true };
  }

  return {
    check,
    start(intervalMs = MEMORY_CHECK_MS): void {
      if (timer) return;
      timer = setInterval(check, intervalMs);
      timer.unref?.();
    },
    stop(): void {
      if (timer) clearInterval(timer);
      timer = null;
    },
  };
}
