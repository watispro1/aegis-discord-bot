"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.mongoNativeStore = exports.LEFT_SERVER_NOTE = void 0;
exports.cleanRuleIds = cleanRuleIds;
exports.emptyNativeState = emptyNativeState;
exports.forgetRulesOnLeave = forgetRulesOnLeave;
exports.memoryNativeStore = memoryNativeStore;
/** Where a server's native AutoMod choices and rule IDs are kept. */
const discordAutomodModels_1 = require("../../database/discordAutomodModels");
const plan_1 = require("./plan");
const SNOWFLAKE = /^\d{17,20}$/;
const SLOT = /^[a-z]+(?:-\d)?$/;
/** Rule IDs read back from storage: only slot names Aegis uses and real snowflakes. */
function cleanRuleIds(raw) {
    if (!raw || typeof raw !== "object" || Array.isArray(raw))
        return {};
    return Object.fromEntries(Object.entries(raw)
        .filter(([slot, id]) => SLOT.test(slot) && typeof id === "string" && SNOWFLAKE.test(id)));
}
function emptyNativeState() {
    return { settings: (0, plan_1.normalizeNativeSettings)(null), ruleIds: {}, lastSyncAt: null, lastSyncBy: null, lastError: null };
}
exports.LEFT_SERVER_NOTE = "Aegis was removed from this server. Discord keeps the rules Aegis made; delete them in Server Settings → AutoMod, or run /automod discord setup after re-adding Aegis to manage them again.";
/**
 * Aegis left the server: turn native rules off and forget their IDs, so no
 * sync runs against a server Aegis is not in. Discord does not delete the
 * rules with the bot, and a bot that has left can't delete them either.
 * Servers that never used native rules get no record.
 */
async function forgetRulesOnLeave(store, guildId) {
    const state = await store.get(guildId);
    if (!state.settings.active && !Object.keys(state.ruleIds).length && !state.lastSyncAt)
        return false;
    state.settings.active = false;
    state.ruleIds = {};
    state.lastError = exports.LEFT_SERVER_NOTE;
    await store.save(guildId, state);
    return true;
}
function memoryNativeStore() {
    const rows = new Map();
    return {
        rows,
        async get(guildId) { return structuredClone(rows.get(guildId) ?? emptyNativeState()); },
        async save(guildId, state) { rows.set(guildId, structuredClone(state)); },
    };
}
exports.mongoNativeStore = {
    async get(guildId) {
        const doc = await discordAutomodModels_1.DiscordAutomodStateModel.findOne({ guildId }).lean();
        if (!doc)
            return emptyNativeState();
        return {
            settings: (0, plan_1.normalizeNativeSettings)(doc),
            ruleIds: cleanRuleIds(doc.ruleIds),
            lastSyncAt: doc.lastSyncAt instanceof Date ? doc.lastSyncAt : null,
            lastSyncBy: typeof doc.lastSyncBy === "string" ? doc.lastSyncBy : null,
            lastError: typeof doc.lastError === "string" ? doc.lastError : null,
        };
    },
    async save(guildId, state) {
        const s = state.settings;
        await discordAutomodModels_1.DiscordAutomodStateModel.updateOne({ guildId }, {
            $set: {
                active: s.active, kinds: { ...s.kinds }, presets: s.presets, customMessage: s.customMessage,
                ruleIds: cleanRuleIds(state.ruleIds), lastSyncAt: state.lastSyncAt, lastSyncBy: state.lastSyncBy,
                lastError: state.lastError ? state.lastError.slice(0, 300) : null, updatedAt: new Date(),
            },
        }, { upsert: true });
    },
};
