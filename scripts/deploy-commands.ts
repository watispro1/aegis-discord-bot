import "dotenv/config";
import { REST, Routes } from "discord.js";
import { diffCommands } from "djs-plugin";
import { loadCommands } from "../src/commands/loader";
import { commandRegistrationData } from "../src/commands/registration";
import { logger } from "../src/utils/logger";

export interface DeployArgs {
  cleanGuildsOnly: boolean;
  guildOnly: boolean;
  dryRun: boolean;
}

export function parseDeployArgs(args: readonly string[]): DeployArgs {
  return {
    cleanGuildsOnly: args.includes("--clean-guilds") || args.includes("-c"),
    guildOnly: args.includes("--guild-only") || args.includes("-g"),
    dryRun: args.includes("--dry-run") || args.includes("-n"),
  };
}

/** The parts of discord.js REST used here (a test can pass a fake). */
export interface DeployRest {
  get(route: `/${string}`): Promise<unknown>;
  put(route: `/${string}`, options: { body: unknown }): Promise<unknown>;
}

export interface DeployPreview {
  mode: "clean-guilds" | "guild-only" | "global";
  guildsCleared?: Array<{ guildId: string; commands: number }>;
  globalCleared?: string[];
  diff?: {
    added: string[];
    changed: string[];
    removed: string[];
    unchanged: string[];
  };
}

export interface DeployOptions {
  rest: DeployRest;
  applicationId: string;
  testGuildId?: string;
  clearGuildIds?: string;
  commandData: readonly unknown[];
  args: DeployArgs;
}

async function collectGuildIds(
  rest: DeployRest,
  testGuildId: string | undefined,
  clearGuildIds: string | undefined,
): Promise<Set<string>> {
  const guildIds = new Set<string>();
  if (testGuildId) guildIds.add(testGuildId);
  if (clearGuildIds) {
    clearGuildIds.split(",").map(s => s.trim()).filter(Boolean).forEach(id => guildIds.add(id));
  }

  try {
    const guilds = (await rest.get(Routes.userGuilds())) as Array<{ id: string; name: string }>;
    if (Array.isArray(guilds)) {
      guilds.forEach(g => guildIds.add(g.id));
    }
  } catch (err) {
    logger.warn("Could not list current guilds via REST:", err);
  }
  return guildIds;
}

