"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.outcomeLines = outcomeLines;
exports.liveDiscordAutomod = liveDiscordAutomod;
const discordApi_1 = require("../../services/discordAutomod/discordApi");
const plan_1 = require("../../services/discordAutomod/plan");
const service_1 = require("../../services/discordAutomod/service");
const store_1 = require("../../services/discordAutomod/store");
/** The lines shown under the card after a button press. Pure. */
function outcomeLines(outcome, op) {
    if (!outcome.result)
        return [outcome.message ?? "Nothing was changed."];
    const r = outcome.result;
    const done = op === "remove" ? "Removed Aegis's Discord AutoMod rules." : op === "setup" ? "Discord AutoMod is set up." : "Discord AutoMod rules synced.";
    return [
        outcome.ok ? done : `Stopped part way: ${outcome.message ?? "Discord refused a change."}`,
        `Created ${r.created}, updated ${r.updated}, removed ${r.deleted}, unchanged ${r.unchanged}.`,
        ...r.notes.slice(0, 6),
    ];
}
function liveDiscordAutomod(client) {
    return {
        async card(guildId) {
            const guild = client.guilds.cache.get(guildId);
            if (!guild)
                return null;
            const state = await store_1.mongoNativeStore.get(guildId);
            return {
                botCanManage: (0, discordApi_1.botCanManageGuild)(guild),
                active: state.settings.active,
                ruleCount: Object.keys(state.ruleIds).length,
                kinds: plan_1.NATIVE_KINDS.filter(k => state.settings.kinds[k]).map(k => plan_1.KIND_LABELS[k]),
                lastSyncAt: state.lastSyncAt,
                lastError: state.lastError,
            };
        },
        async run(guildId, op, actor) {
            const guild = client.guilds.cache.get(guildId);
            if (!guild)
                return { ok: false, message: "Aegis is not in this server." };
            return (0, service_1.runNativeForGuild)(client, guild, { op, actor, source: "dashboard" });
        },
    };
}
