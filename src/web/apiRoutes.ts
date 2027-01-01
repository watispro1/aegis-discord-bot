/** Health check and the small JSON API (stats, command catalog). The top.gg vote webhook is in topggWebhook.ts. */
import type { Express } from "express";
import { buildCatalog, catalogStats, getCommand } from "./catalog";
import { createHealthCheck } from "./health";
import { retentionSweepStatus } from "../services/guildData/retention";
import type { Stats } from "./pages";
import type { PublicPluginHealth } from "../framework/aegis";
import { memorySnapshot } from "../utils/memoryGuard";

/** The heap part of /health: used, reserved and V8's limit, in MB. */
export function heapReading(snapshot = memorySnapshot()): {
  usedMb: number;
  totalMb: number;
  limitMb: number;
  externalMb: number;
} {
  return {
    usedMb: snapshot.heapUsedMb,
    totalMb: snapshot.heapTotalMb,
    limitMb: snapshot.heapLimitMb,
    externalMb: snapshot.externalMb,
  };
}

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

export function registerApiRoutes(app: Express, deps: ApiRouteDeps): void {
  const health = createHealthCheck({ startedAt: deps.startedAt });

  app.get("/health", (_req, res) => {
    const stats = deps.stats();
    const reading = health(deps.online(), deps.databaseReady());
    const httpStatus = stopping ? 503 : reading.httpStatus;
    res.setHeader("Cache-Control", "no-store");
    res.status(httpStatus).json({
      status: stopping ? "stopping" : reading.status,
      gateway: reading.gateway,
      database: reading.database,
      version: deps.version,
      uptime: Math.floor(stats.uptime / 1000),
      startedAt: new Date(deps.startedAt).toISOString(),
      memoryMb: Math.round(process.memoryUsage().rss / 1_048_576),
      // Live heap next to resident size (4.10.0): V8 keeps freed heap reserved, so memoryMb alone overstates use.
      heap: heapReading(),
      guilds: stats.guilds,
      users: stats.users,
      commands: stats.commands,
      gatewayPing: stats.ping,
      retention: retentionSweepStatus(),
      // djs-plugin health: counts only (names and errors stay in /developer stats).
      plugins: deps.plugins?.(),
    });
  });

  app.get("/api/stats", (_req, res) => {
    const stats = deps.stats();
    const cs = catalogStats();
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
    });
  });

  app.get("/api/commands", (_req, res) => {
    res.setHeader("Cache-Control", "public, max-age=600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("X-Robots-Tag", "noindex");
    res.json({ commands: buildCatalog() });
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
