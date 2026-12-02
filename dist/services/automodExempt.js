"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXEMPT_SCOPE_CHOICES = void 0;
exports.parseScope = parseScope;
exports.editExemption = editExemption;
exports.perRuleExemptionLines = perRuleExemptionLines;
/**
 * /automod exempt: global or per-rule role and channel exemptions. Pure list
 * edits (tested) plus the text shown in /automod status.
 */
const automod_1 = require("./automod");
exports.EXEMPT_SCOPE_CHOICES = [
    { name: "All rules", value: "all" },
    { name: "Blocked words", value: "words" },
    { name: "Links", value: "links" },
    { name: "Mention spam", value: "mentions" },
    { name: "Message spam", value: "spam" },
    { name: "Caps and floods", value: "caps" },
    { name: "Invites", value: "invites" },
    { name: "Duplicate messages", value: "duplicates" },
    { name: "Emoji and zalgo", value: "emoji" },
];
const SCOPE_LABEL = Object.fromEntries(exports.EXEMPT_SCOPE_CHOICES.map(c => [c.value, c.name]));
function parseScope(raw) {
    return raw && automod_1.AUTOMOD_RULE_KEYS.includes(raw) ? raw : "all";
}
/** Add or remove one role/channel from the global list or one rule's list. Returns only the part of the config that changes. */
function editExemption(config, scope, kind, id, add) {
    const field = kind === "role" ? "exemptRoleIds" : "exemptChannelIds";
    const mention = kind === "role" ? `<@&${id}>` : `<#${id}>`;
    const current = scope === "all" ? config[field] : config[scope][field] ?? [];
    const where = scope === "all" ? "all automod rules" : `the ${SCOPE_LABEL[scope].toLowerCase()} rule`;
    if (add && current.includes(id))
        return { ok: false, message: `❌ ${mention} is already exempt from ${where}.` };
    if (!add && !current.includes(id))
        return { ok: false, message: `❌ ${mention} isn't exempt from ${where}.` };
    if (add && scope !== "all" && current.length >= automod_1.MAX_EXEMPTIONS)
        return { ok: false, message: `❌ A rule can exempt at most ${automod_1.MAX_EXEMPTIONS} ${kind}s. Remove one first.` };
    const next = add ? [...current, id] : current.filter(x => x !== id);
    const patch = scope === "all" ? { [field]: next } : { [scope]: { ...config[scope], [field]: next } };
    return {
        ok: true,
        patch: patch,
        message: add ? `✅ ${mention} now bypasses ${where}.` : `✅ ${mention} no longer bypasses ${where}.`,
    };
}
/** One line per rule that has its own exemptions, for /automod status. */
function perRuleExemptionLines(config) {
    return automod_1.AUTOMOD_RULE_KEYS.flatMap(key => {
        const r = config[key];
        const bits = [...(r.exemptRoleIds ?? []).map(id => `<@&${id}>`), ...(r.exemptChannelIds ?? []).map(id => `<#${id}>`)];
        return bits.length ? [`**${SCOPE_LABEL[key]}:** ${bits.join(", ")}`] : [];
    });
}
