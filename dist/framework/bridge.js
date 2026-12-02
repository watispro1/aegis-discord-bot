"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.UNKNOWN_SUBCOMMAND = void 0;
exports.frameworkCommands = frameworkCommands;
exports.levelText = levelText;
exports.frameworkRoute = frameworkRoute;
/**
 * Lets framework plugins live next to the commands in src/commands. Each
 * plugin command becomes a regular Command (so registration, /help, the docs
 * pages and the executor's permission checks, slow-reply guard and error IDs
 * all see it), and the framework's customIds get one route in the component
 * router.
 */
const mythicalpluginmk3_1 = require("mythicalpluginmk3");
exports.UNKNOWN_SUBCOMMAND = "❌ That option isn't available any more. Discord may still be loading the updated command list; try again in a minute.";
/** Plugin commands as loader commands. Throws when a plugin names a /help category Aegis doesn't have. */
function frameworkCommands(framework, categories) {
    return framework.registry.allCommands().map(({ plugin, command }) => {
        const category = String(command.meta?.category ?? plugin.definition.meta?.category ?? "general");
        if (!categories.includes(category)) {
            throw new Error(`Plugin ${plugin.name}: /${command.name} has category "${category}", which is not one of ${categories.join(", ")}`);
        }
        const legacy = {
            data: framework.commandBuilder(command.name),
            category,
            guildOnly: command.guildOnly,
            botPermissions: command.botPermissions ? [...command.botPermissions] : undefined,
            // The framework applies cooldowns itself, per command and subcommand.
            cooldownMs: 0,
            displayCooldownMs: (0, mythicalpluginmk3_1.normalizeCooldown)(command.cooldown, framework.options.defaultCooldownMs).ms,
            noAutoDefer: command.meta?.noAutoDefer === true,
            async execute(interaction) {
                // False means Discord sent a subcommand the plugin no longer has (registration is behind the code).
                if (!(await framework.runCommand(interaction)))
                    await (0, mythicalpluginmk3_1.safeReply)(interaction, exports.UNKNOWN_SUBCOMMAND);
            },
        };
        // /help can't read a guild's overrides, so it goes by the declared level: a
        // server that lowers a level with an override still sees the command hidden.
        const level = framework.declaredLevel(command.name);
        if (level > mythicalpluginmk3_1.LEVELS.everyone) {
            legacy.accessText = levelText(level);
            legacy.visibleTo = (permissions, inGuild) => inGuild && framework.levelFromPermissions(permissions) >= level;
        }
        if (command.autocomplete) {
            legacy.autocomplete = async (interaction) => {
                await framework.autocomplete(interaction);
            };
        }
        return legacy;
    });
}
/** "Admin level" for a named level, "Level 42" otherwise. */
function levelText(level) {
    const described = (0, mythicalpluginmk3_1.describeLevel)(level);
    const named = /^(\w+) \(\d+\)$/.exec(described)?.[1];
    const text = named ? `${named} level` : described;
    return text.charAt(0).toUpperCase() + text.slice(1);
}
/** One router entry for every customId with the framework's prefix. Handler errors reach the router's error reply. */
function frameworkRoute(framework) {
    return {
        name: "framework",
        match: `${framework.options.customIdPrefix}:`,
        async handle(interaction) {
            await framework.runComponent(interaction);
        },
    };
}
