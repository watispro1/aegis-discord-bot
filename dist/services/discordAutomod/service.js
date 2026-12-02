"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COOLDOWN_MS = void 0;
exports.resetNativeCooldowns = resetNativeCooldowns;
exports.runNative = runNative;
exports.liveNativeDeps = liveNativeDeps;
exports.runNativeForGuild = runNativeForGuild;
const automod_1 = require("../automod");
const logging_1 = require("../logging");
const logger_1 = require("../../utils/logger");
const plan_1 = require("./plan");
const sync_1 = require("./sync");
const discordApi_1 = require("./discordApi");
const store_1 = require("./store");
exports.COOLDOWN_MS = 15_000;
const running = new Set();
const lastRun = new Map();
/** Forget cooldowns (tests). */
function resetNativeCooldowns() {
    running.clear();
    lastRun.clear();
}
const OP_VERB = { setup: "set up", sync: "synced", remove: "removed" };
async function runNative(deps, req) {
    if (!deps.canManageGuild)
        return { ok: false, refused: "missing_permission", message: discordApi_1.MANAGE_SERVER_HELP };
    const now = deps.now?.() ?? Date.now();
    const last = lastRun.get(deps.guildId) ?? 0;
    if (running.has(deps.guildId) || now - last < exports.COOLDOWN_MS) {
        const wait = Math.max(1, Math.ceil((exports.COOLDOWN_MS - (now - last)) / 1000));
        return { ok: false, refused: "busy", message: `Discord AutoMod rules were just changed for this server. Try again in ${wait} seconds.` };
    }
    running.add(deps.guildId);
    try {
        const state = await deps.store.get(deps.guildId);
        if (req.op === "sync" && !state.settings.active) {
            return { ok: false, refused: "not_set_up", message: "Discord AutoMod isn't set up for this server yet. Run `/automod discord setup` first." };
        }
        lastRun.set(deps.guildId, now);
        const reason = `Aegis: Discord AutoMod ${OP_VERB[req.op]} by ${req.actor.name} (${req.actor.id}) via ${req.source}`;
        let result;
        if (req.op === "remove") {
            result = await (0, sync_1.removeOwned)(deps.api, deps.botId, state.ruleIds, reason);
            if (!result.failure)
                state.settings.active = false;
        }
        else {
            if (req.op === "setup") {
                state.settings.active = true;
                state.settings.kinds = { ...(state.settings.kinds ?? plan_1.RECOMMENDED_KINDS), ...(req.kinds ?? {}) };
                if (!state.settings.presets.length)
                    state.settings.presets = [...plan_1.DEFAULT_PRESETS];
                if (req.customMessage !== undefined)
                    state.settings.customMessage = req.customMessage?.trim().slice(0, plan_1.LIMITS.customMessage) || null;
            }
            const plan = (0, plan_1.buildNativePlan)(await deps.automod(), state.settings, await deps.facts());
            result = await (0, sync_1.applyPlan)(deps.api, plan, deps.botId, state.ruleIds, reason);
        }
        state.ruleIds = result.ruleIds;
        state.lastSyncAt = new Date(now);
        state.lastSyncBy = req.actor.id;
        state.lastError = result.failure?.message ?? null;
        await deps.store.save(deps.guildId, state);
        await deps.log?.(`Discord AutoMod ${OP_VERB[req.op]}`, [
            `**By:** ${req.actor.name} (<@${req.actor.id}>) via ${req.source}`,
            `**Rules:** ${result.created} created · ${result.updated} updated · ${result.deleted} removed · ${result.unchanged} unchanged`,
            ...(result.failure ? [`**Stopped:** ${result.failure.message}`] : []),
        ]).catch(() => undefined);
        if (result.failure?.kind === "missing_permission")
            return { ok: false, refused: "missing_permission", message: result.failure.message, result };
        return { ok: !result.failure, result, message: result.failure?.message };
    }
    finally {
        running.delete(deps.guildId);
    }
}
/** NativeDeps for a live server. */
function liveNativeDeps(client, guild) {
    return {
        guildId: guild.id,
        botId: client.user?.id ?? "",
        canManageGuild: (0, discordApi_1.botCanManageGuild)(guild),
        api: (0, discordApi_1.discordRulesApi)(client, guild.id),
        store: store_1.mongoNativeStore,
        automod: () => (0, automod_1.getAutomodConfig)(guild.id),
        facts: () => (0, discordApi_1.guildFacts)(guild),
        log: async (title, lines) => {
            await (0, logging_1.sendGuildLog)(client, guild.id, { title, color: 0x5865F2, description: lines.join("\n") }, "modActions");
        },
    };
}
async function runNativeForGuild(client, guild, req) {
    try {
        return await runNative(liveNativeDeps(client, guild), req);
    }
    catch (err) {
        logger_1.logger.error(`Discord AutoMod ${req.op} failed in guild ${guild.id}`, err);
        return { ok: false, message: "Couldn't reach Discord or the database just now. Nothing more was changed; try again in a minute." };
    }
}
