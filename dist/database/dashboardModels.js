"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DashboardAuditModel = exports.DashboardRateLimitModel = exports.DashboardSessionModel = void 0;
/** Web dashboard collections: sessions, rate-limit buckets and the audit log. Split out of mongo.ts. */
const mongoose_1 = __importDefault(require("mongoose"));
require("./querySafety");
// Web dashboard sessions
/**
 * One signed-in dashboard browser. The cookie holds a signed random ID; only its
 * SHA-256 is stored here. The Discord access token never leaves the server.
 * Documents are removed by the TTL index once `expiresAt` passes (7 days).
 */
const DashboardSessionSchema = new mongoose_1.default.Schema({
    sidHash: { type: String, required: true, unique: true },
    userId: { type: String, required: true },
    username: { type: String, required: true },
    globalName: { type: String, default: null },
    avatar: { type: String, default: null },
    accessToken: { type: String, required: true },
    tokenExpiresAt: { type: Date, required: true },
    // Guilds from GET /users/@me/guilds at login or the last refresh: { id, name, icon, owner, permissions }.
    guilds: { type: mongoose_1.default.Schema.Types.Mixed, default: [] },
    guildsFetchedAt: { type: Date, default: Date.now },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true },
    lastSeenAt: { type: Date, default: null },
}, { minimize: false });
DashboardSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
DashboardSessionSchema.index({ userId: 1 });
exports.DashboardSessionModel = mongoose_1.default.model("DashboardSession", DashboardSessionSchema);
/**
 * Dashboard rate-limit counters, one document per client, bucket and fixed
 * one-minute window. Shared by every process, so limits hold across restarts
 * and machines. The TTL index removes a window shortly after it ends.
 * `key` is a SHA-256 of the client address, never the address itself.
 */
const DashboardRateLimitSchema = new mongoose_1.default.Schema({
    _id: { type: String }, // `${bucket}:${keyHash}:${windowStart}`
    count: { type: Number, default: 0 },
    expiresAt: { type: Date, required: true },
}, { versionKey: false });
DashboardRateLimitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
exports.DashboardRateLimitModel = mongoose_1.default.model("DashboardRateLimit", DashboardRateLimitSchema);
/**
 * What was changed through the web dashboard, per server: who, what and when.
 * Shown on the dashboard's Activity page; kept for 180 days.
 */
const DashboardAuditSchema = new mongoose_1.default.Schema({
    guildId: { type: String, required: true },
    userId: { type: String, required: true },
    username: { type: String, required: true },
    action: { type: String, required: true }, // e.g. "settings.automod", "case.revoke", "appeal.approve"
    target: { type: String, default: null }, // case ID, appeal code, channel ID…
    summary: { type: String, default: "" },
    createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
DashboardAuditSchema.index({ guildId: 1, createdAt: -1 });
DashboardAuditSchema.index({ guildId: 1, action: 1, createdAt: -1 });
DashboardAuditSchema.index({ guildId: 1, userId: 1, createdAt: -1 });
DashboardAuditSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });
exports.DashboardAuditModel = mongoose_1.default.model("DashboardAudit", DashboardAuditSchema);
