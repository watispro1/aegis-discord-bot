"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MAX_ATTEMPTS = exports.DEBOUNCE_MS = void 0;
exports.createAutoSyncer = createAutoSyncer;
exports.startNativeAutoSync = startNativeAutoSync;
exports.cancelNativeAutoSync = cancelNativeAutoSync;
/**
 * Keeps a server's Discord AutoMod rules in step with its Aegis automod
 * settings. Every save (slash command, dashboard, preset, settings import)
 * goes through updateAutomodConfig, which tells this module; a sync then runs
 * once the edits stop for DEBOUNCE_MS, and only in servers that turned the
 * native rules on. A run that hits the service's cooldown is tried again a
 * few times, then left for the next change or a manual /automod discord sync.
 * When Aegis leaves a server its stored rule IDs are dropped (see below).
 */
const discord_js_1 = require("discord.js");
const automod_1 = require("../automod");
const logger_1 = require("../../utils/logger");
const service_1 = require("./service");
const store_1 = require("./store");
exports.DEBOUNCE_MS = 10_000;
exports.MAX_ATTEMPTS = 3;
function createAutoSyncer(deps) {
    const timers = new Map();
    const setTimer = deps.setTimer ?? ((fn, ms) => {
        const t = setTimeout(fn, ms);
        t.unref?.();
        return t;
    });
    const clearTimer = deps.clearTimer ?? (h => clearTimeout(h));
    const queue = (guildId, attempt, delay) => {
        const old = timers.get(guildId);
        if (old !== undefined)
            clearTimer(old);
        timers.set(guildId, setTimer(() => {
            timers.delete(guildId);
            void fire(guildId, attempt);
        }, delay));
    };
    async function fire(guildId, attempt) {
        try {
            const state = await deps.store.get(guildId);
            if (!state.settings.active)
                return;
            const outcome = await deps.run(guildId, { op: "sync", actor: deps.actor(), source: "auto" });
            if (outcome?.refused === "busy" && attempt < exports.MAX_ATTEMPTS && !timers.has(guildId)) {
                queue(guildId, attempt + 1, exports.DEBOUNCE_MS);
            }
            else if (outcome && !outcome.ok && outcome.refused !== "busy") {
                logger_1.logger.info(`Automatic Discord AutoMod sync in ${guildId} did not finish: ${outcome.message ?? "unknown reason"}`);
            }
        }
        catch (err) {
            logger_1.logger.warn(`Automatic Discord AutoMod sync failed in ${guildId}:`, err);
        }
    }
    return {
        schedule: guildId => queue(guildId, 1, exports.DEBOUNCE_MS),
        cancel(guildId) {
            const t = timers.get(guildId);
            if (t !== undefined)
                clearTimer(t);
            timers.delete(guildId);
        },
        pending: () => [...timers.keys()],
    };
}
let live = null;
/** Wire automatic syncs to the live client. Called once at startup. */
function startNativeAutoSync(client) {
    if (live)
        return live;
    live = createAutoSyncer({
        store: store_1.mongoNativeStore,
        run: async (guildId, req) => {
            const guild = client.guilds.cache.get(guildId);
            return guild ? (0, service_1.runNativeForGuild)(client, guild, req) : null;
        },
        actor: () => ({ id: client.user?.id ?? "0", name: "Aegis (automod settings changed)" }),
    });
    const syncer = live;
    (0, automod_1.onAutomodConfigSaved)(guildId => syncer.schedule(guildId));
    // Discord keeps the rules Aegis made after Aegis is removed, and a bot that
    // has left can't delete them. Stop syncing and drop the stored rule IDs now;
    // the rest of the record goes with the server's data after the grace period.
    client.on(discord_js_1.Events.GuildDelete, guild => {
        if (!guild.available)
            return;
        syncer.cancel(guild.id);
        (0, store_1.forgetRulesOnLeave)(store_1.mongoNativeStore, guild.id)
            .catch(err => logger_1.logger.warn(`Could not clear Discord AutoMod state for ${guild.id}:`, err));
    });
    return syncer;
}
/** Drop a pending automatic sync for a server Aegis left. */
function cancelNativeAutoSync(guildId) {
    live?.cancel(guildId);
}
