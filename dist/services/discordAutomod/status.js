"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BADGE_TARGET = void 0;
exports.describeRule = describeRule;
exports.ownedRuleLines = ownedRuleLines;
exports.countAegisRules = countAegisRules;
exports.summarizeCounts = summarizeCounts;
const plan_1 = require("./plan");
const sync_1 = require("./sync");
const discordApi_1 = require("./discordApi");
/** Rules Discord counts toward the AutoMod badge. */
exports.BADGE_TARGET = 100;
const TRIGGER_TEXT = {
    [plan_1.TRIGGER.keyword]: "keyword", [plan_1.TRIGGER.spam]: "spam", [plan_1.TRIGGER.preset]: "preset lists",
    [plan_1.TRIGGER.mentionSpam]: "mention spam", [plan_1.TRIGGER.memberProfile]: "member names",
};
function plural(n, word) {
    return `${n} ${word}${n === 1 ? "" : "s"}`;
}
function minutes(seconds) {
    if (seconds % 86_400 === 0)
        return plural(seconds / 86_400, "day");
    if (seconds % 3_600 === 0)
        return plural(seconds / 3_600, "hour");
    return plural(Math.round(seconds / 60), "minute");
}
/** What one rule catches and does, in a short line. Pure. */
function describeRule(rule) {
    const m = rule.trigger_metadata ?? {};
    const words = Array.isArray(m.keyword_filter) ? m.keyword_filter.length : 0;
    const patterns = Array.isArray(m.regex_patterns) ? m.regex_patterns.length : 0;
    const catches = rule.trigger_type === plan_1.TRIGGER.mentionSpam
        ? `more than ${Number(m.mention_total_limit ?? 0)} mentions${m.mention_raid_protection_enabled ? " and mention raids" : ""}`
        : rule.trigger_type === plan_1.TRIGGER.preset ? `Discord's ${plural(Array.isArray(m.presets) ? m.presets.length : 0, "word list")}`
            : rule.trigger_type === plan_1.TRIGGER.spam ? "suspected spam"
                : [words ? plural(words, "keyword") : "", patterns ? plural(patterns, "pattern") : ""].filter(Boolean).join(" and ") || TRIGGER_TEXT[rule.trigger_type] || "content";
    const does = [];
    for (const a of rule.actions ?? []) {
        if (a.type === plan_1.ACTION.block)
            does.push("blocks the message");
        if (a.type === plan_1.ACTION.blockInteraction)
            does.push("stops the member chatting until they rename");
        if (a.type === plan_1.ACTION.alert && a.metadata?.channel_id)
            does.push(`alerts <#${String(a.metadata.channel_id)}>`);
        if (a.type === plan_1.ACTION.timeout)
            does.push(`times out for ${minutes(Number(a.metadata?.duration_seconds ?? 0))}`);
    }
    const exempt = (rule.exempt_roles?.length ?? 0) + (rule.exempt_channels?.length ?? 0);
    return `${rule.enabled ? "" : "(off) "}Catches ${catches}; ${does.join(", ") || "no action"}${exempt ? ` · ${exempt} exemption${exempt === 1 ? "" : "s"}` : ""}`;
}
/** Status lines for the rules Aegis owns in one server. */
async function ownedRuleLines(api, botId, stored) {
    const all = await api.list();
    const rules = (0, sync_1.ownedRules)(all, botId, stored);
    return {
        rules,
        others: all.length - rules.length,
        lines: rules.map(r => `**${r.name.replace(/[*_`~|]/g, "")}**: ${describeRule(r)}`),
    };
}
/**
 * Count enabled rules whose creator is Aegis in every server, one server at a time
 * (the REST client queues on rate limits). Servers where Aegis lacks Manage
 * Server can't be listed and count as null.
 */
async function countAegisRules(client, apiFor = id => (0, discordApi_1.discordRulesApi)(client, id)) {
    const botId = client.user?.id ?? "";
    const out = [];
    for (const guild of client.guilds.cache.values()) {
        if (!(0, discordApi_1.botCanManageGuild)(guild)) {
            out.push({ guildId: guild.id, name: guild.name, count: null, note: "no Manage Server" });
            continue;
        }
        try {
            const rules = await apiFor(guild.id).list();
            out.push({ guildId: guild.id, name: guild.name, count: rules.filter(r => r.creator_id === botId && r.enabled).length });
        }
        catch (err) {
            out.push({ guildId: guild.id, name: guild.name, count: null, note: err instanceof Error ? err.message.slice(0, 60) : "error" });
        }
    }
    return out;
}
/** Totals and the badge progress line. Pure. */
function summarizeCounts(rows) {
    const total = rows.reduce((n, r) => n + (r.count ?? 0), 0);
    const servers = rows.filter(r => (r.count ?? 0) > 0).length;
    const unreadable = rows.filter(r => r.count === null).length;
    const left = Math.max(0, exports.BADGE_TARGET - total);
    const progress = left === 0
        ? `${total}/${exports.BADGE_TARGET}: enough for Discord's AutoMod badge (Discord grants it on its own schedule).`
        : `${total}/${exports.BADGE_TARGET}: ${left} more Aegis-made rules needed for the AutoMod badge.`;
    return { total, servers, unreadable, progress };
}
