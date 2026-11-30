/**
 * A /dashboard router on a real HTTP port with a fake bot, in-memory stores and
 * a fake Discord OAuth API, for the authorisation and session tests. Every
 * data-layer call is recorded with its arguments so tests can check which
 * server a request actually read or wrote.
 */
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import express, { type Router } from "express";
import { PermissionFlagsBits } from "discord.js";
import { createDashboardRouter } from "../../src/web/dashboard/router";
import { readDashboardConfig } from "../../src/web/dashboard/config";
import { memorySessionStore, type SessionData } from "../../src/web/dashboard/sessions";
import { csrfToken, randomToken, signSessionId } from "../../src/web/dashboard/security";
import { memoryModuleData } from "../../src/web/dashboard/moduleDataMemory";
import { memoryDashboardExtras } from "../../src/web/dashboard/extras";
import { memoryAuditStore } from "../../src/web/dashboard/audit";
import type { BotView } from "../../src/web/dashboard/botView";
import type { CaseRecord, DashboardData, SettingsSnapshot } from "../../src/web/dashboard/data";
import type { SiteConfig } from "../../src/web/pages";
import type { DiscordAutomodDashboard } from "../../src/web/dashboard/discordAutomod";

/** A fake Discord AutoMod card service: set up once, then every run reports one unchanged rule per kind. */
export function fakeDiscordAutomod(): DiscordAutomodDashboard {
  return {
    card: async () => ({ botCanManage: true, active: true, ruleCount: 4, kinds: ["Suspected spam"], lastSyncAt: null, lastError: null }),
    run: async () => ({ ok: true, result: { created: 0, updated: 0, deleted: 0, unchanged: 4, ruleIds: {}, notes: [], failure: null } }),
  };
}

export const SECRET = "h".repeat(64);
/** Manages GUILD_A only. */
export const USER = "900000000000000001";
/** In both servers, manages neither. */
export const MEMBER = "900000000000000002";
export const GUILD_A = "800000000000000001";
export const GUILD_B = "800000000000000002";
export const CHANNEL = "700000000000000001";
export const ROLE = "600000000000000001";
export const TOKEN = "harness-access-token";

/** A member of both servers that quick actions and balance changes can target. */
export const TARGET = "500000000000000777";
const TARGET_PROFILE = {
  id: TARGET, username: "target", globalName: null, avatarUrl: null, bot: false, inServer: true, owner: false,
  joinedAt: new Date(0), createdAt: new Date(0), timeoutUntil: null, topRolePosition: 0, roles: [],
  botCan: { timeout: true, kick: true, ban: true },
};

export interface Call { path: string; args: unknown[] }

/** Wraps an object so every method call (nested objects too) is recorded in `calls`. */
export function recording<T extends object>(target: T, calls: Call[], prefix: string): T {
  return new Proxy(target, {
    get(obj, key, receiver) {
      const value = Reflect.get(obj, key, receiver) as unknown;
      const path = `${prefix}.${String(key)}`;
      if (typeof value === "function") {
        return (...args: unknown[]) => { calls.push({ path, args }); return (value as (...a: unknown[]) => unknown).apply(obj, args); };
      }
      if (value && typeof value === "object" && !(value instanceof Map) && !(value instanceof Set) && !Array.isArray(value) && !(value instanceof Date)) {
        return recording(value as object, calls, path);
      }
      return value;
    },
  });
}

const caseRecord = (guildId: string): CaseRecord => ({
  id: "65a1b2c3d4e5f60718293a4b", kind: "case", userId: "500000000000000001", moderatorId: USER, action: "ban",
  reason: `case in ${guildId}`, details: null, proofUrl: null, revoked: false, revokedBy: null, revokedAt: null, createdAt: new Date(0),
});

