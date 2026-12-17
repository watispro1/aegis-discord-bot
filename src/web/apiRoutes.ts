/** Health check and the small JSON API (stats, command catalog, Top.gg webhook). */
import express, { type Express } from "express";
import { logger } from "../utils/logger";
import { buildCatalog, catalogStats, getCommand } from "./catalog";
import { secretMatches } from "./securityHeaders";
import { createHealthCheck } from "./health";
import { mirrorQueueStats } from "../services/aegisMirror";
import { retentionSweepStatus } from "../services/guildData/retention";
import { getAegisDbClient } from "../database/aegisDbClient";
import { aegisDbEnabled, getAegisDbEngine } from "../database/aegisDb";
import { isAuthorized } from "../database/aegisDb/auth";
import type { Stats } from "./pages";
import type { PublicPluginHealth } from "../framework/aegis";

export interface ApiRouteDeps {
  online: () => boolean;
  databaseReady: () => boolean;
  stats: () => Stats;
  version: string;
  startedAt: number;
  /** Framework plugin health (counts only); left out of /health when not given. */
  plugins?: () => PublicPluginHealth;
}

/**
 * Cached AegisDB health probe: updated every 15 s, never blocks a request.
 * Started by the web server (startWebServer), not by route registration, so
 * registering routes in tests leaves no timers or network calls behind.
 */
let aegisDbUp = false;
let aegisDbProbeTimer: ReturnType<typeof setInterval> | null = null;

export function startBackendProbe(): void {
  // AegisDB off (AEGIS_DB_ENABLED not true, the default): nothing to probe.
  if (aegisDbProbeTimer || !aegisDbEnabled()) return;
  const probe = async () => {
    aegisDbUp = await getAegisDbClient().ping().catch(() => false);
  };
  void probe();
  aegisDbProbeTimer = setInterval(() => void probe(), 15_000);
  aegisDbProbeTimer.unref?.();
}

export function stopBackendProbe(): void {
  if (aegisDbProbeTimer) clearInterval(aegisDbProbeTimer);
  aegisDbProbeTimer = null;
}

/**
 * Whether the AegisDB store answers: the embedded engine is open, or the last
 * probe of the remote one succeeded. Always false while AegisDB is off;
 * callers check aegisDbEnabled() first so a turned-off store is not reported
 * as a failing one.
 */
export function backendHealthy(): boolean {
  if (!aegisDbEnabled()) return false;
  return aegisDbUp || getAegisDbEngine() !== null;
}

/**
 * Set once graceful shutdown begins: /health then answers 503 "stopping" so a
 * proxy or uptime monitor stops sending traffic before the process exits.
 */
let stopping = false;

export function markStopping(value = true): void {
  stopping = value;
}

export function isStopping(): boolean {
  return stopping;
}

/** The public /health view of the mirror queue: numbers only, no job labels or error text. */
export function publicMirrorStats(): { pending: number; inFlight: number; dropped: number; superseded: number; oldestPendingMs: number } {
  const { pending, inFlight, dropped, superseded, oldestPendingMs } = mirrorQueueStats();
  return { pending, inFlight, dropped, superseded, oldestPendingMs };
}

