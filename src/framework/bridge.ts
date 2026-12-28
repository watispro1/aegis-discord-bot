/**
 * Lets framework plugins live next to the commands in src/commands. Each
 * plugin command becomes a regular Command (so registration, /help, the docs
 * pages and the executor's permission checks, slow-reply guard and error IDs
 * all see it), and the framework's customIds get one route in the component
 * router.
 */
import { LEVELS, describeLevel, normalizeCooldown, safeReply, type CommandDefinition, type Framework } from "djs-plugin";
import type { CommandInteraction, PermissionResolvable } from "discord.js";
import type { Command } from "../types/discord";
import type { ComponentRoute } from "../bot/interactions/router";

export const UNKNOWN_SUBCOMMAND = "❌ That option isn't available any more. Discord may still be loading the updated command list; try again in a minute.";

function hasAutocomplete(command: CommandDefinition): boolean {
  if (command.autocomplete) return true;
  if (command.subcommands?.some((s) => Boolean(s.autocomplete))) return true;
  if (command.subcommandGroups?.some((g) => g.subcommands.some((s) => Boolean(s.autocomplete)))) return true;
  return false;
}

function declarativeDeferFor(command: CommandDefinition, interaction: CommandInteraction): boolean {
  const options = (interaction as unknown as {
    options?: {
      getSubcommandGroup?(required?: boolean): string | null;
      getSubcommand?(required?: boolean): string | null;
    };
  }).options;
  const groupName = typeof options?.getSubcommandGroup === "function" ? options.getSubcommandGroup(false) : null;
  const subName = typeof options?.getSubcommand === "function" ? options.getSubcommand(false) : null;
  const group = groupName ? command.subcommandGroups?.find((g) => g.name === groupName) : undefined;
  const subcommand = subName
    ? group?.subcommands.find((s) => s.name === subName) ?? command.subcommands?.find((s) => s.name === subName)
    : undefined;
  return (subcommand?.defer ?? group?.defer ?? command.defer) !== undefined;
}

/** Whether the slow-command guard should be skipped for every path, none, or one subcommand at a time. */
function autoDeferSetting(command: CommandDefinition): boolean | ((interaction: CommandInteraction) => boolean) {
  if (command.meta?.noAutoDefer === true) return true;
  if (command.defer !== undefined) return true;
  const paths: boolean[] = [];
  for (const subcommand of command.subcommands ?? []) paths.push(subcommand.defer !== undefined);
  for (const group of command.subcommandGroups ?? []) {
    for (const subcommand of group.subcommands) {
      paths.push((subcommand.defer ?? group.defer) !== undefined);
    }
  }
  if (paths.length === 0 || paths.every((hasDefer) => !hasDefer)) return false;
  if (paths.every(Boolean)) return true;
  return (interaction) => declarativeDeferFor(command, interaction);
}

/** Plugin commands as loader commands. Throws when a plugin names a /help category Thalor doesn't have. */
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
      displayCooldownMs: normalizeCooldown(command.cooldown, framework.options.defaultCooldownMs).ms,
      // Skip the executor's slow-command auto-defer when the plugin opts out or the resolved subcommand uses djs-plugin's declarative defer.
      noAutoDefer: autoDeferSetting(command),
      async execute(interaction) {
        // False means Discord sent a subcommand the plugin no longer has (registration is behind the code).
        if (!(await framework.runCommand(interaction))) await safeReply(interaction, UNKNOWN_SUBCOMMAND);
      },
    };
    // /help can't read a guild's overrides, so it goes by the declared level: a
    // server that lowers a level with an override still sees the command hidden.
    const level = framework.declaredLevel(command.name);
    if (level > LEVELS.everyone) {
      legacy.accessText = levelText(level);
      legacy.visibleTo = (permissions, inGuild) => inGuild && framework.levelFromPermissions(permissions) >= level;
    }
    if (hasAutocomplete(command)) {
      legacy.autocomplete = async (interaction) => {
        await framework.autocomplete(interaction);
      };
    }
    return legacy;
  });
}

/** "Admin level" for a named level, "Level 42" otherwise. */
export function levelText(level: number): string {
  const described = describeLevel(level);
  const named = /^(\w+) \(\d+\)$/.exec(described)?.[1];
  const text = named ? `${named} level` : described;
  return text.charAt(0).toUpperCase() + text.slice(1);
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