function snapshot(guildId: string): SettingsSnapshot {
  return {
    guild: {
      guildId, prefix: "!", language: "en", loggingEnabled: false, loggingChannelId: null, logCategories: null,
      welcomeEnabled: false, welcomeChannelId: null, welcomeMessage: "Welcome {user}", welcomeRoleId: null, suggestionsChannelId: null,
      escalation: { enabled: false, thresholds: [], warnExpiryDays: null },
      tickets: { logChannelId: null, autoCloseHours: 48, transcriptLogging: true },
      roles: { maxRolesPerPanel: 25 },
    },
    automod: {
      guildId, words: { enabled: false, action: "delete", list: [] }, links: { enabled: false, action: "delete" },
      mentions: { enabled: false, action: "timeout", threshold: 5 }, spam: { enabled: false, action: "timeout", maxMessages: 5, windowSeconds: 5 },
      caps: { enabled: false, action: "delete", threshold: 80 }, exemptRoleIds: [], exemptChannelIds: [],
    },
    tickets: { logChannelId: null, autoCloseHours: 48, transcriptLogging: true },
    verification: null,
    starboard: { guildId, channelId: null, emoji: "⭐", threshold: 3, selfStar: false, ignoredChannels: [], ignoredRoles: [], enabled: true },
  } as unknown as SettingsSnapshot;
}

/** Answers every lookup as if the record exists, so handlers go on to their writes. */
export function fakeData(): DashboardData {
  return {
    overview: async () => ({ cases7: 0, cases30: 0, warnings7: 0, warnings30: 0, recentCases: [], openTicketCount: 0, openTickets: [], pendingAppeals: 0 }),
    listCases: async (g) => ({ items: [caseRecord(g)], total: 1 }),
    getCase: async (g) => caseRecord(g),
    editCaseReason: async () => true,
    revokeCase: async () => true,
    unbanCaseMember: async () => "done",
    listAppeals: async () => ({ items: [], total: 0 }),
    getAppeal: async (g, code) => ({ code, guildId: g, userId: "500000000000000001", moderatorId: USER, banReason: "x", appealText: "y", status: "pending", reviewedBy: null, reviewNote: null, reviewedAt: null, createdAt: new Date(0) }),
    reviewAppeal: async () => ({ ok: true, unban: null }),
    listRolePanels: async () => [],
    postTicketPanel: async () => "posted",
    setupVerificationPanel: async () => "posted",
    repostRolePanel: async () => "posted",
    loadSettings: async (g) => snapshot(g),
    saveSettings: async () => true,
    dismissOnboarding: async () => undefined,
    topStarboard: async () => [],
  };
}

export function fakeBot(): BotView {
  const inBot = (id: string) => id === GUILD_A || id === GUILD_B;
  return {
    hasGuild: inBot,
    guild: id => (inBot(id) ? { id, name: id === GUILD_A ? "Alpha" : "Bravo", memberCount: 10 } : null),
    memberCanManage: async (g, u) => g === GUILD_A && u === USER,
    memberHasPermission: async (g, u) => g === GUILD_A && u === USER,
    textChannels: () => [{ id: CHANNEL, name: "general", parent: null }],
    hiddenChannelIds: () => new Set(),
    roles: () => [{ id: ROLE, name: "Verified", position: 1, assignable: true }],
    viewerRoleLimit: async () => ({ ownerId: USER, topPosition: 100 }),
    userName: () => "someone",
  };
}

/** Discord's OAuth API: any code logs in as `who.user`. */
export function fakeDiscord(who: { user: string }) {
  return async (url: string): Promise<Response> => {
    const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
    if (url.endsWith("/oauth2/token")) return json({ access_token: TOKEN, token_type: "Bearer", expires_in: 604800, scope: "identify guilds" });
    if (url.endsWith("/oauth2/token/revoke")) return new Response("", { status: 200 });
    if (url.endsWith("/users/@me")) return json({ id: who.user, username: `u${who.user.slice(-2)}`, global_name: null });
    if (url.endsWith("/users/@me/guilds")) {
      return json([
        { id: GUILD_A, name: "Alpha", icon: null, owner: false, permissions: who.user === USER ? PermissionFlagsBits.ManageGuild.toString() : "0" },
        { id: GUILD_B, name: "Bravo", icon: null, owner: false, permissions: "0" },
      ]);
    }
    return json({}, 404);
  };
}

