"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SETTINGS_IMPORT_LIMITS = exports.SETTINGS_IMPORT_MAX_CHARS = exports.SETTINGS_FORMAT_VERSION = exports.SETTINGS_FORMAT = void 0;
exports.exportSettings = exportSettings;
exports.parseSettingsImport = parseSettingsImport;
/**
 * Settings export and import for the dashboard (Manage Server / owner only).
 *
 * Export is a JSON snapshot of the guild config and automod rules. Import is
 * strict: the file must be an Aegis export, it may not carry Mongo operators,
 * every value is re-normalised by the same functions the bot uses, and every
 * channel or role it names is checked against this server: hidden or unknown
 * channels and roles the viewer could not pick are dropped with a warning
 * instead of being saved. Pure, so the whole rule set is unit-tested.
 */
const mongoSafe_1 = require("../../utils/mongoSafe");
const guildConfigNormalize_1 = require("../../services/guildConfigNormalize");
const economyLogic_1 = require("../../services/economyLogic");
const premium_1 = require("../../config/premium");
exports.SETTINGS_FORMAT = "aegis-settings";
exports.SETTINGS_FORMAT_VERSION = 1;
/** Largest import accepted (a full blocked-word list is about 60 KB of JSON). */
exports.SETTINGS_IMPORT_MAX_CHARS = 200_000;
/** Shape limits for an import: deeper, longer or wider than any real export. */
exports.SETTINGS_IMPORT_LIMITS = { maxDepth: 8, maxString: 6_000, maxArray: 1_000, maxKeys: 200 };
function exportSettings(guildId, guildName, config, automod, economy, nowMs = Date.now()) {
    const { guildId: _g, prefix: _p, language: _l, ...rest } = config;
    const { guildId: _a, ...rules } = automod;
    return { format: exports.SETTINGS_FORMAT, version: exports.SETTINGS_FORMAT_VERSION, exportedAt: new Date(nowMs).toISOString(), source: { guildId, guildName }, config: rest, automod: rules, economy };
}
/** Automod rule keys in an export (the AUTOMOD_RULE_KEYS list, repeated so this file stays free of Mongo imports). */
const IMPORT_RULE_KEYS = ["words", "links", "mentions", "spam", "caps", "invites", "duplicates", "emoji"];
function rec(v) {
    return v && typeof v === "object" && !Array.isArray(v) ? v : {};
}
function parseSettingsImport(text, ctx) {
    if (typeof text !== "string" || !text.trim())
        return { ok: false, error: "Paste the contents of an Aegis settings export, or choose the file." };
    if (text.length > exports.SETTINGS_IMPORT_MAX_CHARS)
        return { ok: false, error: `That file is too large (over ${exports.SETTINGS_IMPORT_MAX_CHARS.toLocaleString("en-US")} characters).` };
    let raw;
    try {
        raw = JSON.parse(text);
    }
    catch {
        return { ok: false, error: "That is not valid JSON. Use the file the Export button downloads." };
    }
    const problem = (0, mongoSafe_1.plainInputProblem)(raw, exports.SETTINGS_IMPORT_LIMITS);
    if (problem) {
        return { ok: false, error: problem.endsWith("key Aegis does not accept")
                ? "That file contains keys Aegis does not accept (names starting with $ or containing dots)."
                : `That file is not a valid Aegis export (${problem.slice(0, 120)}).` };
    }
    const doc = rec(raw);
    if (doc.format !== exports.SETTINGS_FORMAT)
        return { ok: false, error: "That is not an Aegis settings export." };
    if (doc.version !== exports.SETTINGS_FORMAT_VERSION)
        return { ok: false, error: `Unsupported export version (expected ${exports.SETTINGS_FORMAT_VERSION}).` };
    const warnings = [];
    const cfg = (0, guildConfigNormalize_1.normalizeGuildConfig)("import", rec(doc.config));
    const channelOk = (id, label) => {
        if (!id)
            return null;
        if (ctx.hiddenChannelIds?.has(id)) {
            warnings.push(`${label}: Aegis can't see that channel here, so it was left empty.`);
            return null;
        }
        if (!ctx.textChannelIds.has(id)) {
            warnings.push(`${label}: that channel does not exist in this server, so it was left empty.`);
            return null;
        }
        return id;
    };
    const roleOk = (id, label) => {
        if (!id)
            return null;
        const r = ctx.roles.get(id);
        if (!r) {
            warnings.push(`${label}: that role does not exist in this server, so it was left empty.`);
            return null;
        }
        if (!r.assignable || r.aboveViewer) {
            warnings.push(`${label}: that role is above Aegis or above your highest role, so it was left empty.`);
            return null;
        }
        return id;
    };
    const logChannels = cfg.logChannels
        ? Object.fromEntries(Object.entries(cfg.logChannels).flatMap(([k, v]) => { const ok = channelOk(v, `Log channel for ${k}`); return ok ? [[k, ok]] : []; }))
        : null;
    const incident = cfg.incident;
    const keepChannels = (ids, label) => ids.filter(id => channelOk(id, label) !== null);
    const update = {
        loggingEnabled: cfg.loggingEnabled,
        loggingChannelId: channelOk(cfg.loggingChannelId, "Log channel"),
        logCategories: cfg.logCategories,
        logChannels: logChannels && Object.keys(logChannels).length ? logChannels : null,
        welcomeEnabled: cfg.welcomeEnabled,
        welcomeChannelId: channelOk(cfg.welcomeChannelId, "Welcome channel"),
        welcomeMessage: cfg.welcomeMessage,
        welcomeRoleId: roleOk(cfg.welcomeRoleId, "Welcome role"),
        welcomeEmbed: cfg.welcomeEmbed ?? null,
        goodbyeEnabled: cfg.goodbyeEnabled,
        goodbyeChannelId: channelOk(cfg.goodbyeChannelId ?? null, "Goodbye channel"),
        goodbyeMessage: cfg.goodbyeMessage,
        goodbyeEmbed: cfg.goodbyeEmbed ?? null,
        suggestionsChannelId: channelOk(cfg.suggestionsChannelId, "Suggestions channel"),
        escalation: cfg.escalation,
        tickets: { ...cfg.tickets, logChannelId: channelOk(cfg.tickets.logChannelId, "Ticket transcript channel") },
        roles: cfg.roles,
        autorespondersEnabled: cfg.autorespondersEnabled,
        incident: {
            ...incident,
            defaults: {
                ...incident.defaults,
                slowmodeChannelIds: keepChannels(incident.defaults.slowmodeChannelIds, "Incident slowmode channel"),
                lockChannelIds: keepChannels(incident.defaults.lockChannelIds, "Incident lock channel"),
            },
        },
        modules: cfg.modules,
        // Older exports have no flagged-media setting; leave this server's as it is then.
        ...(rec(doc.config).mediaSafety !== undefined ? { mediaSafety: cfg.mediaSafety } : {}),
    };
    // Turning logging or welcome on without a channel would do nothing; say so.
    if (update.loggingEnabled && !update.loggingChannelId)
        warnings.push("Logging stays on but has no channel yet; pick one on the Logging page.");
    if (update.welcomeEnabled && !update.welcomeChannelId)
        warnings.push("Welcome messages stay on but have no channel yet; pick one on the Welcome page.");
    let automod = null;
    if (doc.automod !== undefined) {
        const a = rec(doc.automod);
        const channelHere = (id) => typeof id === "string" && ctx.textChannelIds.has(id) && !ctx.hiddenChannelIds?.has(id);
        const roleHere = (id) => typeof id === "string" && ctx.roles.has(id);
        let dropped = 0;
        const keep = (list, ok) => {
            const all = Array.isArray(list) ? list : [];
            const kept = all.filter(ok);
            dropped += all.length - kept.length;
            return kept;
        };
        const exemptChannelIds = keep(a.exemptChannelIds, channelHere);
        const exemptRoleIds = keep(a.exemptRoleIds, roleHere);
        // Each rule can carry its own exemptions; they get the same check.
        const rules = Object.fromEntries(IMPORT_RULE_KEYS.map(key => {
            const rule = a[key];
            if (!rule || typeof rule !== "object" || Array.isArray(rule))
                return [key, rule];
            const r = rule;
            return [key, {
                    ...r,
                    ...(r.exemptChannelIds !== undefined ? { exemptChannelIds: keep(r.exemptChannelIds, channelHere) } : {}),
                    ...(r.exemptRoleIds !== undefined ? { exemptRoleIds: keep(r.exemptRoleIds, roleHere) } : {}),
                }];
        }));
        if (dropped > 0)
            warnings.push(`Automod: ${dropped} exempt channel(s) or role(s) don't exist in this server and were skipped.`);
        capImportedLists(rules, ctx.premium === true, warnings);
        // updateAutomodConfig re-normalises every rule (actions, thresholds, word list caps).
        automod = {
            ...rules,
            ...(a.timeoutMinutes !== undefined ? { timeoutMinutes: a.timeoutMinutes } : {}),
            exemptChannelIds, exemptRoleIds,
        };
    }
    const economy = doc.economy === undefined ? null : (0, economyLogic_1.normalizeEconomyConfig)(rec(doc.economy));
    return { ok: true, update, automod, economy, warnings };
}
/** List fields an import can fill whose size Premium raises: rule, field, limit, what an entry is called. */
const CAPPED_LISTS = [
    ["words", "list", "automodWords", "blocked words"],
    ["links", "allowedDomains", "automodAllowlist", "allowed domains"],
    ["invites", "allowedCodes", "automodAllowlist", "allowed invites"],
];
/**
 * Keep imported automod lists within this server's caps, so a file exported
 * from a Premium server can't lift a free server past its limits. The first
 * entries are kept, as they would be on the automod page.
 */
function capImportedLists(rules, premium, warnings) {
    for (const [key, field, limit, noun] of CAPPED_LISTS) {
        const rule = rules[key];
        if (!rule || typeof rule !== "object" || Array.isArray(rule))
            continue;
        const list = rule[field];
        const cap = (0, premium_1.limitValue)(limit, premium);
        if (!Array.isArray(list) || list.length <= cap)
            continue;
        rules[key] = { ...rule, [field]: list.slice(0, cap) };
        warnings.push(`Automod: this server keeps up to ${(0, premium_1.num)(cap)} ${noun}, so the first ${(0, premium_1.num)(cap)} of ${(0, premium_1.num)(list.length)} were imported.`);
    }
}
