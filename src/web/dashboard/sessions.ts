/**
 * Dashboard session storage. Production uses Mongo (DashboardSessionModel);
 * tests use the in-memory store. Callers pass the raw session ID; both stores
 * key on its SHA-256 so the raw ID is never persisted. The Discord access token
 * is stored encrypted with a key derived from the raw ID (see tokenCrypto.ts).
 */
import { DashboardSessionModel } from "../../database/mongo";
import type { OAuthGuild } from "./permissions";
import { hashSessionId } from "./security";
import { openToken, sealToken } from "./tokenCrypto";

export interface SessionStoreOptions {
  /** Mixed into the token key (DASHBOARD_SESSION_SECRET); rotating it ends every session anyway. */
  secret?: string;
}

export interface SessionData {
  userId: string;
  username: string;
  globalName: string | null;
  /** Avatar hash from Discord at login (validated); optional so older sessions still load. */
  avatar?: string | null;
  accessToken: string;
  tokenExpiresAt: Date;
  guilds: OAuthGuild[];
  guildsFetchedAt: Date;
  createdAt: Date;
  expiresAt: Date;
  /** Last request seen on this session (written at most every SESSION_TOUCH_MS); falls back to createdAt. */
  lastSeenAt?: Date;
}

export interface SessionStore {
  create(sessionId: string, data: SessionData): Promise<void>;
  /** Returns null for unknown or expired sessions. */
  get(sessionId: string, nowMs?: number): Promise<SessionData | null>;
  updateGuilds(sessionId: string, guilds: OAuthGuild[], fetchedAt: Date): Promise<void>;
  /** Record activity, for the idle timeout. */
  touch(sessionId: string, at: Date): Promise<void>;
  destroy(sessionId: string): Promise<void>;
  /** End every session the user has (sign out everywhere); returns how many were removed. */
  destroyAllForUser(userId: string): Promise<number>;
}

function cleanGuilds(value: unknown): OAuthGuild[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((g) => {
    if (!g || typeof g !== "object") return [];
    const o = g as Record<string, unknown>;
    if (typeof o.id !== "string" || typeof o.name !== "string") return [];
    return [{
      id: o.id,
      name: o.name,
      icon: typeof o.icon === "string" ? o.icon : null,
      owner: o.owner === true,
      permissions: typeof o.permissions === "string" ? o.permissions : "0",
    }];
  });
}

export function mongoSessionStore(opts: SessionStoreOptions = {}): SessionStore {
  const secret = opts.secret ?? "";
  return {
    async create(sessionId, data) {
      await DashboardSessionModel.create({
        sidHash: hashSessionId(sessionId),
        ...data,
        accessToken: sealToken(data.accessToken, sessionId, secret),
      });
    },

    async get(sessionId, nowMs = Date.now()) {
      const doc = await DashboardSessionModel.findOne({ sidHash: hashSessionId(sessionId) }).lean();
      if (!doc) return null;
      const expiresAt = new Date(doc.expiresAt);
      // The TTL monitor runs about once a minute, so check expiry here too.
      if (expiresAt.getTime() <= nowMs) return null;
      // A token that does not open (secret rotated, value damaged) cannot be used: treat as signed out.
      const accessToken = openToken(doc.accessToken, sessionId, secret);
      if (!accessToken) return null;
      return {
        userId: doc.userId,
        username: doc.username,
        globalName: doc.globalName ?? null,
        avatar: typeof doc.avatar === "string" ? doc.avatar : null,
        accessToken,
        tokenExpiresAt: new Date(doc.tokenExpiresAt),
        guilds: cleanGuilds(doc.guilds),
        guildsFetchedAt: new Date(doc.guildsFetchedAt ?? doc.createdAt),
        createdAt: new Date(doc.createdAt),
        expiresAt,
        lastSeenAt: new Date(doc.lastSeenAt ?? doc.createdAt),
      };
    },

    async updateGuilds(sessionId, guilds, fetchedAt) {
      await DashboardSessionModel.updateOne(
        { sidHash: hashSessionId(sessionId) },
        { $set: { guilds, guildsFetchedAt: fetchedAt } },
      );
    },

    async touch(sessionId, at) {
      await DashboardSessionModel.updateOne({ sidHash: hashSessionId(sessionId) }, { $set: { lastSeenAt: at } });
    },

    async destroy(sessionId) {
      await DashboardSessionModel.deleteOne({ sidHash: hashSessionId(sessionId) });
    },

    async destroyAllForUser(userId) {
      const r = await DashboardSessionModel.deleteMany({ userId: String(userId) });
      return r.deletedCount ?? 0;
    },
  };
}

/** In-memory sessions (tests, and dashboards without Mongo). Tokens are sealed the same way as in Mongo. */
export function memorySessionStore(opts: SessionStoreOptions = {}): SessionStore & { size(): number; storedToken(sessionId: string): string | null } {
  const secret = opts.secret ?? "";
  const map = new Map<string, SessionData>();
  return {
    async create(sessionId, data) {
      map.set(hashSessionId(sessionId), { ...data, accessToken: sealToken(data.accessToken, sessionId, secret), guilds: cleanGuilds(data.guilds) });
    },
    async get(sessionId, nowMs = Date.now()) {
      const found = map.get(hashSessionId(sessionId));
      if (!found || found.expiresAt.getTime() <= nowMs) return null;
      const accessToken = openToken(found.accessToken, sessionId, secret);
      if (!accessToken) return null;
      return { ...found, accessToken };
    },
    async updateGuilds(sessionId, guilds, fetchedAt) {
      const key = hashSessionId(sessionId);
      const found = map.get(key);
      if (found) map.set(key, { ...found, guilds: cleanGuilds(guilds), guildsFetchedAt: fetchedAt });
    },
    async touch(sessionId, at) {
      const key = hashSessionId(sessionId);
      const found = map.get(key);
      if (found) map.set(key, { ...found, lastSeenAt: at });
    },
    async destroy(sessionId) {
      map.delete(hashSessionId(sessionId));
    },
    async destroyAllForUser(userId) {
      let n = 0;
      for (const [key, value] of map) if (value.userId === userId) { map.delete(key); n++; }
      return n;
    },
    size: () => map.size,
    /** The token exactly as stored (sealed), for tests. */
    storedToken: (sessionId) => map.get(hashSessionId(sessionId))?.accessToken ?? null,
  };
}
