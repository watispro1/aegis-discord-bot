"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerStatusRoutes = registerStatusRoutes;
const statusData_1 = require("./statusData");
const statusNotices_1 = require("./statusNotices");
const badges_1 = require("./badges");
const statusMonitor_1 = require("../services/statusMonitor");
function registerStatusRoutes(app, o) {
    const { client, online } = o;
    const collectStats = (_c) => o.stats();
    const SITE_VERSION = o.version;
    const STARTED_AT = o.startedAt;
    // Heartbeat samples for the status page's uptime history (memory + capped Mongo).
    const monitor = (0, statusMonitor_1.statusMonitor)(() => ({ gateway: online(), ping: Math.max(0, Math.round(client?.ws?.ping ?? 0)) }));
    monitor.start().then(() => monitor.tick()).catch(() => undefined);
    const statusPayload = async () => {
        const stats = collectStats(client);
        return (0, statusData_1.buildStatusPayload)({
            nowMs: Date.now(),
            online: online(),
            ping: stats.ping,
            guilds: stats.guilds,
            shards: Number(client?.ws?.shards?.size ?? 1) || 1,
            memoryRss: process.memoryUsage().rss,
            version: SITE_VERSION,
            startedAt: STARTED_AT,
            commands: stats.commands,
            dbConnected: (0, statusMonitor_1.databaseConnected)(),
            dbLatency: monitor.lastDbLatency(),
            registration: monitor.registration(),
            samples: monitor.samples(),
            notices: await (0, statusNotices_1.loadNotices)().catch(() => []),
            // The second store (AegisDB) next to MongoDB; non-critical, so it never changes the overall state.
            ...(o.aegisDbHealthy ? { aegisDbHealthy: o.aegisDbHealthy() } : {}),
        });
    };
    // Public status as JSON: states, counts and times only (no hostnames, env or error text).
    app.get("/api/status", async (_req, res, next) => {
        try {
            const payload = await statusPayload();
            res.setHeader("Cache-Control", "public, max-age=15, stale-while-revalidate=30");
            res.setHeader("Access-Control-Allow-Origin", "*");
            res.setHeader("X-Robots-Tag", "noindex");
            res.json(payload);
        }
        catch (err) {
            next(err);
        }
    });
    // Embeddable SVG badges built from the same payload, cached briefly.
    (0, badges_1.registerBadgeRoutes)(app, statusPayload);
    return statusPayload;
}
