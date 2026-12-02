"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APPS_PAGE = exports.CATEGORIES = exports.CATEGORY_NOTES = exports.CATEGORY_TAGS = exports.CATEGORY_ICONS = void 0;
exports.subcommandNames = subcommandNames;
exports.categoryFieldLabel = categoryFieldLabel;
exports.categoryDocsUrl = categoryDocsUrl;
exports.accessLabel = accessLabel;
exports.formatPermissions = formatPermissions;
exports.truncate = truncate;
exports.formatCooldown = formatCooldown;
exports.appsSectionText = appsSectionText;
const executor_1 = require("../commands/executor");
const loader_1 = require("../commands/loader");
const links_1 = require("../config/links");
const economyBeta_1 = require("./economyBeta");
function subcommandNames(cmd) {
    const json = cmd.data.toJSON();
    const out = [];
    for (const o of json.options ?? []) {
        if (o.type === 1)
            out.push(o.name);
        if (o.type === 2)
            for (const sub of o.options ?? [])
                out.push(`${o.name} ${sub.name}`);
    }
    return out;
}
exports.CATEGORY_ICONS = {
    general: "🌐",
    moderation: "🔨",
    config: "⚙️",
    logging: "📋",
    automod: "🛡️",
    welcome: "👋",
    community: "🗳️",
    automation: "⏰",
    tickets: "🎫",
    verification: "🛡️",
    autoresponder: "🤖",
    roles: "🎭",
    economy: "💰",
    developer: "🔧",
};
/** Release-stage tags shown after a category name in /help. */
exports.CATEGORY_TAGS = {
    economy: economyBeta_1.ECONOMY_BETA_LABEL,
};
/** A short line shown with a category in /help, for areas that need one. */
exports.CATEGORY_NOTES = {
    economy: "Open beta: on by default and free for everyone. Report bugs in the support server",
};
/** "ECONOMY (BETA)" for the command manual's category field. */
function categoryFieldLabel(category) {
    const tag = exports.CATEGORY_TAGS[category];
    return `${category.toUpperCase()}${tag ? ` (${tag.toUpperCase()})` : ""}`;
}
exports.CATEGORIES = Object.fromEntries(loader_1.COMMAND_CATEGORIES.map((cat) => [
    cat,
    `${exports.CATEGORY_ICONS[cat] ?? "•"} ${cat[0].toUpperCase()}${cat.slice(1)}${exports.CATEGORY_TAGS[cat] ? ` (${exports.CATEGORY_TAGS[cat]})` : ""}`,
]));
/** Docs section that explains each command category. */
const CATEGORY_DOC_ANCHORS = {
    general: links_1.DOC_ANCHORS.quickstart,
    moderation: links_1.DOC_ANCHORS.moderation,
    config: links_1.DOC_ANCHORS.configuration,
    logging: links_1.DOC_ANCHORS.logging,
    automod: links_1.DOC_ANCHORS.automod,
    welcome: links_1.DOC_ANCHORS.welcome,
    community: links_1.DOC_ANCHORS.community,
    automation: links_1.DOC_ANCHORS.automation,
    tickets: links_1.DOC_ANCHORS.tickets,
    verification: links_1.DOC_ANCHORS.verification,
    autoresponder: links_1.DOC_ANCHORS.autoresponder,
    roles: links_1.DOC_ANCHORS.rolePanels,
    economy: links_1.DOC_ANCHORS.economy,
    developer: links_1.DOC_ANCHORS.configuration,
};
function categoryDocsUrl(category) {
    return (0, links_1.docsUrl)(category ? CATEGORY_DOC_ANCHORS[category] : undefined);
}
/** Short access label for a command, or null when everyone can run it. */
function accessLabel(cmd) {
    if (cmd.accessText)
        return cmd.accessText;
    if (cmd.userPermissions?.length)
        return formatPermissions(cmd.userPermissions);
    const json = cmd.data.toJSON();
    const declared = json.default_member_permissions;
    if (declared && declared !== "0") {
        try {
            return formatPermissions([BigInt(declared)]);
        }
        catch {
            return null;
        }
    }
    return null;
}
function formatPermissions(permissions) {
    if (!permissions?.length)
        return "Everyone";
    return (0, executor_1.formatPermissions)(permissions);
}
function truncate(value, limit = 1_000) {
    return value.length > limit ? `${value.slice(0, limit - 1)}…` : value;
}
/** Seconds as "1.5s", "30s", "2m", "1m 30s", "1h", "24h". */
function formatDuration(ms) {
    const totalSeconds = ms / 1000;
    if (totalSeconds < 60)
        return `${Number.isInteger(totalSeconds) ? totalSeconds : totalSeconds.toFixed(1).replace(/\.0$/, "")}s`;
    const seconds = Math.round(totalSeconds);
    if (seconds < 3600) {
        const m = Math.floor(seconds / 60), s = seconds % 60;
        return s ? `${m}m ${s}s` : `${m}m`;
    }
    const h = Math.floor(seconds / 3600), m = Math.round((seconds % 3600) / 60);
    return m ? `${h}h ${m}m` : `${h}h`;
}
/**
 * The per-member cooldown as /help shows it. Mirrors the executor: an unset
 * cooldown uses the default, and 0 turns the cooldown off.
 */
function formatCooldown(cooldownMs) {
    if (cooldownMs === undefined)
        return `${formatDuration(executor_1.DEFAULT_COOLDOWN_MS)} (default)`;
    if (cooldownMs <= 0)
        return "None";
    return formatDuration(cooldownMs);
}
/** Select-menu value for the Apps (right-click commands) page. */
exports.APPS_PAGE = "apps";
/** The Apps section: one line per context menu, with how to open it. */
function appsSectionText(menus, inGuild) {
    const lines = Array.from(menus, (m) => `**${m.data.name}** — ${m.description}`);
    if (!lines.length)
        return "No right-click commands.";
    const note = inGuild ? "" : "\n*These work in servers, not in DMs.*";
    return truncate(lines.join("\n") + note, 1_000);
}
