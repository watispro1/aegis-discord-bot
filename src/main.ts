// First import: loads .env (outside production) before any module reads process.env.
import { validateEnv, envWarnings, EnvValidationError } from "./config/env";
import { safeListener } from "./utils/safeListener";
import { Events, REST, Routes, Sweepers } from "discord.js";
import { loadCommands, commands } from "./commands/loader";
import { commandRegistrationData } from "./commands/registration";
import { createClient, setupEvents } from "./bot/client";
import { sweepableUser } from "./bot/cacheOptions";
import { initScheduler, shutdownScheduler } from "./services/schedulerRunner";
import { connectDatabase, closeDatabase } from "./database/mongo";
import { aegisDbEnabled, startAegisBackend, stopAegisBackend } from "./database/aegisDb";
import { drainMirrorQueue } from "./services/aegisMirror";
import { logger, setupLogger } from "./utils/logger";
import { startWebServer } from "./web/server";
import { flushMemberActivity, stopMemberActivity } from "./services/memberActivity";
import { statusMonitor } from "./services/statusMonitor";
import { createShutdown } from "./utils/shutdown";
import { shutdownGiveawayTimers } from "./services/giveawayService";
import { startRetentionSweep, stopRetentionSweep } from "./services/guildData/retention";
import { startNativeAutoSync, stopNativeAutoSync } from "./services/discordAutomod/autoSync";
import { stopLowTrustSync } from "./services/lowTrustSync";
import { stopWatchlistSync } from "./services/watchlistCache";
import { stopIncidentService } from "./services/incidentDiscord";
import { createFatalHandler, effectiveExitCode } from "./utils/fatal";
import { aegisFramework, startFramework } from "./framework/aegis";
import { VERSION } from "./version";
import { webCheckoutEnabled } from "./config/stripe";
import { discordPremiumOffer } from "./config/discordSku";
import { commandRegistrationHint, discordLoginHint, formatStartupSummary } from "./utils/startupHints";
import { createMemoryGuard, heapLimitWarning, memoryLimitBytes } from "./utils/memoryGuard";
import { clearTrustCache } from "./services/trustService";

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
async function registerCommands(): Promise<void> {
  const rest = new REST({ version: "10" }).setToken(TOKEN);
  const commandData = commandRegistrationData();
  const commandNames = commandData.map(c => `/${c.name}`).join(", ");

  logger.info(`commands to register (${commandData.length}): ${commandNames}`);

  const clearGuildIds = new Set<string>();
  if (TEST_GUILD_ID) clearGuildIds.add(TEST_GUILD_ID);
  (process.env.DISCORD_CLEAR_GUILD_IDS ?? "")
    .split(",")
    .map(id => id.trim())
    .filter(Boolean)
    .forEach(id => clearGuildIds.add(id));

  for (const guildId of clearGuildIds) {
    try {
      const existing = (await rest.get(
        Routes.applicationGuildCommands(APPLICATION_ID, guildId)
      )) as unknown[];
      if (Array.isArray(existing) && existing.length > 0) {
        logger.info(`clearing ${existing.length} guild command(s) in ${guildId}`);
        await rest.put(Routes.applicationGuildCommands(APPLICATION_ID, guildId), { body: [] });
      }
    } catch (err) {
      logger.warn(`could not clear guild commands for ${guildId}:`, err);
    }
  }

  logger.info(`registering ${commandData.length} commands globally`);
  await rest.put(Routes.applicationCommands(APPLICATION_ID), { body: commandData });
  logger.info(`registered ${commandData.length} global commands`);
}

