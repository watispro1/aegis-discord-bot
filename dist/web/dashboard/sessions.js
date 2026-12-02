"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoSessionStore = mongoSessionStore;
exports.memorySessionStore = memorySessionStore;
/**
 * Dashboard session storage. Production uses Mongo (DashboardSessionModel);
 * tests use the in-memory store. Callers pass the raw session ID; both stores
 * key on its SHA-256 so the raw ID is never persisted.
 */
const mongo_1 = require("../../database/mongo");
const security_1 = require("./security");
function cleanGuilds(value) {
    if (!Array.isArray(value))
        return [];
    return value.flatMap((g) => {
        if (!g || typeof g !== "object")
            return [];
        const o = g;
        if (typeof o.id !== "string" || typeof o.name !== "string")
            return [];
        return [{
                id: o.id,
                name: o.name,
                icon: typeof o.icon === "string" ? o.icon : null,
                owner: o.owner === true,
                permissions: typeof o.permissions === "string" ? o.permissions : "0",
            }];
    });
}
function mongoSessionStore() {
    return {
        async create(sessionId, data) {
            await mongo_1.DashboardSessionModel.create({ sidHash: (0, security_1.hashSessionId)(sessionId), ...data });
        },
        async get(sessionId, nowMs = Date.now()) {
            const doc = await mongo_1.DashboardSessionModel.findOne({ sidHash: (0, security_1.hashSessionId)(sessionId) }).lean();
            if (!doc)
                return null;
            const expiresAt = new Date(doc.expiresAt);
            // The TTL monitor runs about once a minute, so check expiry here too.
            if (expiresAt.getTime() <= nowMs)
                return null;
            return {
                userId: doc.userId,
                username: doc.username,
                globalName: doc.globalName ?? null,
                avatar: typeof doc.avatar === "string" ? doc.avatar : null,
                accessToken: doc.accessToken,
                tokenExpiresAt: new Date(doc.tokenExpiresAt),
                guilds: cleanGuilds(doc.guilds),
                guildsFetchedAt: new Date(doc.guildsFetchedAt ?? doc.createdAt),
                createdAt: new Date(doc.createdAt),
                expiresAt,
                lastSeenAt: new Date(doc.lastSeenAt ?? doc.createdAt),
            };
        },
        async updateGuilds(sessionId, guilds, fetchedAt) {
            await mongo_1.DashboardSessionModel.updateOne({ sidHash: (0, security_1.hashSessionId)(sessionId) }, { $set: { guilds, guildsFetchedAt: fetchedAt } });
        },
        async touch(sessionId, at) {
            await mongo_1.DashboardSessionModel.updateOne({ sidHash: (0, security_1.hashSessionId)(sessionId) }, { $set: { lastSeenAt: at } });
        },
        async destroy(sessionId) {
            await mongo_1.DashboardSessionModel.deleteOne({ sidHash: (0, security_1.hashSessionId)(sessionId) });
        },
        async destroyAllForUser(userId) {
            const r = await mongo_1.DashboardSessionModel.deleteMany({ userId: String(userId) });
            return r.deletedCount ?? 0;
        },
    };
}
function memorySessionStore() {
    const map = new Map();
    return {
        async create(sessionId, data) {
            map.set((0, security_1.hashSessionId)(sessionId), { ...data, guilds: cleanGuilds(data.guilds) });
        },
        async get(sessionId, nowMs = Date.now()) {
            const found = map.get((0, security_1.hashSessionId)(sessionId));
            if (!found || found.expiresAt.getTime() <= nowMs)
                return null;
            return { ...found };
        },
        async updateGuilds(sessionId, guilds, fetchedAt) {
            const key = (0, security_1.hashSessionId)(sessionId);
            const found = map.get(key);
            if (found)
                map.set(key, { ...found, guilds: cleanGuilds(guilds), guildsFetchedAt: fetchedAt });
        },
        async touch(sessionId, at) {
            const key = (0, security_1.hashSessionId)(sessionId);
            const found = map.get(key);
            if (found)
                map.set(key, { ...found, lastSeenAt: at });
        },
        async destroy(sessionId) {
            map.delete((0, security_1.hashSessionId)(sessionId));
        },
        async destroyAllForUser(userId) {
            let n = 0;
            for (const [key, value] of map)
                if (value.userId === userId) {
                    map.delete(key);
                    n++;
                }
            return n;
        },
        size: () => map.size,
    };
}
