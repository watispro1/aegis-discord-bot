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
exports.handleEconomyRoute = handleEconomyRoute;
const ops = __importStar(require("./operations"));
const validation_1 = require("./validation");
/** Handles /api/guilds/:guildId/economy/... Returns false when the path is not an economy route. */
async function handleEconomyRoute(req, pathname, query, db, sendJson) {
    const send = (r) => (sendJson(r.status, r.body), true);
    const lb = pathname.match(/^\/api\/guilds\/([^/]+)\/economy\/leaderboard$/);
    if (lb && req.method === "GET")
        return send(ops.leaderboard(db, decodeURIComponent(lb[1]), query.get("limit")));
    const account = pathname.match(/^\/api\/guilds\/([^/]+)\/economy\/([^/]+)(\/transact)?$/);
    if (!account)
        return false;
    const guildId = decodeURIComponent(account[1]);
    const userId = decodeURIComponent(account[2]);
    if (!account[3] && req.method === "GET")
        return send(ops.getEconomy(db, guildId, userId));
    if (account[3] && req.method === "POST") {
        const body = await (0, validation_1.readJsonObject)(req);
        return send(ops.transactEconomy(db, guildId, userId, body));
    }
    return false;
}
