/**
 * Small in-memory cache with a time-to-live, a size bound, and request
 * coalescing: concurrent misses for one key share a single load.
 *
 * Used for per-guild settings that are read on hot paths (every message or
 * reaction) and change rarely. Writers call `delete(key)` after saving, so a
 * change is visible at once in this process; the TTL bounds staleness for
 * anything that writes around the service functions.
 */
export class TtlCache<V> {
  private readonly entries = new Map<string, { value: V; expiresAt: number }>();
  /**
   * Loads in flight. delete/clear drop a key's entry here, and a load only
   * stores its value while it is still the registered load for its key, so a
   * load that started before a write cannot repopulate stale data. (This used
   * to be a per-key generation counter that was never pruned, so every key
   * ever deleted stayed in memory.)
   */
  private readonly loading = new Map<string, Promise<V>>();
  /** When expired entries were last swept (see set). */
  private lastPrune = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  get(key: string): V | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (this.now() >= hit.expiresAt) {
      this.entries.delete(key);
      return undefined;
    }
    return hit.value;
  }

  /** Remove all entries that have already expired. Called lazily to bound staleness. */
  prune(): number {
    const now = this.now();
    this.lastPrune = now;
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (now >= entry.expiresAt) {
        this.entries.delete(key);
        removed++;
      }
    }
    return removed;
  }

  set(key: string, value: V): void {
    // Expired entries used to stay until the cache filled up (only a read of that
    // same key dropped one), so a 500-guild ban list cache could keep hundreds of
    // dead lists in memory. Sweep them at most once per TTL, on writes.
    if (this.now() - this.lastPrune >= this.ttlMs) this.prune();
    this.entries.delete(key);
    this.entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    if (this.entries.size > this.maxEntries) {
      // Try to clear expired entries first before evicting valid ones.
      if (this.entries.size > Math.floor(this.maxEntries * 0.9)) this.prune();
      if (this.entries.size > this.maxEntries) {
        const oldest = this.entries.keys().next().value;
        if (oldest !== undefined) this.entries.delete(oldest);
      }
    }
  }

  delete(key: string): void {
    this.entries.delete(key);
    this.loading.delete(key);
  }

  clear(): void {
    this.entries.clear();
    this.loading.clear();
  }

  get size(): number {
    return this.entries.size;
  }

  /** Cached value, or the result of `load()` (stored unless the key was deleted meanwhile). */
  async getOrLoad(key: string, load: () => Promise<V>): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    const inflight = this.loading.get(key);
    if (inflight) return inflight;

    const promise: Promise<V> = load()
      .then((value) => {
        if (this.loading.get(key) === promise) this.set(key, value);
        return value;
      })
      .finally(() => {
        if (this.loading.get(key) === promise) this.loading.delete(key);
      });
    this.loading.set(key, promise);
    return promise;
  }
}
