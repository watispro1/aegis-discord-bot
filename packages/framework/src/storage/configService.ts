import { ConfigValidationError } from "../errors";
import { checkPatch, resolveConfig, type ResolvedConfig } from "../config/resolve";
import { defaultsOf, type ConfigOf, type ConfigSchema } from "../config/schema";
import type { ConfigStore, StoredConfig } from "./types";

export interface ConfigServiceOptions {
  /** How long a loaded config is reused before the store is asked again. Default 60 seconds; 0 turns caching off. */
  readonly ttlMs?: number;
  /** Most cached entries kept; the oldest go first. Default 10,000. */
  readonly maxEntries?: number;
  readonly now?: () => number;
}

interface CacheEntry {
  readonly stored: StoredConfig | null;
  readonly expiresAt: number;
}

/**
 * Per-guild config reads and writes with a small TTL cache. Concurrent reads
 * of the same key share one store call, and every write clears the key, so a
 * guild sees its own change at once.
 */
export class ConfigService {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<StoredConfig | null>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly now: () => number;
  /** Bumped per key on every write, so a read that started before the write doesn't cache the old value. */
  private readonly generation = new Map<string, number>();
  /** Writes per key run one after another, so two updates in this process can't overwrite each other. */
  private readonly writes = new Map<string, Promise<unknown>>();

  constructor(private readonly store: ConfigStore, options: ConfigServiceOptions = {}) {
    this.ttlMs = Math.max(0, options.ttlMs ?? 60_000);
    this.maxEntries = Math.max(1, options.maxEntries ?? 10_000);
    this.now = options.now ?? Date.now;
  }

  /** The guild's config for a plugin, checked against the schema. A DM (null guild) gets the defaults. */
  async get<S extends ConfigSchema>(guildId: string | null, plugin: string, schema: S): Promise<ResolvedConfig<S>> {
    if (guildId === null) return { values: defaultsOf(schema), issues: [] };
    return resolveConfig(schema, await this.raw(guildId, plugin));
  }

  /**
   * Merge `patch` into the stored config and save it. Throws
   * ConfigValidationError (and saves nothing) when any key is unknown or invalid.
   */
  async set<S extends ConfigSchema>(guildId: string, plugin: string, schema: S, patch: Readonly<Record<string, unknown>>): Promise<ConfigOf<S>> {
    const checked = checkPatch(schema, patch);
    if (checked.issues.length) throw new ConfigValidationError(plugin, checked.issues);
    return this.serialize(`${guildId}:${plugin}`, async () => {
      const current = resolveConfig(schema, await this.load(guildId, plugin)).values;
      const next = { ...current, ...checked.values } as Record<string, unknown>;
      this.bump(guildId, plugin);
      await this.store.save(guildId, plugin, next);
      // Bump again: a read that started while the save was in flight may have loaded the old value.
      this.bump(guildId, plugin);
      this.invalidate(guildId, plugin);
      return Object.freeze(next) as ConfigOf<S>;
    });
  }

  /** Drop stored config (one plugin or all) and its cache entries. */
  async reset(guildId: string, plugin?: string): Promise<number> {
    this.bumpGuild(guildId, plugin);
    const removed = await this.store.remove(guildId, plugin);
    this.bumpGuild(guildId, plugin);
    this.invalidate(guildId, plugin);
    return removed;
  }

  /** Forget cached config, e.g. after another process changed it. */
  invalidate(guildId?: string, plugin?: string): void {
    if (guildId === undefined) {
      this.cache.clear();
      return;
    }
    if (plugin !== undefined) {
      this.cache.delete(`${guildId}:${plugin}`);
      return;
    }
    for (const key of [...this.cache.keys()]) if (key.startsWith(`${guildId}:`)) this.cache.delete(key);
  }

  get cacheSize(): number {
    return this.cache.size;
  }

  private serialize<T>(key: string, write: () => Promise<T>): Promise<T> {
    const previous = this.writes.get(key) ?? Promise.resolve();
    const run = previous.catch(() => undefined).then(write);
    const settled = run.catch(() => undefined);
    this.writes.set(key, settled);
    void settled.then(() => {
      if (this.writes.get(key) === settled) this.writes.delete(key);
    });
    return run;
  }

  private bumpGuild(guildId: string, plugin?: string): void {
    if (plugin) {
      this.bump(guildId, plugin);
      return;
    }
    for (const key of [...this.cache.keys(), ...this.inFlight.keys()]) {
      if (key.startsWith(`${guildId}:`)) this.generation.set(key, (this.generation.get(key) ?? 0) + 1);
    }
  }

  private bump(guildId: string, plugin: string): void {
    const key = `${guildId}:${plugin}`;
    this.generation.set(key, (this.generation.get(key) ?? 0) + 1);
  }

  private async raw(guildId: string, plugin: string): Promise<StoredConfig | null> {
    const key = `${guildId}:${plugin}`;
    const hit = this.cache.get(key);
    if (hit && hit.expiresAt > this.now()) return hit.stored;
    if (hit) this.cache.delete(key);
    const pending = this.inFlight.get(key);
    if (pending) return pending;

    const startedAt = this.generation.get(key) ?? 0;
    const request = this.load(guildId, plugin)
      .then((stored) => {
        if (this.ttlMs > 0 && (this.generation.get(key) ?? 0) === startedAt) this.remember(key, stored);
        return stored;
      })
      .finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, request);
    return request;
  }

  private load(guildId: string, plugin: string): Promise<StoredConfig | null> {
    return this.store.load(guildId, plugin);
  }

  private remember(key: string, stored: StoredConfig | null): void {
    if (this.cache.size >= this.maxEntries) {
      const oldest = this.cache.keys().next();
      if (!oldest.done) this.cache.delete(oldest.value);
    }
    this.cache.set(key, { stored, expiresAt: this.now() + this.ttlMs });
  }
}
