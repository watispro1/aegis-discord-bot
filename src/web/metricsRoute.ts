/**
 * Optional /metrics endpoint for people who run their own copy: server,
 * member and command counts, error counts, gateway ping and uptime. Modelled
 * on AegisDB's /metrics, but off unless METRICS_SECRET is set (then the path
 * answers 404 like any unknown page), and every request must present that
 * secret as `Authorization: Bearer <secret>` or `x-metrics-secret: <secret>`.
 * JSON by default; `?format=prometheus` returns the Prometheus text format.
 * Counts only: no server names, user IDs, tokens or error text.
 */
import type { Express, Request } from "express";
import type { Client } from "discord.js";
import { constantTimeEquals } from "../database/aegisDb/auth";
import { botMetrics, type BotMetrics } from "../services/botMetrics";
import { logger } from "../utils/logger";
import type { Stats } from "./pages";

/** Shorter secrets are refused (the endpoint stays off) so it cannot be guessed. */
export const METRICS_SECRET_MIN_LENGTH = 16;

/** The configured secret, or "" when /metrics is off (unset or too short). */
export function metricsSecret(env: NodeJS.ProcessEnv = process.env): string {
  const value = (env.METRICS_SECRET ?? "").trim();
  return value.length >= METRICS_SECRET_MIN_LENGTH ? value : "";
}

/** The secret a request presents, from `Authorization: Bearer` or `x-metrics-secret`. */
export function presentedMetricsSecret(headers: Request["headers"]): string {
  const header = headers["x-metrics-secret"];
  if (typeof header === "string" && header) return header;
  const auth = headers.authorization;
  return typeof auth === "string" && auth.startsWith("Bearer ") ? auth.slice(7) : "";
}

export interface MetricsSnapshot {
  version: string;
  uptimeSeconds: number;
  guilds: number;
  members: number;
  shards: number;
  pingMs: number;
  commands: { registered: number; runs: number; refused: number; errors: number };
  componentErrors: number;
  perCommand: Array<{ name: string; runs: number; refused: number; errors: number }>;
}

export function metricsSnapshot(o: {
  stats: Stats;
  shards: number;
  version: string;
  startedAt: number;
  now?: number;
  metrics?: BotMetrics;
}): MetricsSnapshot {
  const m = o.metrics ?? botMetrics;
  const totals = m.totals();
  return {
    version: o.version,
    uptimeSeconds: Math.max(0, Math.floor(((o.now ?? Date.now()) - o.startedAt) / 1000)),
    guilds: o.stats.guilds,
    members: o.stats.users,
    shards: Math.max(1, o.shards),
    pingMs: o.stats.ping,
    commands: {
      registered: o.stats.commands,
      runs: totals.runs,
      refused: totals.refused,
      errors: totals.errors,
    },
    componentErrors: totals.componentErrors,
    perCommand: m.commands(),
  };
}

/** Prometheus text exposition (version 0.0.4) of a snapshot. */
export function prometheusText(s: MetricsSnapshot): string {
  const lines: string[] = [];
  const gauge = (name: string, help: string, value: number, type = "gauge") => {
    lines.push(`# HELP ${name} ${help}`, `# TYPE ${name} ${type}`, `${name} ${value}`);
  };
  lines.push(
    "# HELP thalor_info Thalor build information.",
    "# TYPE thalor_info gauge",
    `thalor_info{version="${s.version.replace(/[^\w.+-]/g, "")}"} 1`,
  );
  gauge("thalor_uptime_seconds", "Seconds since the process started.", s.uptimeSeconds);
  gauge("thalor_guilds", "Servers the bot is in.", s.guilds);
  gauge("thalor_members", "Members across those servers.", s.members);
  gauge("thalor_shards", "Gateway shards in this process.", s.shards);
  gauge("thalor_gateway_ping_ms", "Gateway heartbeat latency in milliseconds.", s.pingMs);
  gauge("thalor_commands_registered", "Slash commands loaded.", s.commands.registered);
  gauge("thalor_command_runs_total", "Commands run since start.", s.commands.runs, "counter");
  gauge(
    "thalor_command_refused_total",
    "Commands Discord refused (missing permission and the like).",
    s.commands.refused,
    "counter",
  );
  gauge(
    "thalor_command_errors_total",
    "Commands that failed with an unexpected error.",
    s.commands.errors,
    "counter",
  );
  gauge(
    "thalor_component_errors_total",
    "Button, menu and modal handlers that failed.",
    s.componentErrors,
    "counter",
  );
  lines.push(
    "# HELP thalor_command_runs Commands run since start, per command.",
    "# TYPE thalor_command_runs counter",
  );
  for (const c of s.perCommand)
    lines.push(`thalor_command_runs{command="${c.name.replace(/[^\w -]/g, "")}"} ${c.runs}`);
  return lines.join("\n") + "\n";
}

export function registerMetricsRoute(
  app: Express,
  o: {
    client: Client | undefined;
    stats: () => Stats;
    startedAt: number;
    version: string;
    env?: NodeJS.ProcessEnv;
  },
): void {
  const env = o.env ?? process.env;
  const raw = (env.METRICS_SECRET ?? "").trim();
  if (raw && !metricsSecret(env)) {
    logger.warn(
      `METRICS_SECRET is shorter than ${METRICS_SECRET_MIN_LENGTH} characters, so /metrics stays off.`,
    );
  }
  app.get("/metrics", (req, res, next) => {
    const secret = metricsSecret(env);
    if (!secret) return next(); // off: the normal 404 page
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Robots-Tag", "noindex");
    const provided = presentedMetricsSecret(req.headers);
    if (!provided || !constantTimeEquals(provided, secret)) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const shards =
      Number((o.client?.ws as { shards?: { size?: number } } | undefined)?.shards?.size ?? 1) || 1;
    const snap = metricsSnapshot({
      stats: o.stats(),
      shards,
      version: o.version,
      startedAt: o.startedAt,
    });
    if (req.query.format === "prometheus") {
      res.type("text/plain; version=0.0.4").send(prometheusText(snap));
      return;
    }
    res.json(snap);
  });
}
