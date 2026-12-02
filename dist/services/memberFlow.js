"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MemberFlowModel = void 0;
exports.utcDay = utcDay;
exports.recordMemberFlow = recordMemberFlow;
exports.fillDays = fillDays;
exports.memberFlowSeries = memberFlowSeries;
/**
 * Daily join and leave counts per server, for the dashboard's analytics page.
 * One small document per server per UTC day, removed after 120 days. Only
 * counts are kept: no user IDs.
 */
const mongoose_1 = __importDefault(require("mongoose"));
require("../database/querySafety");
const logger_1 = require("../utils/logger");
const MemberFlowSchema = new mongoose_1.default.Schema({
    guildId: { type: String, required: true },
    day: { type: String, required: true }, // YYYY-MM-DD (UTC)
    date: { type: Date, required: true },
    joins: { type: Number, default: 0 },
    leaves: { type: Number, default: 0 },
}, { versionKey: false });
MemberFlowSchema.index({ guildId: 1, day: 1 }, { unique: true });
MemberFlowSchema.index({ date: 1 }, { expireAfterSeconds: 120 * 86_400 });
exports.MemberFlowModel = mongoose_1.default.models.MemberFlow ?? mongoose_1.default.model("MemberFlow", MemberFlowSchema);
function utcDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}
async function recordMemberFlow(guildId, kind, nowMs = Date.now()) {
    const day = utcDay(nowMs);
    await exports.MemberFlowModel.updateOne({ guildId, day }, { $inc: { [kind === "join" ? "joins" : "leaves"]: 1 }, $setOnInsert: { date: new Date(`${day}T00:00:00Z`) } }, { upsert: true }).catch((err) => logger_1.logger.debug(`Member flow count failed for ${guildId}: ${err?.message ?? err}`));
}
/** Joins and leaves per day, oldest first, one entry per day ending today (missing days are zero). */
function fillDays(rows, days, nowMs) {
    const byDay = new Map(rows.map(r => [r.day, r]));
    const out = [];
    for (let i = days - 1; i >= 0; i--) {
        const day = utcDay(nowMs - i * 86_400_000);
        const r = byDay.get(day);
        out.push({ day, joins: Number(r?.joins ?? 0), leaves: Number(r?.leaves ?? 0) });
    }
    return out;
}
async function memberFlowSeries(guildId, days, nowMs = Date.now()) {
    const since = utcDay(nowMs - (days - 1) * 86_400_000);
    const rows = (await exports.MemberFlowModel.find({ guildId, day: { $gte: since } }).select({ day: 1, joins: 1, leaves: 1 }).lean());
    return fillDays(rows, days, nowMs);
}
