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
// First import: loads .env (outside production) before any module reads process.env.
const env_1 = require("./config/env");
const discord_js_1 = require("discord.js");
const loader_1 = require("./commands/loader");
const registration_1 = require("./commands/registration");
const client_1 = require("./bot/client");
const schedulerRunner_1 = require("./services/schedulerRunner");
const mongo_1 = require("./database/mongo");
const aegisDb_1 = require("./database/aegisDb");
const aegisMirror_1 = require("./services/aegisMirror");
const logger_1 = require("./utils/logger");
const server_1 = require("./web/server");
const memberActivity_1 = require("./services/memberActivity");
const statusMonitor_1 = require("./services/statusMonitor");
const shutdown_1 = require("./utils/shutdown");
const giveawayService_1 = require("./services/giveawayService");
const retention_1 = require("./services/guildData/retention");
const autoSync_1 = require("./services/discordAutomod/autoSync");
const lowTrustSync_1 = require("./services/lowTrustSync");
const watchlistCache_1 = require("./services/watchlistCache");
const incidentDiscord_1 = require("./services/incidentDiscord");
const fatal_1 = require("./utils/fatal");
const aegis_1 = require("./framework/aegis");
// Set by main() once the environment has been validated.
let TOKEN = "";
let APPLICATION_ID = "";
let TEST_GUILD_ID = "";
/**
 * Register slash commands in exactly one scope.
 *
 * Discord merges global and guild-scoped commands in the client, so registering
 * the same command in both scopes makes it appear twice in the slash menu. Only
 * one scope may hold commands at a time, so we always wipe the other one.
 */
