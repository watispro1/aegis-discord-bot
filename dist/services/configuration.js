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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.invalidateGuildConfig = exports.updateGuildConfig = exports.getGuildConfig = exports.GUILD_CONFIG_TTL_MS = exports.mongoGuildConfigStore = void 0;
exports.legacySettingsPatch = legacySettingsPatch;
exports.disabledLegacyFeatures = disabledLegacyFeatures;
exports.createGuildConfigService = createGuildConfigService;
exports.applySetPaths = applySetPaths;
exports.defaultGuildConfig = defaultGuildConfig;
const mongo_1 = require("../database/mongo");
const ttlCache_1 = require("../utils/ttlCache");
const logger_1 = require("../utils/logger");
const rustClient_1 = require("../database/rustClient");
const aegisMirror_1 = require("./aegisMirror");
const guildConfigNormalize_1 = require("./guildConfigNormalize");
__exportStar(require("./guildConfigNormalize"), exports);
const LEGACY_TICKET_FIELDS = ["logChannelId", "autoCloseHours", "transcriptLogging"];
/** `$set` paths that carry legacy values into a guild config, skipping anything already set. */
function legacySettingsPatch(current, docs) {
    const patch = {};
    const byName = new Map(docs.map((d) => [d.pluginName, (0, guildConfigNormalize_1.asRecord)(d.config)]));
    const tickets = byName.get("tickets");
    if (tickets) {
        const have = (0, guildConfigNormalize_1.asRecord)(current?.tickets);
        for (const field of LEGACY_TICKET_FIELDS) {
            if (have[field] !== undefined || tickets[field] === undefined)
                continue;
            const value = tickets[field];
            if (field === "logChannelId" && !(value === null || (typeof value === "string" && guildConfigNormalize_1.DISCORD_ID.test(value))))
                continue;
            if (field === "autoCloseHours" && !(typeof value === "number" && Number.isFinite(value)))
                continue;
            if (field === "transcriptLogging" && typeof value !== "boolean")
                continue;
            patch[`tickets.${field}`] = value;
        }
    }
    const roles = byName.get("roles");
    if (roles && (0, guildConfigNormalize_1.asRecord)(current?.roles).maxRolesPerPanel === undefined && typeof roles.maxRolesPerPanel === "number") {
        patch["roles.maxRolesPerPanel"] = (0, guildConfigNormalize_1.normalizeMaxRolesPerPanel)(roles.maxRolesPerPanel);
    }
    return patch;
}
/** Features a guild had switched off with the removed per-feature toggle. */
function disabledLegacyFeatures(docs) {
    return docs.filter((d) => d.enabled === false).map((d) => d.pluginName).sort();
}
function stripMeta(doc) {
    if (!doc)
        return null;
    const { _id, __v, ...rest } = doc;
    return rest;
}
exports.mongoGuildConfigStore = {
    async load(guildId) {
        return stripMeta(await mongo_1.GuildConfigModel.findOne({ guildId }).lean());
    },
    async save(guildId, set) {
        return stripMeta(await mongo_1.GuildConfigModel.findOneAndUpdate({ guildId }, { $set: set }, { returnDocument: "after", upsert: true }).lean());
    },
    async loadLegacy(guildId) {
        // At most one small document per feature, so read them all in one go.
        const docs = await mongo_1.LegacyPluginSettingsModel.find({ guildId }).select("pluginName enabled config").lean();
        return docs.map((d) => ({ pluginName: String(d.pluginName), enabled: d.enabled, config: d.config }));
    },
};
/** How long a guild config stays cached. Saves through this module invalidate at once. */
exports.GUILD_CONFIG_TTL_MS = 60_000;
function createGuildConfigService(store, ttlMs = exports.GUILD_CONFIG_TTL_MS) {
    const cache = new ttlCache_1.TtlCache(ttlMs);
    /** Guilds whose legacy settings were already checked in this process. */
    const legacyChecked = new Set();
    async function loadAndMigrate(guildId) {
        let doc = await store.load(guildId);
        if (doc?.legacySettingsMigratedAt)
            legacyChecked.add(guildId);
        if (!legacyChecked.has(guildId)) {
            try {
                const legacy = await store.loadLegacy(guildId);
                const patch = legacySettingsPatch(doc, legacy);
                const disabled = disabledLegacyFeatures(legacy);
                if (disabled.length) {
                    logger_1.logger.warn(`Guild ${guildId} had these features switched off with the removed /plugins toggle; they are now always on: ${disabled.join(", ")}`);
                }
                if (doc || Object.keys(patch).length) {
                    // Read fallback first, so the guild gets its old values even if the write fails.
                    const merged = applySetPaths(doc ?? {}, patch);
                    try {
                        doc = (await store.save(guildId, { ...patch, legacySettingsMigratedAt: new Date() })) ?? merged;
                        legacyChecked.add(guildId);
                    }
                    catch (err) {
                        logger_1.logger.warn(`Could not save migrated settings for guild ${guildId}; using them unsaved for now:`, err);
                        doc = merged;
                    }
                }
                else {
                    legacyChecked.add(guildId);
                }
            }
            catch (err) {
                logger_1.logger.warn(`Could not read retired settings for guild ${guildId}:`, err);
            }
        }
        return (0, guildConfigNormalize_1.normalizeGuildConfig)(guildId, doc);
    }
    async function getGuildConfig(guildId) {
        return structuredClone(await cache.getOrLoad(guildId, () => loadAndMigrate(guildId)));
    }
    async function updateGuildConfig(guildId, update) {
        // Copy any legacy values in first, so they never overwrite this newer change later.
        if (!legacyChecked.has(guildId))
            await cache.getOrLoad(guildId, () => loadAndMigrate(guildId));
        const set = (0, guildConfigNormalize_1.guildConfigSetPaths)(update);
        cache.delete(guildId);
        if (Object.keys(set).length === 0)
            return getGuildConfig(guildId);
        const saved = await store.save(guildId, set);
        cache.delete(guildId);
        const config = (0, guildConfigNormalize_1.normalizeGuildConfig)(guildId, saved ?? applySetPaths({}, set));
        cache.set(guildId, config);
        const snapshot = structuredClone(config);
        void (0, aegisMirror_1.mirrorToAegis)({
            key: `cfg:${guildId}`,
            label: `saveGuildConfig ${guildId}`,
            // Each save is the whole config, so a newer one replaces older queued ones.
            supersedes: true,
            run: () => (0, rustClient_1.getRustClient)().saveGuildConfig(guildId, snapshot),
        });
        return structuredClone(config);
    }
    function invalidate(guildId) {
        if (guildId)
            cache.delete(guildId);
        else
            cache.clear();
    }
    return { getGuildConfig, updateGuildConfig, invalidate };
}
/** Applies dotted `$set` paths to a plain object copy (for read fallbacks and tests). */
function applySetPaths(doc, set) {
    const out = structuredClone(doc);
    for (const [path, value] of Object.entries(set)) {
        const parts = path.split(".");
        let node = out;
        for (const part of parts.slice(0, -1)) {
            node[part] = (0, guildConfigNormalize_1.asRecord)(node[part]);
            node = node[part];
        }
        node[parts[parts.length - 1]] = value;
    }
    return out;
}
const service = createGuildConfigService(exports.mongoGuildConfigStore);
exports.getGuildConfig = service.getGuildConfig;
exports.updateGuildConfig = service.updateGuildConfig;
exports.invalidateGuildConfig = service.invalidate;
/** Defaults for a guild with nothing saved. */
function defaultGuildConfig(guildId) {
    return (0, guildConfigNormalize_1.normalizeGuildConfig)(guildId);
}