async function main(): Promise<void> {
  setupLogger();
  // Throws one EnvValidationError listing every missing or invalid variable;
  // the catch at the bottom logs it and exits.
  const env = validateEnv();
  TOKEN = env.DISCORD_TOKEN;
  APPLICATION_ID = env.DISCORD_APPLICATION_ID;
  TEST_GUILD_ID = env.DISCORD_TEST_GUILD_ID;

  logger.info(formatStartupSummary({
    version: VERSION,
    node: process.version,
    mode: env.BOT_ENV,
    dashboard: env.dashboardEnabled,
    aegisDb: aegisDbEnabled(),
    webCheckout: webCheckoutEnabled(),
    discordPremium: discordPremiumOffer() !== null,
  }));
  for (const warning of envWarnings()) logger.warn(`Config: ${warning}`);

  await connectDatabase();

  await loadCommands();

  // The AegisDB mirror runs only with AEGIS_DB_ENABLED=true (off by default; MongoDB stays authoritative).
  if (aegisDbEnabled()) {
    await startAegisBackend().catch((err) => logger.error("AegisDB did not start; continuing on MongoDB only (mirror writes are retried, then dropped):", err));
  }
  else logger.info("AegisDB mirror off (the default; set AEGIS_DB_ENABLED=true to turn it on); MongoDB only.");

  // Start the web server before registering commands so Fly's health check
  // passes while Discord's API is slow.
  const client = createClient();
  setupEvents(client);
  const web = startWebServer(client);

  // 256 MB hosts: trim rebuildable caches before the host's memory limit kills the process.
  const memoryLimit = memoryLimitBytes();
  const heapWarning = heapLimitWarning(memoryLimit);
  if (heapWarning) logger.warn(heapWarning);
  const memoryGuard = createMemoryGuard({
    limitBytes: memoryLimit,
    log: logger,
    trims: [
      { name: "cached messages", run: () => { const f = Sweepers.outdatedMessageSweepFilter(60)(); if (f) client.sweepers.sweepMessages(f); } },
      { name: "trust scores", run: () => clearTrustCache() },
      { name: "cached users", run: () => { client.sweepers.sweepUsers((user) => sweepableUser(user)); } },
    ],
  });
  memoryGuard.start();

  try {
    await registerCommands();
    statusMonitor().setRegistration(true, commands.size);
  } catch (err) {
    statusMonitor().setRegistration(false, commands.size);
    const hint = commandRegistrationHint(err);
    logger.error(`Failed to register slash commands${hint ? ` (${hint})` : ""}:`, err);
    // Keep booting: the commands are usually still registered from the last run.
  }

  // "ready" is deprecated in discord.js 14.22+; clientReady is the same event.
  client.once(Events.ClientReady, safeListener("clientReady (startup)", async (c) => {
    // Clear leftover guild commands so they never duplicate with global commands.
    // Only for the guilds in DISCORD_CLEAR_GUILD_IDS (none when unset): one REST call per guild does not scale.
    const clearOnReady = new Set((process.env.DISCORD_CLEAR_GUILD_IDS ?? "").split(",").map(id => id.trim()).filter(Boolean));
    if (clearOnReady.size > 0) try {
      const rest = new REST({ version: "10" }).setToken(TOKEN);
      for (const [guildId, guild] of c.guilds.cache) {
        if (!clearOnReady.has(guildId)) continue;
        const existing = (await rest.get(Routes.applicationGuildCommands(APPLICATION_ID, guildId)).catch(() => null)) as unknown[];
        if (Array.isArray(existing) && existing.length > 0) {
          logger.info(`clearing ${existing.length} duplicate guild command(s) in ${guild.name} (${guildId})`);
          await rest.put(Routes.applicationGuildCommands(APPLICATION_ID, guildId), { body: [] }).catch(() => null);
        }
      }
    } catch (err) {
      logger.debug("Automatic guild commands cleanup failed:", err);
    }

    await startFramework(c).catch(err => logger.error("Framework plugins failed to start:", err));
    await initScheduler(c).catch(err => logger.error("Scheduler init error:", err));
    const { initGiveawayScheduler } = await import("./commands/community/giveaway");
    await initGiveawayScheduler(c).catch(err => logger.error("Giveaway scheduler init error:", err));
    const { initTopGG } = await import("./services/topgg");
    initTopGG(c);
    const { startLowTrustSync } = await import("./services/lowTrustSync");
    startLowTrustSync(c);
    startRetentionSweep(c);
    startNativeAutoSync(c);
    const { announceReleaseOnReady } = await import("./services/releaseAnnounce/discord");
    void announceReleaseOnReady(c);
  }));

  // Order matters: stop timers first so nothing new starts, disconnect from
  // Discord so no more events arrive, then flush buffered writes and close Mongo.
  // The capped steps above bound the whole shutdown to ~10 s; the 20 s deadline
  // leaves room before a host's hard kill (commonly 30 s after SIGTERM).
  const shutdown = createShutdown({
    log: logger,
    timeoutMs: 20_000,
    // Exit 1 when a fatal error started (or joined) the shutdown, so the host sees a crash.
    exit: (code) => process.exit(effectiveExitCode(code, process.exitCode)),
    steps: [
      // First: /health answers 503 "stopping" and the site stops taking new connections.
      { name: "web server", run: () => web.stop() },
      { name: "scheduler", run: () => shutdownScheduler() },
      { name: "retention sweep", run: () => stopRetentionSweep() },
      { name: "memory guard", run: () => memoryGuard.stop() },
      { name: "framework plugins", run: () => aegisFramework.unload(), timeoutMs: 5_000 },
      { name: "giveaway timers", run: () => shutdownGiveawayTimers() },
      { name: "top.gg stats", run: async () => { const { stopTopGG } = await import("./services/topgg"); stopTopGG(); } },
      { name: "vote reminders", run: async () => { const { stopVoteReminders } = await import("./services/topggReminders"); stopVoteReminders(); } },
      { name: "low-trust sync", run: () => stopLowTrustSync() },
      { name: "native automod sync", run: () => stopNativeAutoSync() },
      { name: "watchlist sync", run: () => stopWatchlistSync() },
      { name: "incident timers", run: () => stopIncidentService() },
      { name: "activity timer", run: () => stopMemberActivity() },
      { name: "discord client", run: () => client.destroy() },
      { name: "activity flush", run: () => flushMemberActivity() },
      { name: "database", run: () => closeDatabase(), timeoutMs: 5_000 },
      // One last retry of queued AegisDB mirror writes before the engine closes.
      // budgetMs stops new attempts; timeoutMs also abandons an attempt that
      // hangs, so the engine below always gets to checkpoint and close its WAL.
      { name: "aegis-db mirror", run: () => drainMirrorQueue({ force: true, budgetMs: 3_000 }), timeoutMs: 4_000 },
      { name: "aegis-db", run: () => stopAegisBackend() },
    ],
  });

  process.on("SIGINT",  () => { void shutdown("SIGINT"); });
  process.on("SIGTERM", () => { void shutdown("SIGTERM"); });
  // uncaughtException: log, mark the exit as a failure and shut down cleanly so
  // the host restarts a clean process. unhandledRejection: log and keep running.
  const onFatal = createFatalHandler({ shutdown, log: logger });
  process.on("uncaughtException",  err => onFatal("uncaughtException", err));
  process.on("unhandledRejection", err => onFatal("unhandledRejection", err));

  try {
    await client.login(TOKEN);
  } catch (err) {
    const hint = discordLoginHint(err);
    if (hint) throw new Error(hint, { cause: err });
    throw err;
  }
}

main().catch(err => {
  if (err instanceof EnvValidationError) logger.error(err.message);
  else logger.error("Fatal startup error:", err);
  process.exit(1);
});