export async function runDeploy(options: DeployOptions): Promise<DeployPreview> {
  const { rest, applicationId, testGuildId, clearGuildIds, commandData, args } = options;

  // Mode 1: Clean guild-scoped commands to eliminate duplicates
  if (args.cleanGuildsOnly) {
    logger.info(
      args.dryRun
        ? "🧹 Dry run: checking guild-scoped commands that would be cleared..."
        : "🧹 Cleaning all guild-scoped commands to remove duplicate commands...",
    );
    const guildIds = await collectGuildIds(rest, testGuildId, clearGuildIds);
    const guildsCleared: Array<{ guildId: string; commands: number }> = [];

    for (const guildId of guildIds) {
      try {
        const existing = (await rest.get(Routes.applicationGuildCommands(applicationId, guildId))) as unknown[];
        if (Array.isArray(existing) && existing.length > 0) {
          guildsCleared.push({ guildId, commands: existing.length });
          if (args.dryRun) {
            logger.info(`Would clear ${existing.length} guild command(s) in guild ${guildId} (dry run, nothing changed).`);
          } else {
            logger.info(`Clearing ${existing.length} guild command(s) in guild ${guildId}...`);
            await rest.put(Routes.applicationGuildCommands(applicationId, guildId), { body: [] });
          }
        }
      } catch (err) {
        logger.warn(`Could not ${args.dryRun ? "read" : "clear"} commands in guild ${guildId}:`, err);
      }
    }

    if (args.dryRun) {
      logger.info(`Dry run complete: ${guildsCleared.length} guild(s) would be cleared. No commands were changed.`);
    } else {
      logger.info("✅ Finished clearing guild commands. Exactly 1 copy (global) will now display in Discord!");
    }
    return { mode: "clean-guilds", guildsCleared };
  }

  // Mode 2: Preview only; never sends a PUT request
  if (args.dryRun) {
    if (args.guildOnly && !testGuildId) {
      throw new Error("Missing DISCORD_TEST_GUILD_ID in .env for --guild-only --dry-run.");
    }
    const route = args.guildOnly
      ? Routes.applicationGuildCommands(applicationId, testGuildId as string)
      : Routes.applicationCommands(applicationId);
    const remote = (await rest.get(route)) as unknown[];
    const diff = diffCommands(Array.isArray(remote) ? remote : [], commandData);
    logger.info(
      `Command diff (${args.guildOnly ? `guild ${testGuildId}` : "global"}): +${diff.added.length} added, ~${diff.changed.length} changed, -${diff.removed.length} removed, ${diff.unchanged.length} unchanged`,
    );
    if (diff.added.length) logger.info(`  added: ${diff.added.join(", ")}`);
    if (diff.changed.length) logger.info(`  changed: ${diff.changed.join(", ")}`);
    if (diff.removed.length) logger.info(`  removed: ${diff.removed.join(", ")}`);

    const preview: DeployPreview = {
      mode: args.guildOnly ? "guild-only" : "global",
      diff: {
        added: [...diff.added],
        changed: [...diff.changed],
        removed: [...diff.removed],
        unchanged: [...diff.unchanged],
      },
    };

    if (args.guildOnly) {
      const globalRemote = (await rest.get(Routes.applicationCommands(applicationId))) as unknown[];
      const globalDiff = diffCommands(Array.isArray(globalRemote) ? globalRemote : [], []);
      if (globalDiff.removed.length > 0) {
        logger.info(
          `Global commands would be cleared (--guild-only clears global commands): -${globalDiff.removed.length} removed`,
        );
        logger.info(`  global removed: ${globalDiff.removed.join(", ")}`);
        preview.globalCleared = [...globalDiff.removed];
      }
    }
    return preview;
  }

  // Mode 2: Guild-only deployment (for isolated dev servers)
  if (args.guildOnly) {
    if (!testGuildId) {
      throw new Error("Missing DISCORD_TEST_GUILD_ID in .env for --guild-only deployment.");
    }
    logger.info("Clearing global commands to prevent duplicate entries...");
    await rest.put(Routes.applicationCommands(applicationId), { body: [] });
    logger.info(`Registering ${commandData.length} commands to test guild ${testGuildId}...`);
    await rest.put(Routes.applicationGuildCommands(applicationId, testGuildId), { body: commandData });
    logger.info(`✅ Instant guild commands registered in guild ${testGuildId}.`);
    return { mode: "guild-only" };
  }

  // Mode 3: Standard Global Deployment (Default)
  // Registers globally and wipes guild-scoped commands so every server gets EXACTLY ONE copy of each command.
  logger.info(`Registering ${commandData.length} commands globally...`);
  await rest.put(Routes.applicationCommands(applicationId), { body: commandData });
  logger.info(`✅ Global commands registered (${commandData.length} total).`);

  // Automatically wipe guild-scoped commands in active guilds to prevent 2x duplicates!
  logger.info("Wiping stale guild-scoped commands to prevent duplicate entries in slash menus...");
  const guildIdsToClean = await collectGuildIds(rest, testGuildId, clearGuildIds);

  for (const guildId of guildIdsToClean) {
    try {
      const existing = (await rest.get(Routes.applicationGuildCommands(applicationId, guildId))) as unknown[];
      if (Array.isArray(existing) && existing.length > 0) {
        logger.info(`Clearing ${existing.length} duplicate guild command(s) in guild ${guildId}...`);
        await rest.put(Routes.applicationGuildCommands(applicationId, guildId), { body: [] });
      }
    } catch (err) {
      logger.warn(`Could not clear duplicate commands in guild ${guildId}:`, err);
    }
  }

  logger.info("✅ Deployment complete. All commands are active globally with zero duplicates!");
  return { mode: "global" };
}

async function main(): Promise<void> {
  const rawToken = process.env.DISCORD_TOKEN;
  const rawApplicationId = process.env.DISCORD_APPLICATION_ID;
  if (!rawToken || !rawApplicationId) {
    logger.error("Missing DISCORD_TOKEN or DISCORD_APPLICATION_ID in .env");
    process.exit(1);
  }

  const args = parseDeployArgs(process.argv.slice(2));
  const testGuildId = process.env.DISCORD_TEST_GUILD_ID;
  const clearGuildIds = process.env.DISCORD_CLEAR_GUILD_IDS;
  if (!args.cleanGuildsOnly && args.guildOnly && !testGuildId) {
    logger.error(
      args.dryRun
        ? "Missing DISCORD_TEST_GUILD_ID in .env for --guild-only --dry-run."
        : "Missing DISCORD_TEST_GUILD_ID in .env for --guild-only deployment.",
    );
    process.exit(1);
  }

  const rest = new REST({ version: "10" }).setToken(rawToken);
  let commandData: Awaited<ReturnType<typeof commandRegistrationData>> = [];
  if (!args.cleanGuildsOnly) {
    await loadCommands();
    commandData = commandRegistrationData();
  }

  await runDeploy({
    rest,
    applicationId: rawApplicationId,
    testGuildId,
    clearGuildIds,
    commandData,
    args,
  });
}

if (typeof require !== "undefined" && require.main === module) {
  main().catch(err => {
    logger.error("Failed to deploy commands:", err);
    process.exit(1);
  });
}
