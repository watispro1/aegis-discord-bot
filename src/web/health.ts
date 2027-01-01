/**
 * Decides what GET /health reports. A host health check (the Docker
 * HEALTHCHECK, an uptime monitor) treats non-200 as unhealthy and may restart
 * the app, so the endpoint returns 503 only when the
 * gateway or the database has been down for a while: never during boot, and
 * not for a gateway resume that takes a few seconds.
 */

/** No 503 for this long after the process starts (login and first READY). */
export const HEALTH_STARTUP_GRACE_MS = 120_000;
/** A dependency must stay down this long before the check fails. */
export const HEALTH_DOWN_TOLERANCE_MS = 60_000;

export type HealthState = "ok" | "starting" | "degraded" | "down" | "stopping";

export interface HealthReading {
  httpStatus: 200 | 503;
  status: HealthState;
  gateway: boolean;
  database: boolean;
  /** Legacy AegisDB probe (removed in 4.9.0); only present when a caller passes one. */
  aegisDb?: boolean;
}

export interface HealthCheckOptions {
  startedAt: number;
  graceMs?: number;
  toleranceMs?: number;
}

export function createHealthCheck(o: HealthCheckOptions) {
  const graceMs = o.graceMs ?? HEALTH_STARTUP_GRACE_MS;
  const toleranceMs = o.toleranceMs ?? HEALTH_DOWN_TOLERANCE_MS;
  let downSince: number | null = null;

  return function read(
    gateway: boolean,
    database: boolean,
    arg3?: number | boolean,
    arg4?: number | boolean,
  ): HealthReading {
    let nowMs = Date.now();
    let aegisDb: boolean | undefined = undefined;

    if (typeof arg3 === "number") {
      nowMs = arg3;
      if (typeof arg4 === "boolean") aegisDb = arg4;
    } else if (typeof arg3 === "boolean") {
      aegisDb = arg3;
      if (typeof arg4 === "number") nowMs = arg4;
    }

    const base = {
      gateway,
      database,
      ...(aegisDb !== undefined ? { aegisDb } : {}),
    };

    if (gateway && database) {
      downSince = null;
      return { httpStatus: 200, status: "ok", ...base };
    }
    if (nowMs - o.startedAt < graceMs) {
      return { httpStatus: 200, status: "starting", ...base };
    }
    downSince ??= nowMs;
    if (nowMs - downSince < toleranceMs) {
      return { httpStatus: 200, status: "degraded", ...base };
    }
    return { httpStatus: 503, status: "down", ...base };
  };
}
