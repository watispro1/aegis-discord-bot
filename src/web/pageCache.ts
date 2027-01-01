/**
 * Short-lived cache of rendered public HTML (split out of serverMiddleware.ts).
 *
 * Keys must include every input that changes the markup. Only the query
 * parameters a page actually reads are part of the key (cacheQuery), so
 * `?utm_source=…`, `?fbclid=…` or random junk all share one entry instead of
 * each rendering and storing its own copy. The cache is bounded by entry count
 * and by bytes (HTML plus its gzipped copy), and expired entries are swept on
 * writes, so it stays small on a 256 MB host. Never used for /dashboard or any
 * response that reads a cookie.
 */

/** Byte budget for every cached page together (HTML as UTF-16 plus gzip bytes). */
export const PAGE_CACHE_MAX_BYTES = 8 * 1024 * 1024;

interface Entry {
  html: string;
  gz?: Buffer;
  expiresAt: number;
  bytes: number;
}

export class HtmlCache {
  private readonly entries = new Map<string, Entry>();
  private totalBytes = 0;
  private lastSweep = 0;

  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
    private readonly now: () => number = Date.now,
    private readonly maxBytes = PAGE_CACHE_MAX_BYTES,
  ) {}

  private remove(key: string): void {
    const hit = this.entries.get(key);
    if (!hit) return;
    this.totalBytes -= hit.bytes;
    this.entries.delete(key);
  }

  private live(key: string): Entry | undefined {
    const hit = this.entries.get(key);
    if (!hit) return undefined;
    if (this.now() >= hit.expiresAt) {
      this.remove(key);
      return undefined;
    }
    return hit;
  }

  /** Drop every expired entry. Runs at most once per TTL, from set(). */
  sweep(): number {
    const now = this.now();
    this.lastSweep = now;
    let removed = 0;
    for (const [key, entry] of this.entries) {
      if (now >= entry.expiresAt) {
        this.remove(key);
        removed++;
      }
    }
    return removed;
  }

  private evict(): void {
    while (
      this.entries.size > this.maxEntries ||
      (this.totalBytes > this.maxBytes && this.entries.size > 0)
    ) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.remove(oldest);
    }
  }

  get(key: string): string | undefined {
    return this.live(key)?.html;
  }

  /** The entry's gzipped bytes, once a gzip-accepting request has produced them. */
  getGzip(key: string): Buffer | undefined {
    return this.live(key)?.gz;
  }

  /** Attach gzipped bytes to a live entry (ignored if it expired or was replaced meanwhile). */
  setGzip(key: string, html: string, gz: Buffer): void {
    const hit = this.live(key);
    if (!hit || hit.html !== html || hit.gz) return;
    hit.gz = gz;
    hit.bytes += gz.byteLength;
    this.totalBytes += gz.byteLength;
    this.evict();
  }

  set(key: string, html: string): void {
    if (this.now() - this.lastSweep >= this.ttlMs) this.sweep();
    this.remove(key);
    const bytes = html.length * 2;
    // A page bigger than the whole budget is served but never stored.
    if (bytes > this.maxBytes) return;
    this.entries.set(key, { html, expiresAt: this.now() + this.ttlMs, bytes });
    this.totalBytes += bytes;
    this.evict();
  }

  /** Drop every entry (the memory guard's "page cache" trim, 4.10.0). */
  clear(): void {
    this.entries.clear();
    this.totalBytes = 0;
  }

  get size(): number {
    return this.entries.size;
  }

  /** Bytes held (HTML as UTF-16 plus gzip), for tests and diagnostics. */
  get bytes(): number {
    return this.totalBytes;
  }
}

/** Stable cache key for a public page: path plus the sorted query string plus any extra varying inputs. */
export function htmlCacheKey(
  path: string,
  query: Record<string, unknown>,
  extra: ReadonlyArray<string | number | boolean> = [],
): string {
  const q = Object.keys(query)
    .sort()
    .map((k) => {
      const v = query[k];
      return `${encodeURIComponent(k)}=${(Array.isArray(v) ? v : [v]).map((x) => encodeURIComponent(String(x))).join(",")}`;
    })
    .join("&");
  return `${path}?${q}#${extra.join("|")}`;
}

/**
 * The part of a query string a page reads: only the listed parameters, each
 * reduced to its first value as a trimmed string cut to its maximum length
 * (Express parses `?q=a&q=b` as a list and `?q[x]=1` as an object). Empty
 * values are dropped. The result is both the cache key input and what the page
 * renders from, so a cached page is always exactly what that key would render.
 */
export function cacheQuery(
  query: Record<string, unknown> | undefined,
  allowed: Readonly<Record<string, number>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  if (!query) return out;
  for (const [name, maxLength] of Object.entries(allowed)) {
    if (!Object.prototype.hasOwnProperty.call(query, name)) continue;
    let v: unknown = query[name];
    if (Array.isArray(v)) v = v[0];
    if (typeof v !== "string") continue;
    const text = v.trim().slice(0, maxLength);
    if (text) out[name] = text;
  }
  return out;
}
