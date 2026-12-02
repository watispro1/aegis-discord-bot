"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.IncidentModel = void 0;
exports.mongoIncidentStore = mongoIncidentStore;
exports.memoryIncidentStore = memoryIncidentStore;
/**
 * Where incidents are kept: Mongo in production, memory in tests. One
 * document per incident holds its options, every change it made (so ending it
 * restores the exact prior state, even after a restart), its counters and a
 * capped timeline. A partial unique index allows only one active incident per
 * server, which makes starting one concurrency-safe across processes.
 */
const mongoose_1 = __importDefault(require("mongoose"));
require("../database/querySafety");
const node_crypto_1 = require("node:crypto");
const incidentLogic_1 = require("./incidentLogic");
/* Mongo */
const IncidentSchema = new mongoose_1.default.Schema({
    _id: { type: String, required: true },
    guildId: { type: String, required: true },
    status: { type: String, enum: ["active", "ending", "ended"], required: true },
    trigger: { type: String, required: true },
    reason: { type: String, default: "", maxlength: 512 },
    startedBy: { id: String, tag: String },
    startedAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    endedBy: { type: mongoose_1.default.Schema.Types.Mixed, default: null },
    endReason: { type: String, default: null },
    options: { type: mongoose_1.default.Schema.Types.Mixed, required: true },
    changes: { type: mongoose_1.default.Schema.Types.Mixed, default: [] },
    invitesPaused: { type: Boolean, default: false },
    timeline: { type: mongoose_1.default.Schema.Types.Mixed, default: [] },
    counts: { joins: { type: Number, default: 0 }, gated: { type: Number, default: 0 }, cases: { type: Number, default: 0 }, deleted: { type: Number, default: 0 } },
    caseIds: { type: [String], default: [] },
    endingSince: { type: Date, default: null },
    timelineTruncated: { type: Boolean, default: false },
}, { minimize: false, versionKey: false });
// One active (or ending) incident per server.
IncidentSchema.index({ guildId: 1 }, { unique: true, partialFilterExpression: { status: { $in: ["active", "ending"] } }, name: "one_open_incident_per_guild" });
IncidentSchema.index({ guildId: 1, startedAt: -1 });
IncidentSchema.index({ status: 1, endsAt: 1 });
// Reports are kept for 90 days after the incident ends (TTL ignores the null of open incidents).
IncidentSchema.index({ endedAt: 1 }, { expireAfterSeconds: 90 * 86_400 });
exports.IncidentModel = mongoose_1.default.models.Incident ?? mongoose_1.default.model("Incident", IncidentSchema);
function fromDoc(d) {
    if (!d)
        return null;
    const { _id, ...rest } = d;
    return { ...rest, id: String(_id), timeline: rest.timeline ?? [], caseIds: rest.caseIds ?? [] };
}
function isDuplicateKey(err) {
    return Boolean(err && typeof err === "object" && err.code === 11000);
}
function incPaths(inc = {}) {
    return Object.fromEntries(Object.entries(inc).filter(([, v]) => typeof v === "number" && v !== 0).map(([k, v]) => [`counts.${k}`, v]));
}
function mongoIncidentStore() {
    const lean = (q) => q.lean();
    return {
        async createActive(input) {
            try {
                const doc = await exports.IncidentModel.create({ _id: (0, node_crypto_1.randomUUID)(), ...input, status: "active", counts: { joins: 0, gated: 0, cases: 0, deleted: 0 } });
                return fromDoc(doc.toObject());
            }
            catch (err) {
                if (isDuplicateKey(err))
                    return null;
                throw err;
            }
        },
        async getActive(guildId) {
            return fromDoc(await lean(exports.IncidentModel.findOne({ guildId, status: { $in: ["active", "ending"] } })));
        },
        async get(guildId, id) {
            if (typeof id !== "string" || !/^[0-9a-f-]{36}$/.test(id))
                return null;
            return fromDoc(await lean(exports.IncidentModel.findOne({ _id: id, guildId })));
        },
        async list(guildId, limit) {
            const docs = (await exports.IncidentModel.find({ guildId }).sort({ startedAt: -1 }).limit(limit).select({ timeline: 0 }).lean());
            return docs.map(d => fromDoc(d));
        },
        async saveChanges(id, changes, invitesPaused) {
            await exports.IncidentModel.updateOne({ _id: id }, { $set: { changes, invitesPaused } });
        },
        async appendEvent(guildId, event, inc, caseId) {
            const filter = { guildId, status: "active" };
            const counters = incPaths(inc);
            const always = event.kind === "start" || event.kind === "end";
            const capped = await exports.IncidentModel.updateOne(always ? filter : { ...filter, [`timeline.${incidentLogic_1.INCIDENT_TIMELINE_MAX - 1}`]: { $exists: false } }, { $push: { timeline: event }, ...(Object.keys(counters).length ? { $inc: counters } : {}), ...(caseId ? { $addToSet: { caseIds: caseId } } : {}) });
            if (capped.matchedCount > 0)
                return true;
            // Timeline full: still count it.
            const res = await exports.IncidentModel.updateOne(filter, { ...(Object.keys(counters).length ? { $inc: counters } : {}), ...(caseId ? { $addToSet: { caseIds: caseId } } : {}), $set: { timelineTruncated: true } });
            return res.matchedCount > 0;
        },
        async claimEnd(id, now) {
            const stale = new Date(now.getTime() - 5 * 60_000);
            return fromDoc(await lean(exports.IncidentModel.findOneAndUpdate({ _id: id, $or: [{ status: "active" }, { status: "ending", endingSince: { $lte: stale } }] }, { $set: { status: "ending", endingSince: now } }, { returnDocument: "after" })));
        },
        async finish(id, patch) {
            return fromDoc(await lean(exports.IncidentModel.findOneAndUpdate({ _id: id, status: "ending" }, { $set: { status: "ended", endedAt: patch.endedAt, endedBy: patch.endedBy, endReason: patch.endReason, endingSince: null }, $push: { timeline: patch.event } }, { returnDocument: "after" })));
        },
        async listDue(now) {
            const docs = (await exports.IncidentModel.find({ $or: [
                    { status: "active", endsAt: { $lte: now } },
                    { status: "ending", endingSince: { $lte: new Date(now.getTime() - 5 * 60_000) } },
                ] }).limit(50).lean());
            return docs.map(d => fromDoc(d));
        },
        async listActive() {
            const docs = (await exports.IncidentModel.find({ status: "active" }).select({ timeline: 0 }).limit(1000).lean());
            return docs.map(d => fromDoc(d));
        },
    };
}
/* Memory (tests) */
function memoryIncidentStore() {
    const rows = new Map();
    const copy = (r) => (r ? structuredClone(r) : null);
    const open = (guildId) => [...rows.values()].find(r => r.guildId === guildId && r.status !== "ended");
    return {
        async createActive(input) {
            if (open(input.guildId))
                return null;
            const rec = {
                ...structuredClone(input), id: (0, node_crypto_1.randomUUID)(), status: "active", endedAt: null, endedBy: null, endReason: null,
                changes: [], invitesPaused: false, counts: { joins: 0, gated: 0, cases: 0, deleted: 0 }, caseIds: [], endingSince: null,
            };
            rows.set(rec.id, rec);
            return copy(rec);
        },
        async getActive(guildId) { return copy(open(guildId)); },
        async get(guildId, id) { const r = rows.get(id); return r && r.guildId === guildId ? copy(r) : null; },
        async list(guildId, limit) {
            return [...rows.values()].filter(r => r.guildId === guildId).sort((a, b) => b.startedAt.getTime() - a.startedAt.getTime()).slice(0, limit).map(r => copy(r));
        },
        async saveChanges(id, changes, invitesPaused) {
            const r = rows.get(id);
            if (r) {
                r.changes = structuredClone(changes);
                r.invitesPaused = invitesPaused;
            }
        },
        async appendEvent(guildId, event, inc = {}, caseId) {
            const r = [...rows.values()].find(x => x.guildId === guildId && x.status === "active");
            if (!r)
                return false;
            if (event.kind === "start" || event.kind === "end" || r.timeline.length < incidentLogic_1.INCIDENT_TIMELINE_MAX)
                r.timeline.push(structuredClone(event));
            else
                r.timelineTruncated = true;
            for (const [k, v] of Object.entries(inc))
                r.counts[k] += v ?? 0;
            if (caseId && !r.caseIds.includes(caseId))
                r.caseIds.push(caseId);
            return true;
        },
        async claimEnd(id, now) {
            const r = rows.get(id);
            const stale = r?.status === "ending" && r.endingSince !== null && r.endingSince.getTime() <= now.getTime() - 5 * 60_000;
            if (!r || (r.status !== "active" && !stale))
                return null;
            r.status = "ending";
            r.endingSince = now;
            return copy(r);
        },
        async finish(id, patch) {
            const r = rows.get(id);
            if (!r || r.status !== "ending")
                return null;
            Object.assign(r, { status: "ended", endedAt: patch.endedAt, endedBy: patch.endedBy, endReason: patch.endReason, endingSince: null });
            r.timeline.push(structuredClone(patch.event));
            return copy(r);
        },
        async listDue(now) {
            return [...rows.values()].filter(r => (r.status === "active" && r.endsAt <= now) ||
                (r.status === "ending" && r.endingSince !== null && r.endingSince.getTime() <= now.getTime() - 5 * 60_000)).map(r => copy(r));
        },
        async listActive() { return [...rows.values()].filter(r => r.status === "active").map(r => copy(r)); },
        all: () => [...rows.values()].map(r => copy(r)),
    };
}
