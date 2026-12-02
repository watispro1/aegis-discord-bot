/**
 * Lets framework plugins live next to the commands in src/commands. Each
 * plugin command becomes a regular Command (so registration, /help, the docs
 * pages and the executor's permission checks, slow-reply guard and error IDs
 * all see it), and the framework's customIds get one route in the component
 * router.
 */
import { safeReply, type Framework } from "@aegis/framework";
import type { PermissionResolvable } from "discord.js";
import type { Command } from "../types/discord";
import type { ComponentRoute } from "../bot/interactions/router";

export const UNKNOWN_SUBCOMMAND = "❌ That option isn't available any more. Discord may still be loading the updated command list; try again in a minute.";

/** Plugin commands as loader commands. Throws when a plugin names a /help category Aegis doesn't have. */
export function frameworkCommands(framework: Framework, categories: readonly string[]): Command[] {
  return framework.registry.allCommands().map(({ plugin, command }) => {
    const category = String(command.meta?.category ?? plugin.definition.meta?.category ?? "general");
    if (!categories.includes(category)) {
      throw new Error(`Plugin ${plugin.name}: /${command.name} has category "${category}", which is not one of ${categories.join(", ")}`);
    }
    const legacy: Command = {
      data: framework.commandBuilder(command.name),
      category,
      guildOnly: command.guildOnly,
      botPermissions: command.botPermissions ? ([...command.botPermissions] as PermissionResolvable[]) : undefined,
      // The framework applies cooldowns itself, per command and subcommand.
      cooldownMs: 0,
      noAutoDefer: command.meta?.noAutoDefer === true,
      async execute(interaction) {
        // False means Discord sent a subcommand the plugin no longer has (registration is behind the code).
        if (!(await framework.runCommand(interaction))) await safeReply(interaction, UNKNOWN_SUBCOMMAND);
      },
    };
    if (command.autocomplete) {
      legacy.autocomplete = async (interaction) => {
        await framework.autocomplete(interaction);
      };
    }
    return legacy;
  });
}

/** One router entry for every customId with the framework's prefix. Handler errors reach the router's error reply. */
export function frameworkRoute(framework: Framework): ComponentRoute {
  return {
    name: "framework",
    match: `${framework.options.customIdPrefix}:`,
    async handle(interaction) {
      await framework.runComponent(interaction);
    },
  };
}
