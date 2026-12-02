"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gatewayState = gatewayState;
exports.latencyState = latencyState;
exports.databaseState = databaseState;
exports.registrationState = registrationState;
exports.pingSeries = pingSeries;
exports.historyStart = historyStart;
exports.aegisDbState = aegisDbState;
exports.overallState = overallState;
exports.buildStatusPayload = buildStatusPayload;
/**
 * The public status payload: served as /api/status and rendered by /status.
 * Pure, so every state rule is unit-tested. It carries no secrets, hostnames,
 * IPs, environment values or error messages: only states, counts and times.
 */
const statusMonitor_1 = require("../services/statusMonitor");
const statusNotices_1 = require("./statusNotices");
const HEADLINES = {
    operational: "All systems operational",
    degraded: "Some systems are degraded",
    major_outage: "Major outage",
    maintenance: "Maintenance in progress",
};
function gatewayState(online, ping) {
    if (!online)
        return { id: "gateway", name: "Bot gateway", state: "outage", detail: "Not connected to Discord" };
    if (ping <= 0)
        return { id: "gateway", name: "Bot gateway", state: "degraded", detail: "Connected, waiting for the first heartbeat" };
    return { id: "gateway", name: "Bot gateway", state: "operational", detail: "Connected to Discord" };
}
function latencyState(online, ping) {
    const base = { id: "latency", name: "Discord API latency" };
    if (!online || ping <= 0)
        return { ...base, state: "unknown", detail: "No heartbeat measured yet" };
    if (ping < 300)
        return { ...base, state: "operational", detail: `${ping} ms heartbeat round trip` };
    if (ping < 1000)
        return { ...base, state: "degraded", detail: `${ping} ms: commands may feel slow` };
    return { ...base, state: "outage", detail: `${ping} ms: Discord is struggling` };
}
function databaseState(connected, latency) {
    const base = { id: "database", name: "Database" };
    if (!connected)
        return { ...base, state: "outage", detail: "Not connected: settings and cases can't be read or saved" };
    if (latency === null)
        return { ...base, state: "degraded", detail: "Connected, but not answering quickly" };
    if (latency > 500)
        return { ...base, state: "degraded", detail: `Slow (${latency} ms)` };
    return { ...base, state: "operational", detail: `Answering in ${latency} ms` };
}
function registrationState(r) {
    const base = { id: "commands", name: "Command registration" };
    if (r.ok === null)
        return { ...base, state: "unknown", detail: "Not attempted since the last restart" };
    if (r.ok)
        return { ...base, state: "operational", detail: `${r.count} slash commands registered with Discord` };
    return { ...base, state: "degraded", detail: "The last registration failed; commands already registered keep working" };
}
/**
 * Average gateway heartbeat per bucket, using the same bucket edges as
 * bucketize(). Only samples taken while connected with a measured ping count;
 * a bucket without any is null (no data, never zero).
 */
function pingSeries(samples, nowMs, spanMs, count) {
    const size = spanMs / count;
    const start = nowMs - spanMs;
    const sum = new Array(count).fill(0);
    const n = new Array(count).fill(0);
    for (const s of samples) {
        if (s.at < start || s.at > nowMs || !s.gateway || !(s.ping > 0))
            continue;
        const i = Math.min(count - 1, Math.floor((s.at - start) / size));
        sum[i] += s.ping;
        n[i]++;
    }
    return sum.map((total, i) => (n[i] ? Math.round(total / n[i]) : null));
}
function windowOf(label, samples, nowMs, spanMs, count) {
    const pings = pingSeries(samples, nowMs, spanMs, count);
    const measured = samples.filter(s => s.at >= nowMs - spanMs && s.at <= nowMs && s.gateway && s.ping > 0);
    return {
        label,
        uptime: (0, statusMonitor_1.uptimeRatio)(samples, nowMs, spanMs),
        pingMs: measured.length ? Math.round(measured.reduce((t, s) => t + s.ping, 0) / measured.length) : null,
        buckets: (0, statusMonitor_1.bucketize)(samples, nowMs, spanMs, count).map((b, i) => ({
            start: new Date(b.start).toISOString(),
            end: new Date(b.end).toISOString(),
            uptime: b.uptime === null ? null : Math.round(b.uptime * 10000) / 10000,
            pingMs: pings[i],
        })),
    };
}
/** The oldest sample at or before now, as ISO, or null when nothing has been recorded. */
function historyStart(samples, nowMs) {
    let first = Infinity;
    for (const s of samples)
        if (s.at <= nowMs && s.at < first)
            first = s.at;
    return Number.isFinite(first) ? new Date(first).toISOString() : null;
}
function aegisDbState(healthy) {
    if (healthy)
        return { id: "aegisdb", name: "AegisDB backend", state: "operational", detail: "AegisDB (secondary store) responding normally" };
    return { id: "aegisdb", name: "AegisDB backend", state: "degraded", detail: "AegisDB (secondary store) not responding; MongoDB, the primary store, keeps serving" };
}
function overallState(components, notices, nowMs) {
    const byId = new Map(components.map(c => [c.id, c.state]));
    if (byId.get("gateway") === "outage" || byId.get("database") === "outage")
        return "major_outage";
    const open = notices.filter(n => (0, statusNotices_1.noticeOpen)(n, nowMs));
    if (open.some(n => n.kind === "incident" && n.severity === "major"))
        return "major_outage";
    // aegisdb is non-critical because MongoDB is the fallback; only core component issues degrade overall status
    const coreIssue = components.some(c => c.id !== "aegisdb" && (c.state === "outage" || c.state === "degraded"));
    if (coreIssue || open.some(n => n.kind === "incident"))
        return "degraded";
    if (open.some(n => n.kind === "maintenance" && n.startsAt.getTime() <= nowMs))
        return "maintenance";
    return "operational";
}
function buildStatusPayload(input) {
    const components = [
        gatewayState(input.online, input.ping),
        { id: "web", name: "Dashboard & website", state: "operational", detail: "Serving pages (you are reading one)" },
        databaseState(input.dbConnected, input.dbLatency),
        latencyState(input.online, input.ping),
        registrationState(input.registration),
    ];
    if (input.aegisDbHealthy !== undefined) {
        components.push(aegisDbState(input.aegisDbHealthy));
    }
    const status = overallState(components, input.notices, input.nowMs);
    return {
        status,
        headline: HEADLINES[status],
        updatedAt: new Date(input.nowMs).toISOString(),
        components,
        metrics: {
            uptimeSeconds: Math.max(0, Math.floor((input.nowMs - input.startedAt) / 1000)),
            pingMs: Math.max(0, Math.round(input.ping)),
            guilds: input.guilds,
            shards: Math.max(1, input.shards),
            memoryMb: Math.round(input.memoryRss / 1048576),
            version: input.version,
            lastDeploy: new Date(input.startedAt).toISOString(),
            commands: input.commands,
        },
        history: {
            day: windowOf("Last 24 hours", input.samples, input.nowMs, 86_400_000, 24),
            week: windowOf("Last 7 days", input.samples, input.nowMs, 7 * 86_400_000, 28),
        },
        historyStartsAt: historyStart(input.samples, input.nowMs),
        notices: input.notices.map(n => ({
            title: n.title, body: n.body, kind: n.kind, severity: n.severity,
            startsAt: n.startsAt.toISOString(), endsAt: n.endsAt?.toISOString() ?? null, resolvedAt: n.resolvedAt?.toISOString() ?? null,
            open: (0, statusNotices_1.noticeOpen)(n, input.nowMs),
        })),
    };
}
