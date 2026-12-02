"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.botPermissionRows = exports.botPermissionBitfield = exports.permissionMatrix = void 0;
exports.permissionLabel = permissionLabel;
exports.clearCatalogCache = clearCatalogCache;
exports.buildCatalog = buildCatalog;
exports.getCommand = getCommand;
exports.groupByCategory = groupByCategory;
exports.catalogStats = catalogStats;
const discord_js_1 = require("discord.js");
const loader_1 = require("../commands/loader");
const executor_1 = require("../commands/executor");
const OPTION_TYPES = {
    1: "Subcommand",
    2: "Subcommand group",
    3: "Text",
    4: "Integer",
    5: "Boolean",
    6: "User",
    7: "Channel",
    8: "Role",
    9: "Mentionable",
    10: "Number",
    11: "Attachment",
    12: "Poll",
};
const TYPE_HINT = {
    3: "text",
    4: "number",
    5: "true / false",
    6: "user",
    7: "channel",
    8: "role",
    9: "user or role",
    10: "number",
    11: "attachment",
};
const SUBCOMMAND = 1;
const SUBCOMMAND_GROUP = 2;
function isOption(value) {
    return typeof value === "object" && value !== null && "name" in value;
}
function nameOf(opt) {
    return isOption(opt) ? String(opt.name ?? "") : "";
}
function optionsOf(opt) {
    return isOption(opt) && "options" in opt && Array.isArray(opt.options) ? opt.options : [];
}
function descriptionOf(opt) {
    return isOption(opt) && "description" in opt && typeof opt.description === "string"
        ? opt.description
        : "";
}
function requiredOf(opt) {
    return isOption(opt) && "required" in opt && opt.required === true;
}
function typeOf(opt) {
    return isOption(opt) && "type" in opt && typeof opt.type === "number" ? opt.type : 0;
}
function parseOptions(rawOptions) {
    const options = [];
    const subs = [];
    const groups = [];
    for (const opt of rawOptions ?? []) {
        const type = typeOf(opt);
        if (type === SUBCOMMAND_GROUP) {
            groups.push({
                name: nameOf(opt),
                description: descriptionOf(opt),
                subcommands: optionsOf(opt),
            });
        }
        else if (type === SUBCOMMAND) {
            subs.push(opt);
        }
        else {
            options.push(toOptionInfo(opt));
        }
    }
    return { options, groups, subs };
}
function toOptionInfo(opt) {
    const type = typeOf(opt);
    const raw = opt;
    const choices = Array.isArray(raw.choices)
        ? raw.choices.map((choice) => typeof choice === "object" && choice !== null && "name" in choice ? String(choice.name) : String(choice))
        : [];
    const info = {
        name: nameOf(opt),
        description: descriptionOf(opt),
        required: requiredOf(opt),
        type: TYPE_HINT[type] ?? OPTION_TYPES[type] ?? "Any",
        choices,
        autocomplete: raw.autocomplete === true,
    };
    if (typeof raw.min_value === "number")
        info.min = raw.min_value;
    if (typeof raw.max_value === "number")
        info.max = raw.max_value;
    if (typeof raw.min_length === "number")
        info.minLength = raw.min_length;
    if (typeof raw.max_length === "number")
        info.maxLength = raw.max_length;
    return info;
}
function toSubcommandInfo(sub, group) {
    return {
        path: group ? `${group} ${nameOf(sub)}` : nameOf(sub),
        name: nameOf(sub),
        group,
        description: descriptionOf(sub),
        options: optionsOf(sub)
            .filter((option) => typeOf(option) !== SUBCOMMAND && typeOf(option) !== SUBCOMMAND_GROUP)
            .map(toOptionInfo),
    };
}
function resolvePermissions(bitfield) {
    if (bitfield === null || bitfield === undefined || bitfield === "0" || bitfield === 0n || bitfield === 0) {
        return [];
    }
    try {
        return [...new discord_js_1.PermissionsBitField(bitfield)];
    }
    catch {
        return [];
    }
}
/** Flags whose name in Discord's UI differs from the API name. */
const UI_NAMES = { ManageGuild: "Manage Server" };
function permissionLabel(flag) {
    if (UI_NAMES[flag])
        return UI_NAMES[flag];
    return flag
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .replace(/^./, (char) => char.toUpperCase());
}
function permissionLabels(bitfield) {
    return resolvePermissions(bitfield).map(permissionLabel);
}
function normalise(flags) {
    return [...new Set(flags.map((flag) => permissionLabel(flag)))].sort();
}
function enforcedLabels(perms) {
    const out = [];
    for (const permission of perms ?? []) {
        out.push(...resolvePermissions(permission).map(permissionLabel));
    }
    return normalise(out);
}
let cache = null;
let index = new Map();
function clearCatalogCache() {
    cache = null;
    index.clear();
}
function buildCatalog() {
    if (cache && cache.length === loader_1.commands.size)
        return cache;
    const list = [];
    for (const cmd of loader_1.commands.values()) {
        const builder = cmd.data;
        const json = typeof builder?.toJSON === "function"
            ? builder.toJSON()
            : cmd.data;
        const name = typeof json.name === "string" ? json.name : "";
        if (!name)
            continue;
        const { options, groups, subs } = parseOptions(json.options);
        const subcommands = [
            ...subs.map((sub) => toSubcommandInfo(sub, null)),
            ...groups.flatMap((group) => group.subcommands.map((sub) => toSubcommandInfo(sub, group.name))),
        ];
        list.push({
            name,
            description: typeof json.description === "string" ? json.description : "",
            category: cmd.category ?? "general",
            guildOnly: Boolean(cmd.guildOnly),
            declaredPermissions: normalise(permissionLabels(json.default_member_permissions)),
            enforcedPermissions: enforcedLabels(cmd.userPermissions),
            botPermissions: enforcedLabels(cmd.botPermissions),
            featurePermissions: enforcedLabels(cmd.featurePermissions).filter(p => !enforcedLabels(cmd.botPermissions).includes(p)),
            cooldownSeconds: Math.max(0, (cmd.displayCooldownMs ?? cmd.cooldownMs ?? executor_1.DEFAULT_COOLDOWN_MS) / 1000),
            subcommands,
            options,
        });
    }
    list.sort((a, b) => a.name.localeCompare(b.name));
    cache = list;
    index = new Map(list.map((command) => [command.name, command]));
    return list;
}
function getCommand(name) {
    buildCatalog();
    return index.get(name);
}
const CATEGORY_META = {
    general: { label: "General", icon: "🌐", blurb: "Status, help, and bot information." },
    moderation: { label: "Moderation", icon: "🔨", blurb: "Enforce rules and punish violations." },
    config: { label: "Config", icon: "⚙️", blurb: "Review and change server settings." },
    logging: { label: "Logging", icon: "📋", blurb: "Route events to an audit channel." },
    automod: { label: "Automod", icon: "🛡️", blurb: "Filter content automatically." },
    welcome: { label: "Welcome", icon: "👋", blurb: "Greet new members on arrival." },
    community: { label: "Community", icon: "🗳️", blurb: "Polls, announcements, and suggestions." },
    automation: { label: "Automation", icon: "⏰", blurb: "Scheduled messages and reminders." },
    tickets: { label: "Tickets", icon: "🎫", blurb: "Private support ticket channel management." },
    verification: { label: "Verification", icon: "🛡️", blurb: "Anti-raid member verification workflows." },
    autoresponder: { label: "Auto-Responder", icon: "🤖", blurb: "Custom keyword triggers and automated replies." },
    roles: { label: "Role Panels", icon: "🎭", blurb: "Self-assignable button role panels." },
    economy: { label: "Economy (Beta)", icon: "💰", blurb: "Open beta, on for everyone: daily and weekly rewards, a bank, crime and optional gambling, a shop, profiles and a leaderboard." },
    developer: { label: "Developer", icon: "🔧", blurb: "Diagnostics for bot operators." },
};
function groupByCategory(list = buildCatalog()) {
    const known = loader_1.COMMAND_CATEGORIES;
    const order = [...known].sort((a, b) => known.indexOf(a) - known.indexOf(b));
    return order
        .map((category) => {
        const meta = CATEGORY_META[category] ?? { label: category, icon: "•", blurb: "" };
        return {
            category,
            label: meta.label,
            icon: meta.icon,
            blurb: meta.blurb,
            commands: list.filter((command) => command.category === category),
        };
    })
        .filter((group) => group.commands.length > 0);
}
const catalogPermissions_1 = require("./catalogPermissions");
var catalogPermissions_2 = require("./catalogPermissions");
Object.defineProperty(exports, "permissionMatrix", { enumerable: true, get: function () { return catalogPermissions_2.permissionMatrix; } });
Object.defineProperty(exports, "botPermissionBitfield", { enumerable: true, get: function () { return catalogPermissions_2.botPermissionBitfield; } });
Object.defineProperty(exports, "botPermissionRows", { enumerable: true, get: function () { return catalogPermissions_2.botPermissionRows; } });
function catalogStats() {
    const list = buildCatalog();
    return {
        commands: list.length,
        subcommands: list.reduce((total, command) => total + command.subcommands.length, 0),
        options: list.reduce((total, command) => total +
            command.options.length +
            command.subcommands.reduce((subTotal, subcommand) => subTotal + subcommand.options.length, 0), 0),
        categories: groupByCategory(list).length,
        permissions: (0, catalogPermissions_1.permissionMatrix)().length,
    };
}
