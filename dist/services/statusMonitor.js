"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StatusSampleModel = exports.HISTORY_SPAN_MS = exports.PERSIST_EVERY = exports.SAMPLE_INTERVAL_MS = void 0;
exports.bucketize = bucketize;
exports.uptimeRatio = uptimeRatio;
exports.databaseConnected = databaseConnected;
exports.databaseLatency = databaseLatency;
exports.createStatusMonitor = createStatusMonitor;
exports.statusMonitor = statusMonitor;
/**
 * Heartbeat samples behind the public status page's uptime history.
 *
 * Every minute the process notes whether the Discord gateway and the database
 * are up. Samples live in memory (8 days at one per minute is about 11,500
 * small objects) and one every five minutes is written to Mongo, where a TTL
 * index removes it after 8 days, so history survives deploys. Storage is
 * capped by design: at most 2,304 documents per process.
 */
const mongoose_1 = __importDefault(require("mongoose"));
require("../database/querySafety");
const logger_1 = require("../utils/logger");
exports.SAMPLE_INTERVAL_MS = 60_000;
exports.PERSIST_EVERY = 5;
exports.HISTORY_SPAN_MS = 8 * 86_400_000;
const StatusSampleSchema = new mongoose_1.default.Schema({
    at: { type: Date, required: true },
    gateway: { type: Boolean, required: true },
    db: { type: Boolean, required: true },
    ping: { type: Number, default: 0 },
}, { versionKey: false });
StatusSampleSchema.index({ at: 1 }, { expireAfterSeconds: 8 * 86_400 });
exports.StatusSampleModel = mongoose_1.default.models.StatusSample ?? mongoose_1.default.model("StatusSample", StatusSampleSchema);
/** Splits [now - span, now] into equal buckets and reports the share of healthy samples in each. */
function bucketize(samples, nowMs, spanMs, count) {
    const size = spanMs / count;
    const start = nowMs - spanMs;
    const buckets = Array.from({ length: count }, (_, i) => ({ start: Math.round(start + i * size), end: Math.round(start + (i + 1) * size), samples: 0, uptime: null }));
    const up = new Array(count).fill(0);
    for (const s of samples) {
        if (s.at < start || s.at > nowMs)
            continue;
        const i = Math.min(count - 1, Math.floor((s.at - start) / size));
        buckets[i].samples++;
        if (s.gateway && s.db)
            up[i]++;
    }
    for (let i = 0; i < count; i++)
        if (buckets[i].samples)
            buckets[i].uptime = up[i] / buckets[i].samples;
    return buckets;
}
/** Share of healthy samples over a whole window, or null with no samples. */
function uptimeRatio(samples, nowMs, spanMs) {
    const inWindow = samples.filter(s => s.at >= nowMs - spanMs && s.at <= nowMs);
    if (!inWindow.length)
        return null;
    return inWindow.filter(s => s.gateway && s.db).length / inWindow.length;
}
function databaseConnected() {
    return mongoose_1.default.connection?.readyState === 1;
}
/** Measures one database round trip; null when it is down or slower than 2 s. */
async function databaseLatency() {
    if (!databaseConnected() || !mongoose_1.default.connection.db)
        return null;
    const started = Date.now();
    try {
        await Promise.race([
            mongoose_1.default.connection.db.admin().ping(),
            new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), 2000)),
        ]);
        return Date.now() - started;
    }
    catch {
        return null;
    }
}
function createStatusMonitor(opts) {
    const now = () => opts.now?.() ?? Date.now();
    const samples = [];
    let ticks = 0;
    let timer = null;
    let dbLatency = null;
    const registration = { ok: null, count: 0, at: null };
    function add(sample) {
        samples.push(sample);
        const cutoff = now() - exports.HISTORY_SPAN_MS;
        while (samples.length && samples[0].at < cutoff)
            samples.shift();
    }
    async function tick() {
        const probe = opts.probe();
        dbLatency = await databaseLatency();
        const sample = { at: now(), gateway: probe.gateway, db: dbLatency !== null, ping: Math.max(0, Math.round(probe.ping)) };
        add(sample);
        if (opts.persist !== false && ticks++ % exports.PERSIST_EVERY === 0 && databaseConnected()) {
            await exports.StatusSampleModel.create({ ...sample, at: new Date(sample.at) }).catch((err) => logger_1.logger.debug(`Status sample write failed: ${err?.message ?? err}`));
        }
        return sample;
    }
    /** Loads the last 8 days from Mongo (once), then samples every minute. */
    async function start() {
        if (opts.persist !== false && databaseConnected()) {
            try {
                const docs = (await exports.StatusSampleModel.find({ at: { $gte: new Date(now() - exports.HISTORY_SPAN_MS) } }).sort({ at: 1 }).limit(3000).lean());
                for (const d of docs)
                    samples.push({ at: new Date(d.at).getTime(), gateway: d.gateway, db: d.db, ping: d.ping ?? 0 });
                samples.sort((a, b) => a.at - b.at);
            }
            catch (err) {
                logger_1.logger.debug(`Status history load failed: ${err?.message ?? err}`);
            }
        }
        if (timer)
            return;
        timer = setInterval(() => { tick().catch(() => undefined); }, exports.SAMPLE_INTERVAL_MS);
        timer.unref?.();
    }
    return {
        start,
        tick,
        add,
        stop: () => { if (timer)
            clearInterval(timer); timer = null; },
        samples: () => samples,
        lastDbLatency: () => dbLatency,
        registration: () => ({ ...registration }),
        setRegistration(ok, count) {
            registration.ok = ok;
            registration.count = count;
            registration.at = now();
        },
    };
}
let shared = null;
let sharedProbe = () => ({ gateway: false, ping: 0 });
/** The process-wide monitor. Passing a probe (the web server does) sets how the gateway is checked. */
function statusMonitor(probe) {
    if (probe)
        sharedProbe = probe;
    if (!shared)
        shared = createStatusMonitor({ probe: () => sharedProbe() });
    return shared;
}
