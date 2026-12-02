"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.commands = exports.COMMAND_CATEGORIES = void 0;
exports.loadCommands = loadCommands;
const node_fs_1 = __importDefault(require("node:fs"));
const node_path_1 = __importDefault(require("node:path"));
const logger_1 = require("../utils/logger");
const aegis_1 = require("../framework/aegis");
const bridge_1 = require("../framework/bridge");
exports.COMMAND_CATEGORIES = [
    "general",
    "moderation",
    "config",
    "logging",
    "automod",
    "welcome",
    "community",
    "automation",
    "tickets",
    "verification",
    "autoresponder",
    "roles",
    "economy",
    "developer",
];
exports.commands = new Map();
const COMMAND_DIR = __dirname;
function isCommand(value) {
    if (!value || typeof value !== "object")
        return false;
    const candidate = value;
    return Boolean(candidate.data &&
        typeof candidate.data === "object" &&
        "name" in candidate.data &&
        typeof candidate.execute === "function");
}
async function loadCommands() {
    exports.commands.clear();
    const seenCommandNames = new Set();
    for (const category of exports.COMMAND_CATEGORIES) {
        const directory = node_path_1.default.join(COMMAND_DIR, category);
        if (!node_fs_1.default.existsSync(directory)) {
            logger_1.logger.warn(`Command directory not found: ${category}`);
            continue;
        }
        const files = node_fs_1.default
            .readdirSync(directory)
            .filter((file) => /\.(?:js|cjs|ts)$/.test(file))
            .sort();
        for (const file of files) {
            const filePath = node_path_1.default.join(directory, file);
            try {
                // The project compiles to CommonJS, so keep loading aligned with tsconfig.
                // tsx handles .ts files during development and Node handles compiled .js files.
                // eslint-disable-next-line @typescript-eslint/no-require-imports
                const module = require(filePath);
                const candidate = module.command ?? module.default;
                if (!isCommand(candidate)) {
                    logger_1.logger.warn(`Skipping invalid command module: ${category}/${file}`);
                    continue;
                }
                const commandName = candidate.data.name;
                if (seenCommandNames.has(commandName)) {
                    logger_1.logger.warn(`Skipping duplicate command name "/${commandName}" from ${category}/${file}. A previous definition already won.`);
                    continue;
                }
                seenCommandNames.add(commandName);
                candidate.category = category;
                exports.commands.set(commandName, candidate);
                logger_1.logger.debug(`Loaded command: /${commandName} (${category})`);
            }
            catch (error) {
                logger_1.logger.error(`Failed to load ${category}/${file}:`, error);
            }
        }
    }
    // Plugin commands come last; a name clash with a command file is a startup error, not a skipped command.
    for (const command of (0, bridge_1.frameworkCommands)(aegis_1.aegisFramework, exports.COMMAND_CATEGORIES)) {
        const name = command.data.name;
        if (seenCommandNames.has(name))
            throw new Error(`/${name} is defined both in src/commands and by a framework plugin`);
        seenCommandNames.add(name);
        exports.commands.set(name, command);
    }
    logger_1.logger.info(`Loaded ${exports.commands.size} commands.`);
}
