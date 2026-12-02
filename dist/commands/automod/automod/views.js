"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ruleSummary = ruleSummary;
exports.afterChangeLine = afterChangeLine;
exports.actionPermissions = actionPermissions;
exports.actionPermissionWarning = actionPermissionWarning;
exports.findStoredWord = findStoredWord;
exports.automodChoices = automodChoices;
exports.wordListLines = wordListLines;
/**
 * Pure helpers behind /automod's upgraded replies: the one-line "current
 * settings" summary shown after each change, autocomplete choices for the
 * existing words, domains and invite codes, warnings about permissions Aegis
 * lacks for a rule's action, and case-insensitive word lookup.
 */
const discord_js_1 = require("discord.js");
const automodSettings_1 = require("../../../services/automodSettings");
const autocomplete_1 = require("../../../utils/autocomplete");
const ACTION_LABELS = { delete: "delete", warn: "delete + warn", timeout: "delete + timeout" };
function isRuleKey(value) {
    return value !== null && value in automodSettings_1.RULE_LABELS;
}
/** One line describing a rule as it is now, e.g. "Spam filter: ✅ on · 5 msg / 5s · delete + timeout (5 min)". */
function ruleSummary(cfg, key) {
    const rule = cfg[key];
    const state = rule.enabled ? "✅ on" : "❌ off";
    const action = `${ACTION_LABELS[rule.action] ?? rule.action}${rule.action === "timeout" ? ` (${cfg.timeoutMinutes} min)` : ""}`;
    const detail = {
        words: `${cfg.words.list.length} word(s)`,
        links: `${cfg.links.allowedDomains.length} allowed domain(s)`,
        invites: `${cfg.invites.allowedCodes.length} allowed invite(s)`,
        mentions: `limit ${cfg.mentions.threshold}`,
        spam: `${cfg.spam.maxMessages} msg / ${cfg.spam.windowSeconds}s`,
        duplicates: `${cfg.duplicates.maxRepeats} copies / ${cfg.duplicates.windowSeconds}s`,
        caps: `${cfg.caps.threshold}% caps`,
        emoji: `over ${cfg.emoji.maxEmoji} emoji${cfg.emoji.zalgo ? ", zalgo" : ""}`,
    };
    const exempt = (rule.exemptRoleIds?.length ?? 0) + (rule.exemptChannelIds?.length ?? 0);
    return `**${automodSettings_1.RULE_LABELS[key]}:** ${state} · ${detail[key]} · ${action}${exempt ? ` · ${exempt} own exemption(s)` : ""}`;
}
/** The "Now:" line after a change to `group` (or the timeout length when group is null). */
function afterChangeLine(cfg, group) {
    if (isRuleKey(group))
        return `\n> Now: ${ruleSummary(cfg, group)}`;
    return `\n> Now: timeouts last **${cfg.timeoutMinutes} minute(s)**.`;
}
/** Server-wide permissions a rule's action needs from Aegis. */
function actionPermissions(action) {
    const out = [[discord_js_1.PermissionFlagsBits.ManageMessages, "Manage Messages"]];
    if (action === "timeout")
        out.push([discord_js_1.PermissionFlagsBits.ModerateMembers, "Timeout Members"]);
    return out;
}
/**
 * A warning when Aegis lacks what an enabled rule's action needs, or "".
 * The setting is still saved; the rule just can't act until it's fixed.
 */
function actionPermissionWarning(perms, enabled, action, label) {
    if (!perms || !enabled)
        return "";
    const missing = actionPermissions(action).filter(([bit]) => !perms.has(bit)).map(([, name]) => name);
    return missing.length
        ? `\n⚠️ Aegis lacks **${missing.join("**, **")}**, so the ${label.toLowerCase()} can't act yet. Give Aegis's role ${missing.length > 1 ? "them" : "it"} in Server Settings → Roles.`
        : "";
}
/** The stored spelling of a blocked word, matched without case; null when absent. */
function findStoredWord(list, input) {
    const q = input.trim().toLowerCase();
    return list.find(w => w.toLowerCase() === q) ?? null;
}
/** Autocomplete for /automod words remove, links unallow and invites unallow. */
function automodChoices(cfg, option, query) {
    const list = option === "word" ? cfg.words.list : option === "domain" ? cfg.links.allowedDomains : option === "code" ? cfg.invites.allowedCodes : [];
    return (0, autocomplete_1.rankChoices)(list.map(v => ({ name: v, value: v })), query);
}
/** Numbered lines for /automod words list. Words are shown in code spans so markdown can't break the list. */
function wordListLines(list) {
    return [...list]
        .sort((a, b) => a.localeCompare(b))
        .map((w, i) => `${i + 1}. \`${w.replace(/`/g, "ˋ")}\``);
}
