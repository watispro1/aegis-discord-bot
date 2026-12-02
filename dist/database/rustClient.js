"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.getAegisDbClient = exports.AegisDbClient = exports.AegisRustClient = void 0;
exports.getRustClient = getRustClient;
/**
 * Client for AegisDB, the bot's secondary store (MongoDB is authoritative).
 *
 * Two transports, chosen per call:
 * - In process (the normal case): when this process owns the AegisDB engine
 *   (getAegisDbEngine() !== null) and no external URL is configured, calls go
 *   straight to the same functions the REST routes use. No loopback HTTP.
 * - HTTP: only for an external AegisDB, named by `baseUrl` or AEGIS_BACKEND_URL.
 *
 * With neither, calls throw "AegisDB unavailable"; the mirror queue retries
 * and the bot keeps working on MongoDB.
 */
const aegisDb_1 = require("./aegisDb");
const ops = __importStar(require("./aegisDb/operations"));
/** Copies a value the way a JSON round trip would, so callers never share objects with the store. */
function jsonCopy(value) {
    return value === undefined ? value : JSON.parse(JSON.stringify(value));
}
class AegisRustClient {
    /** "" when no external backend is configured: in-process engine only. */
    baseUrl;
    secret;
    timeoutMs;
    constructor(config = {}) {
        this.baseUrl = (config.baseUrl ?? (0, aegisDb_1.externalBackendUrl)()).replace(/\/+$/, "");
        this.secret = config.secret ?? process.env.AEGIS_BACKEND_SECRET ?? "";
        this.timeoutMs = config.timeoutMs ?? 5000;
    }
    /** Which transport the next call uses. */
    transport() {
        if (this.baseUrl)
            return "http";
        return (0, aegisDb_1.getAegisDbEngine)() ? "in-process" : "unavailable";
    }
    /** The in-process engine to call directly, or null to use HTTP. Throws when neither exists. */
    local() {
        if (this.baseUrl)
            return null;
        const engine = (0, aegisDb_1.getAegisDbEngine)();
        if (!engine)
            throw new Error("AegisDB unavailable: in-process engine not running and AEGIS_BACKEND_URL not set");
        return engine;
    }
    /** Same contract as `request`: 404 → null, any other error status throws. */
    direct(run, engine) {
        const r = run(engine);
        if (r.status === 404)
            return null;
        if (r.status >= 400)
            throw new Error(`AegisDB ${r.status}: ${JSON.stringify(r.body)}`);
        return jsonCopy(r.body);
    }
    /** Runs `run` on the in-process engine when there is one, else sends the HTTP request. */
    async call(run, path, options = {}) {
        const engine = this.local();
        if (engine)
            return this.direct(run, engine);
        return this.request(path, options);
    }
    async request(path, options = {}) {
        const url = `${this.baseUrl}${path.startsWith("/") ? "" : "/"}${path}`;
        const headers = {
            "Content-Type": "application/json",
            ...options.headers,
        };
        if (this.secret) {
            headers["x-aegis-secret"] = this.secret;
        }
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), this.timeoutMs);
        try {
            const res = await fetch(url, {
                ...options,
                headers,
                signal: controller.signal,
            });
            if (!res.ok) {
                if (res.status === 404) {
                    return null;
                }
                const text = await res.text().catch(() => "");
                throw new Error(`AegisDB HTTP ${res.status}: ${text || res.statusText}`);
            }
            return (await res.json());
        }
        finally {
            clearTimeout(timer);
        }
    }
    /** Health probe */
    async health() {
        return this.call((db) => ops.health(db), "/health");
    }
    /** Database telemetry & collection metrics */
    async stats() {
        return this.call((db) => ops.stats(db), "/api/db/stats");
    }
    /** Trigger compaction & checkpoint */
    async compact() {
        return this.call((db) => ops.compact(db), "/api/db/compact", { method: "POST" });
    }
    /** Fetch guild config */
    async getGuildConfig(guildId) {
        return this.call((db) => ops.getGuildConfig(db, guildId), `/api/guilds/${encodeURIComponent(guildId)}/config`);
    }
    /** Save guild config */
    async saveGuildConfig(guildId, config) {
        return this.call((db) => ops.putGuildConfig(db, guildId, jsonCopy(config)), `/api/guilds/${encodeURIComponent(guildId)}/config`, {
            method: "PUT",
            body: JSON.stringify(config),
        });
    }
    /** Query moderation cases */
    async getCases(guildId, options = {}) {
        const params = new URLSearchParams();
        if (options.userId)
            params.set("user_id", options.userId);
        if (options.action)
            params.set("action", options.action);
        if (options.limit !== undefined)
            params.set("limit", String(options.limit));
        if (options.skip !== undefined)
            params.set("skip", String(options.skip));
        const qs = params.toString() ? `?${params.toString()}` : "";
        return this.call((db) => ops.listCases(db, guildId, {
            user_id: params.get("user_id"),
            action: params.get("action"),
            skip: params.get("skip"),
            limit: params.get("limit"),
        }), `/api/guilds/${encodeURIComponent(guildId)}/cases${qs}`);
    }
    /** Record a moderation case */
    async createCase(guildId, data) {
        return this.call((db) => ops.createCase(db, guildId, jsonCopy(data)), `/api/guilds/${encodeURIComponent(guildId)}/cases`, {
            method: "POST",
            body: JSON.stringify(data),
        });
    }
    /** Fetch economy account */
    async getEconomy(guildId, userId) {
        return this.call((db) => ops.getEconomy(db, guildId, userId), `/api/guilds/${encodeURIComponent(guildId)}/economy/${encodeURIComponent(userId)}`);
    }
    /** Transact economy funds atomically */
    async transactEconomy(guildId, userId, payload) {
        return this.call((db) => ops.transactEconomy(db, guildId, userId, jsonCopy(payload)), `/api/guilds/${encodeURIComponent(guildId)}/economy/${encodeURIComponent(userId)}/transact`, {
            method: "POST",
            body: JSON.stringify(payload),
        });
    }
    /** Fetch economy leaderboard */
    async getLeaderboard(guildId, limit = 10) {
        return this.call((db) => ops.leaderboard(db, guildId, String(limit)), `/api/guilds/${encodeURIComponent(guildId)}/economy/leaderboard?limit=${limit}`);
    }
    /** Create a warning record */
    async createWarning(guildId, data) {
        return this.call((db) => ops.createWarning(db, guildId, jsonCopy(data)), `/api/guilds/${encodeURIComponent(guildId)}/warnings`, {
            method: "POST",
            body: JSON.stringify(data),
        });
    }
    /** Patch a moderation case (update reason, revoke, etc.) */
    async patchCase(guildId, caseId, payload) {
        return this.call((db) => ops.patchCase(db, guildId, caseId, jsonCopy(payload)), `/api/guilds/${encodeURIComponent(guildId)}/cases/${encodeURIComponent(caseId)}`, { method: "PATCH", body: JSON.stringify(payload) });
    }
    /** Deletes every AegisDB key for one server. Null when the server answers 404 (an AegisDB too old to support it). */
    async purgeGuild(guildId) {
        return this.call((db) => ops.purgeGuild(db, guildId), `/api/guilds/${encodeURIComponent(guildId)}/data`, { method: "DELETE" });
    }
    /** Runs the AegisDB retention sweep. Null when the server answers 404. */
    async sweepRetention() {
        return this.call((db) => ops.retention(db), "/api/db/retention", { method: "POST" });
    }
    /**
     * Ping AegisDB: true if the engine (in process) or `/health` (external) answers, false otherwise. Side-effect free;
     * starting the embedded backend is main()'s job, not a health probe's.
     */
    async ping() {
        try {
            const h = await this.health();
            return h?.status === "ok";
        }
        catch {
            return false;
        }
    }
}
exports.AegisRustClient = AegisRustClient;
let defaultClient = null;
function getRustClient() {
    if (!defaultClient) {
        defaultClient = new AegisRustClient();
    }
    return defaultClient;
}
exports.AegisDbClient = AegisRustClient;
exports.getAegisDbClient = getRustClient;