export function registerApiRoutes(app: Express, deps: ApiRouteDeps): void {
  const health = createHealthCheck({ startedAt: deps.startedAt });

  app.get("/health", (_req, res) => {
    const stats = deps.stats();
    const enabled = aegisDbEnabled();
    // A turned-off AegisDB is left out of the reading rather than reported as down.
    const reading = health(deps.online(), deps.databaseReady(), enabled ? backendHealthy() : undefined);
    const httpStatus = stopping ? 503 : reading.httpStatus;
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus).json({
      status: stopping ? "stopping" : reading.status,
      gateway: reading.gateway,
      database: reading.database,
      aegisDb: reading.aegisDb,
      // Deprecated alias of aegisDb, kept so existing monitors keep working.
      rustBackend: reading.aegisDb,
      version: deps.version,
      uptime: Math.floor(stats.uptime / 1000),
      startedAt: new Date(deps.startedAt).toISOString(),
      memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
      guilds: stats.guilds,
      users: stats.users,
      commands: stats.commands,
      gatewayPing: stats.ping,
      // AegisDB write-mirror backlog: counts only (failure text stays in /developer stats).
      aegisDbMirror: publicMirrorStats(),
      aegisDbEnabled: enabled,
      retention: retentionSweepStatus(),
      // MythicalPluginMk3 plugin health: counts only (names and errors stay in /developer stats).
      plugins: deps.plugins?.(),
    });
  });

  app.get("/api/stats", (_req, res) => {
    const stats = deps.stats();
    const cs = catalogStats();
    const isUp = backendHealthy();
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Robots-Tag", "noindex");
    res.json({
      online: deps.online(),
      version: deps.version,
      ping: stats.ping,
      uptime: Math.floor(stats.uptime / 1000),
      guilds: stats.guilds,
      users: stats.users,
      commands: stats.commands,
      catalog: cs,
      aegisDb: { healthy: isUp, enabled: aegisDbEnabled() },
      // Deprecated alias of aegisDb, kept so existing monitors keep working.
      rustBackend: { healthy: isUp, enabled: aegisDbEnabled() },
    });
  });

  // Public callers get only { ok, healthy }; the full engine stats need the
  // admin secret (AEGIS_BACKEND_SECRET) in x-aegis-secret or a Bearer header.
  // No CORS header: this is not meant to be read from other origins.
  app.get("/api/backend/stats", async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    if (!aegisDbEnabled()) {
      res.json({ ok: true, healthy: false, enabled: false });
      return;
    }
    const secret = process.env.AEGIS_BACKEND_SECRET ?? "";
    if (!isAuthorized(req.headers, secret)) {
      res.json({ ok: true, healthy: backendHealthy() });
      return;
    }
    const engine = getAegisDbEngine();
    if (engine) {
      res.json({ ok: true, healthy: true, ...engine.stats() });
      return;
    }
    try {
      const data = await getAegisDbClient().stats();
      res.json({ ok: true, healthy: true, ...data });
    } catch (err) {
      logger.debug("AegisDB stats probe failed:", err);
      res.status(503).json({ ok: false, healthy: false, error: "backend_unavailable" });
    }
  });

  app.get("/api/commands", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Robots-Tag", "noindex");
    res.json({ commands: buildCatalog() });
  });

  // Top.gg sends a small JSON object; bound parsing prevents unauthenticated
  // requests from consuming unbounded memory before the shared-secret check.
  app.post("/api/topgg/webhook", express.json({ limit: "16kb" }), (req, res) => {
    const auth = process.env.TOPGG_WEBHOOK_AUTH;
    if (!auth) {
      logger.warn("Rejected Top.gg webhook because TOPGG_WEBHOOK_AUTH is not configured.");
      res.status(503).json({ error: "webhook_not_configured" });
      return;
    }
    if (!secretMatches(req.headers.authorization, auth)) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }

    const body = (req.body && typeof req.body === "object" ? req.body : {}) as Record<string, unknown>;
    const field = (v: unknown) =>
      typeof v === "string" || typeof v === "number" || typeof v === "boolean"
        ? String(v).slice(0, 40).replace(/[^\w.-]/g, "")
        : "?";
    logger.info(
      `top.gg vote: user ${field(body.user)}, type ${field(body.type)}, weekend ${field(body.isWeekend)}, guild ${body.guild ? field(body.guild) : "none"}`,
    );
    res.json({ status: "ok" });
  });

  app.get("/api/commands/:name", (req, res) => {
    const name = String(req.params.name ?? "")
      .replace(/^\//, "")
      .slice(0, 64);
    const found = getCommand(name);

    if (!found) {
      res.setHeader("Cache-Control", "no-store");
      res.status(404).json({ error: "unknown_command", name: name.replace(/[^a-z0-9_-]/gi, "") });
      return;
    }

    res.setHeader("Cache-Control", "public, max-age=600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Robots-Tag", "noindex");
    res.json({
      name: found.name,
      description: found.description,
      category: found.category,
      guildOnly: found.guildOnly,
      permissions: {
        declared: found.declaredPermissions,
        enforced: found.enforcedPermissions,
        bot: found.botPermissions,
        botFeatures: found.featurePermissions,
      },
      options: found.options,
      subcommands: found.subcommands,
    });
  });
}