export interface Harness {
  base: string;
  router: Router;
  calls: Call[];
  sessions: ReturnType<typeof memorySessionStore>;
  clock: { now: number };
  who: { user: string };
  /** Create a session directly in the store; returns its cookie header and CSRF token. */
  session(userId: string, over?: Partial<SessionData>): Promise<{ id: string; cookie: string; csrf: string }>;
  close(): Promise<void>;
}

export async function startHarness(): Promise<Harness> {
  const config = readDashboardConfig({
    DISCORD_APPLICATION_ID: "123456789012345678", DISCORD_CLIENT_SECRET: "x", DASHBOARD_SESSION_SECRET: SECRET,
    DASHBOARD_REDIRECT_URI: "http://127.0.0.1/dashboard/callback",
  });
  assert.ok(config);
  const calls: Call[] = [];
  const sessions = memorySessionStore();
  const clock = { now: Date.parse("2026-11-28T12:00:00Z") };
  const who = { user: USER };
  const router = createDashboardRouter({
    site: { inviteUrl: "https://discord.com/oauth2/authorize?client_id=1", supportUrl: "", version: "test", contactEmail: "x@example.com", assetVersion: "test" } as SiteConfig,
    config, sessions, now: () => clock.now,
    bot: recording(fakeBot(), calls, "bot"),
    data: recording(fakeData(), calls, "data"),
    modules: recording(memoryModuleData(), calls, "modules"),
    extras: recording(memoryDashboardExtras({ members: [TARGET_PROFILE] }), calls, "extras"),
    audit: memoryAuditStore(),
    premium: { store: recording({ forGuild: async () => [], upsert: async () => undefined } as never, calls, "premium"), stripe: () => null, discord: () => null },
    discordAutomod: recording(fakeDiscordAutomod(), calls, "native"),
    fetchImpl: fakeDiscord(who) as typeof fetch,
    limits: { auth: 10_000, post: 10_000, page: 10_000, adjust: 10_000, export: 10_000 },
  });
  const app = express();
  app.use("/dashboard", router);
  const server: Server = app.listen(0);
  await new Promise(r => server.once("listening", r));
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

  async function session(userId: string, over: Partial<SessionData> = {}) {
    const id = randomToken(32);
    const at = clock.now;
    await sessions.create(id, {
      userId, username: `u${userId.slice(-2)}`, globalName: null, accessToken: TOKEN, tokenExpiresAt: new Date(at + 604_800_000),
      guilds: [{ id: GUILD_A, name: "Alpha", icon: null, owner: false, permissions: userId === USER ? PermissionFlagsBits.ManageGuild.toString() : "0" }],
      guildsFetchedAt: new Date(at), createdAt: new Date(at), expiresAt: new Date(at + 7 * 86_400_000), ...over,
    });
    return { id, cookie: `aegis_dash=${encodeURIComponent(signSessionId(SECRET, id))}`, csrf: csrfToken(SECRET, id) };
  }

  return { base, router, calls, sessions, clock, who, session, close: () => new Promise<void>(r => server.close(() => r())) };
}

/** Every route the router registered, as [method, path] pairs. */
export function listRoutes(router: Router): Array<{ method: "get" | "post"; path: string }> {
  const out: Array<{ method: "get" | "post"; path: string }> = [];
  for (const layer of (router as unknown as { stack: Array<{ route?: { path: unknown; methods: Record<string, boolean> } }> }).stack) {
    if (!layer.route || typeof layer.route.path !== "string") continue;
    for (const m of ["get", "post"] as const) if (layer.route.methods[m]) out.push({ method: m, path: layer.route.path });
  }
  return out;
}

export function form(body: Record<string, string>, cookie: string | null, extra: Record<string, string> = {}): RequestInit {
  const headers: Record<string, string> = { "Content-Type": "application/x-www-form-urlencoded", ...extra };
  if (cookie) headers.Cookie = cookie;
  return { method: "POST", redirect: "manual", headers, body: new URLSearchParams(body).toString() };
}
