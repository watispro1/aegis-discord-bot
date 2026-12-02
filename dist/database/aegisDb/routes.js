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
exports.resolveCase = void 0;
exports.handleAegisDbRequest = handleAegisDbRequest;
const auth_1 = require("./auth");
const routesEconomy_1 = require("./routesEconomy");
const ops = __importStar(require("./operations"));
const validation_1 = require("./validation");
/** Re-exported for callers that used the router's helper. */
exports.resolveCase = ops.resolveCase;
function decodeParam(raw) {
    try {
        return decodeURIComponent(raw);
    }
    catch (err) {
        if (err instanceof URIError)
            throw new validation_1.HttpError(400, "invalid url encoding");
        throw err;
    }
}
function handleAegisDbRequest(req, res, db, config) {
    const rawUrl = req.url ?? "/";
    const [pathname, search] = rawUrl.split("?");
    const query = new URLSearchParams(search ?? "");
    const authorized = (0, auth_1.isAuthorized)(req.headers, config.secret, (0, auth_1.isDevEnvironment)());
    const sendJson = (status, data) => {
        if (res.headersSent)
            return;
        res.statusCode = status;
        res.setHeader("Content-Type", "application/json");
        res.setHeader("Cache-Control", "no-store");
        res.end(JSON.stringify(data));
    };
    const send = (r) => sendJson(r.status, r.body);
    if (pathname === "/health" && req.method === "GET") {
        send(ops.health(db));
        return;
    }
    // Public callers learn only that the service is up; full metrics need the secret.
    if (pathname === "/metrics" && req.method === "GET") {
        sendJson(200, authorized ? db.stats() : { healthy: true });
        return;
    }
    if (!authorized) {
        req.resume();
        sendJson(401, { error: "unauthorized" });
        return;
    }
    void (async () => {
        try {
            if (pathname === "/api/db/stats" && req.method === "GET")
                return send(ops.stats(db));
            if (pathname === "/api/db/compact" && req.method === "POST")
                return send(ops.compact(db));
            if (pathname === "/api/db/retention" && req.method === "POST")
                return send(ops.retention(db));
            const guildMatch = pathname.match(/^\/api\/guilds\/([^/]+)\//);
            if (guildMatch && !(0, validation_1.isSnowflake)(decodeParam(guildMatch[1]))) {
                sendJson(400, { error: "guild id must be a Discord snowflake" });
                return;
            }
            // Guild config: /api/guilds/:guildId/config
            const guildCfgMatch = pathname.match(/^\/api\/guilds\/([^/]+)\/config$/);
            if (guildCfgMatch) {
                const guildId = decodeParam(guildCfgMatch[1]);
                if (req.method === "GET")
                    return send(ops.getGuildConfig(db, guildId));
                if (req.method === "PUT")
                    return send(ops.putGuildConfig(db, guildId, await (0, validation_1.readJsonObject)(req)));
                if (req.method === "DELETE")
                    return send(ops.deleteGuildConfig(db, guildId));
            }
            // Everything for one server: DELETE /api/guilds/:guildId/data
            const guildDataMatch = pathname.match(/^\/api\/guilds\/([^/]+)\/data$/);
            if (guildDataMatch && req.method === "DELETE")
                return send(ops.purgeGuild(db, decodeParam(guildDataMatch[1])));
            // Cases list / create: /api/guilds/:guildId/cases
            const casesListMatch = pathname.match(/^\/api\/guilds\/([^/]+)\/cases$/);
            if (casesListMatch && req.method === "GET") {
                return send(ops.listCases(db, decodeParam(casesListMatch[1]), {
                    user_id: query.get("user_id"),
                    action: query.get("action"),
                    skip: query.get("skip"),
                    limit: query.get("limit"),
                }));
            }
            if (casesListMatch && req.method === "POST") {
                // Read the body first; the create itself is synchronous.
                const body = await (0, validation_1.readJsonObject)(req);
                return send(ops.createCase(db, decodeParam(casesListMatch[1]), body));
            }
            // Single case: GET / PATCH /api/guilds/:guildId/cases/:caseId (number or case_ref)
            const singleCaseMatch = pathname.match(/^\/api\/guilds\/([^/]+)\/cases\/([^/]+)$/);
            if (singleCaseMatch && (req.method === "GET" || req.method === "PATCH")) {
                const guildId = decodeParam(singleCaseMatch[1]);
                const caseId = decodeParam(singleCaseMatch[2]);
                if (req.method === "GET")
                    return send(ops.getCase(db, guildId, caseId));
                const body = await (0, validation_1.readJsonObject)(req);
                return send(ops.patchCase(db, guildId, caseId, body));
            }
            // Warnings: POST /api/guilds/:guildId/warnings
            const warningsPostMatch = pathname.match(/^\/api\/guilds\/([^/]+)\/warnings$/);
            if (warningsPostMatch && req.method === "POST") {
                const body = await (0, validation_1.readJsonObject)(req);
                return send(ops.createWarning(db, decodeParam(warningsPostMatch[1]), body));
            }
            if (await (0, routesEconomy_1.handleEconomyRoute)(req, pathname, query, db, sendJson))
                return;
            sendJson(404, { error: "Not found" });
        }
        catch (err) {
            if (err instanceof validation_1.HttpError) {
                if (err.status === 413)
                    res.setHeader("Connection", "close");
                sendJson(err.status, { error: err.message });
                return;
            }
            sendJson(500, { error: "internal_error" });
        }
    })();
}