async function registerCommands() {
    const rest = new discord_js_1.REST({ version: "10" }).setToken(TOKEN);
    const commandData = (0, registration_1.commandRegistrationData)();
    const commandNames = commandData.map(c => `/${c.name}`).join(", ");
    logger_1.logger.info(`commands to register (${commandData.length}): ${commandNames}`);
    const clearGuildIds = new Set();
    if (TEST_GUILD_ID)
        clearGuildIds.add(TEST_GUILD_ID);
    (process.env.DISCORD_CLEAR_GUILD_IDS ?? "")
        .split(",")
        .map(id => id.trim())
        .filter(Boolean)
        .forEach(id => clearGuildIds.add(id));
    for (const guildId of clearGuildIds) {
        try {
            const existing = (await rest.get(discord_js_1.Routes.applicationGuildCommands(APPLICATION_ID, guildId)));
            if (Array.isArray(existing) && existing.length > 0) {
                logger_1.logger.info(`clearing ${existing.length} guild command(s) in ${guildId}`);
                await rest.put(discord_js_1.Routes.applicationGuildCommands(APPLICATION_ID, guildId), { body: [] });
            }
        }
        catch (err) {
            logger_1.logger.warn(`could not clear guild commands for ${guildId}:`, err);
        }
    }
    logger_1.logger.info(`registering ${commandData.length} commands globally`);
    await rest.put(discord_js_1.Routes.applicationCommands(APPLICATION_ID), { body: commandData });
    logger_1.logger.info(`registered ${commandData.length} global commands`);
}
async function main() {
    (0, logger_1.setupLogger)();
    // Throws one EnvValidationError listing every missing or invalid variable;
    // the catch at the bottom logs it and exits.
    const env = (0, env_1.validateEnv)();
    TOKEN = env.DISCORD_TOKEN;
    APPLICATION_ID = env.DISCORD_APPLICATION_ID;
    TEST_GUILD_ID = env.DISCORD_TEST_GUILD_ID;
    logger_1.logger.info("starting aegis");
    await (0, mongo_1.connectDatabase)();
    await (0, loader_1.loadCommands)();
    await (0, aegisDb_1.startAegisBackend)().catch((err) => logger_1.logger.error("AegisDB start error:", err));
    // Start the web server before registering commands so Fly's health check
    // passes while Discord's API is slow.
    const client = (0, client_1.createClient)();
    (0, client_1.setupEvents)(client);
    (0, server_1.startWebServer)(client);
    try {
        await registerCommands();
        (0, statusMonitor_1.statusMonitor)().setRegistration(true, loader_1.commands.size);
    }
    catch (err) {
        (0, statusMonitor_1.statusMonitor)().setRegistration(false, loader_1.commands.size);
        logger_1.logger.error("Failed to register slash commands:", err);
        // Keep booting: the commands are usually still registered from the last run.
    }
    // "ready" is deprecated in discord.js 14.22+; clientReady is the same event.
    client.once(discord_js_1.Events.ClientReady, async (c) => {
        // Clear any leftover guild commands so they never duplicate with global commands
        try {
            const rest = new discord_js_1.REST({ version: "10" }).setToken(TOKEN);
            for (const [guildId, guild] of c.guilds.cache) {
                const existing = (await rest.get(discord_js_1.Routes.applicationGuildCommands(APPLICATION_ID, guildId)).catch(() => null));
                if (Array.isArray(existing) && existing.length > 0) {
                    logger_1.logger.info(`clearing ${existing.length} duplicate guild command(s) in ${guild.name} (${guildId})`);
                    await rest.put(discord_js_1.Routes.applicationGuildCommands(APPLICATION_ID, guildId), { body: [] }).catch(() => null);
                }
            }
        }
        catch (err) {
            logger_1.logger.debug("Automatic guild commands cleanup failed:", err);
        }
        await (0, aegis_1.startFramework)(c).catch(err => logger_1.logger.error("Framework plugins failed to start:", err));
        await (0, schedulerRunner_1.initScheduler)(c).catch(err => logger_1.logger.error("Scheduler init error:", err));
        const { initGiveawayScheduler } = await Promise.resolve().then(() => __importStar(require("./commands/community/giveaway")));
        await initGiveawayScheduler(c).catch(err => logger_1.logger.error("Giveaway scheduler init error:", err));
        const { initTopGG } = await Promise.resolve().then(() => __importStar(require("./services/topgg")));
        initTopGG(c);
        const { startLowTrustSync } = await Promise.resolve().then(() => __importStar(require("./services/lowTrustSync")));
        startLowTrustSync(c);
        (0, retention_1.startRetentionSweep)(c);
        (0, autoSync_1.startNativeAutoSync)(c);
        const { announceReleaseOnReady } = await Promise.resolve().then(() => __importStar(require("./services/releaseAnnounce/discord")));
        void announceReleaseOnReady(c);
    });
    // Order matters: stop timers first so nothing new starts, disconnect from
    // Discord so no more events arrive, then flush buffered writes and close Mongo.
    const shutdown = (0, shutdown_1.createShutdown)({
        log: logger_1.logger,
        // Exit 1 when a fatal error started (or joined) the shutdown, so Fly sees a crash.
        exit: (code) => process.exit((0, fatal_1.effectiveExitCode)(code, process.exitCode)),
        steps: [
            { name: "scheduler", run: () => (0, schedulerRunner_1.shutdownScheduler)() },
            { name: "retention sweep", run: () => (0, retention_1.stopRetentionSweep)() },
            { name: "framework plugins", run: () => aegis_1.aegisFramework.unload() },
            { name: "giveaway timers", run: () => (0, giveawayService_1.shutdownGiveawayTimers)() },
            { name: "low-trust sync", run: () => (0, lowTrustSync_1.stopLowTrustSync)() },
            { name: "watchlist sync", run: () => (0, watchlistCache_1.stopWatchlistSync)() },
            { name: "incident timers", run: () => (0, incidentDiscord_1.stopIncidentService)() },
            { name: "activity timer", run: () => (0, memberActivity_1.stopMemberActivity)() },
            { name: "discord client", run: () => client.destroy() },
            { name: "activity flush", run: () => (0, memberActivity_1.flushMemberActivity)() },
            { name: "database", run: () => (0, mongo_1.closeDatabase)() },
            // One last retry of queued AegisDB mirror writes before the engine closes,
            // bounded so a down backend cannot eat the whole shutdown deadline and
            // keep the engine below from closing its WAL cleanly.
            { name: "aegis-db mirror", run: () => (0, aegisMirror_1.drainMirrorQueue)({ force: true, budgetMs: 3_000 }) },
            { name: "aegis-db", run: () => (0, aegisDb_1.stopAegisBackend)() },
        ],
    });
    process.on("SIGINT", () => { void shutdown("SIGINT"); });
    process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
    // Log, mark the exit as a failure and shut down cleanly; Fly restarts the machine.
    const onFatal = (0, fatal_1.createFatalHandler)({ shutdown, log: logger_1.logger });
    process.on("uncaughtException", err => onFatal("uncaughtException", err));
    process.on("unhandledRejection", err => onFatal("unhandledRejection", err));
    await client.login(TOKEN);
}
main().catch(err => {
    if (err instanceof env_1.EnvValidationError)
        logger_1.logger.error(err.message);
    else
        logger_1.logger.error("Fatal startup error:", err);
    process.exit(1);
});
