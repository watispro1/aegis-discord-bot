"use strict";
/**
 * Decides what GET /health reports. Fly's check routes traffic away from a
 * machine that answers non-200, so the endpoint returns 503 only when the
 * gateway or the database has been down for a while: never during boot, and
 * not for a gateway resume that takes a few seconds.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.HEALTH_DOWN_TOLERANCE_MS = exports.HEALTH_STARTUP_GRACE_MS = void 0;
exports.createHealthCheck = createHealthCheck;
/** No 503 for this long after the process starts (login and first READY). */
exports.HEALTH_STARTUP_GRACE_MS = 120_000;
/** A dependency must stay down this long before the check fails. */
exports.HEALTH_DOWN_TOLERANCE_MS = 60_000;
function createHealthCheck(o) {
    const graceMs = o.graceMs ?? exports.HEALTH_STARTUP_GRACE_MS;
    const toleranceMs = o.toleranceMs ?? exports.HEALTH_DOWN_TOLERANCE_MS;
    let downSince = null;
    return function read(gateway, database, arg3, arg4) {
        let nowMs = Date.now();
        let rustBackend = undefined;
        if (typeof arg3 === "number") {
            nowMs = arg3;
            if (typeof arg4 === "boolean")
                rustBackend = arg4;
        }
        else if (typeof arg3 === "boolean") {
            rustBackend = arg3;
            if (typeof arg4 === "number")
                nowMs = arg4;
        }
        const base = {
            gateway,
            database,
            ...(rustBackend !== undefined ? { rustBackend } : {}),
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
