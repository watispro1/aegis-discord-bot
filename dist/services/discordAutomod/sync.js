"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RuleApiError = void 0;
exports.sameRule = sameRule;
exports.ownedRules = ownedRules;
exports.applyPlan = applyPlan;
exports.removeOwned = removeOwned;
/**
 * Brings a server's Aegis-owned Discord AutoMod rules in line with a plan:
 * deletes what is no longer wanted, edits what changed, creates what is
 * missing. Running it twice changes nothing the second time.
 *
 * "Aegis-owned" means Discord reports Aegis as the rule's creator. Rules made
 * by people or other bots are never edited or deleted; when one already holds
 * a slot Discord allows only once (spam, mention spam …), Aegis skips its own.
 */
const plan_1 = require("./plan");
/** A failed call, classified. Thrown by adapters; anything else is "unknown". */
class RuleApiError extends Error {
    kind;
    retryAfterSeconds;
    constructor(kind, message, retryAfterSeconds = null) {
        super(message);
        this.kind = kind;
        this.retryAfterSeconds = retryAfterSeconds;
        this.name = "RuleApiError";
    }
}
exports.RuleApiError = RuleApiError;
const sorted = (list) => [...(list ?? [])].map(String).sort();
/** The parts of a rule Aegis sets, in a form two rules can be compared by. */
function fingerprint(rule) {
    const m = rule.trigger_metadata ?? {};
    const meta = {
        keyword_filter: sorted(m.keyword_filter),
        regex_patterns: sorted(m.regex_patterns),
        allow_list: sorted(m.allow_list),
        presets: sorted(m.presets),
        mention_total_limit: m.mention_total_limit ?? null,
        mention_raid_protection_enabled: m.mention_raid_protection_enabled ?? null,
    };
    const actions = (rule.actions ?? []).map(a => ({
        type: a.type,
        channel_id: a.metadata?.channel_id ?? null,
        duration_seconds: a.metadata?.duration_seconds ?? null,
        custom_message: a.metadata?.custom_message ?? null,
    })).sort((a, b) => a.type - b.type);
    return JSON.stringify([rule.name, rule.event_type, meta, actions, rule.enabled, sorted(rule.exempt_roles), sorted(rule.exempt_channels)]);
}
function sameRule(a, b) {
    return fingerprint(a) === fingerprint(b);
}
/** The fields a PATCH may carry: the trigger type can't change in place. */
function patchBody(body) {
    const { trigger_type: _trigger, ...rest } = body;
    return rest;
}
function classify(err) {
    if (err instanceof RuleApiError)
        return { kind: err.kind, message: err.message };
    return { kind: "unknown", message: err instanceof Error ? err.message : String(err) };
}
/** Whether a failure should stop the whole run (no point trying the next rule). */
const stops = (kind) => kind === "missing_permission" || kind === "rate_limited";
/** Rules this bot created that Aegis may manage: named with the prefix, or recorded in a slot. */
function ownedRules(rules, botId, stored = {}) {
    const known = new Set(Object.values(stored));
    return rules.filter(r => r.creator_id === botId && (r.name.startsWith(plan_1.RULE_PREFIX) || known.has(r.id)));
}
async function applyPlan(api, plan, botId, stored, reason) {
    const result = { created: 0, updated: 0, deleted: 0, unchanged: 0, ruleIds: {}, notes: [...plan.notes], failure: null };
    let existing;
    try {
        existing = await api.list();
    }
    catch (err) {
        // Nothing was read, so nothing changed: keep every stored ID.
        result.failure = classify(err);
        result.ruleIds = { ...stored };
        return result;
    }
    const mine = ownedRules(existing, botId, stored);
    const others = existing.filter(r => !mine.includes(r));
    const claimed = new Map();
    for (const want of plan.rules) {
        const free = (r) => ![...claimed.values()].includes(r) && r.trigger_type === want.body.trigger_type;
        const match = mine.find(r => r.id === stored[want.slot] && free(r)) ?? mine.find(r => r.name === want.body.name && free(r));
        if (match)
            claimed.set(want.slot, match);
    }
    // Deletes first, so their slots are free for the creates below.
    const leftover = mine.filter(r => ![...claimed.values()].includes(r));
    for (const [i, r] of leftover.entries()) {
        try {
            await api.remove(r.id, reason);
            result.deleted++;
        }
        catch (err) {
            const f = classify(err);
            if (stops(f.kind)) {
                result.failure = f;
                keepUndeleted(result, stored, leftover.slice(i));
                return withKept(result, claimed);
            }
            result.notes.push(`Couldn't remove "${r.name}": ${f.message}`);
            keepUndeleted(result, stored, [r]);
        }
    }
    const used = new Map();
    for (const r of [...others, ...claimed.values()])
        used.set(r.trigger_type, (used.get(r.trigger_type) ?? 0) + 1);
    for (const want of plan.rules) {
        const failure = await applyOne(api, want, claimed.get(want.slot) ?? null, others, used, reason, result);
        if (failure) {
            result.failure = failure;
            return withKept(result, claimed);
        }
    }
    return result;
}
/**
 * Keep the stored slot of each rule that is still in Discord after a failed
 * delete, so the next sync or remove can find it even if staff renamed it.
 */
function keepUndeleted(result, stored, rules) {
    const ids = new Set(rules.map(r => r.id));
    for (const [slot, id] of Object.entries(stored))
        if (ids.has(id) && !result.ruleIds[slot])
            result.ruleIds[slot] = id;
}
/** On an early stop, keep the IDs of rules that were matched but not reached yet. */
function withKept(result, claimed) {
    for (const [slot, r] of claimed)
        if (!result.ruleIds[slot])
            result.ruleIds[slot] = r.id;
    return result;
}
async function applyOne(api, want, current, others, used, reason, result) {
    try {
        if (current) {
            if (sameRule(current, want.body)) {
                result.unchanged++;
            }
            else {
                await api.edit(current.id, patchBody(want.body), reason);
                result.updated++;
            }
            result.ruleIds[want.slot] = current.id;
            return null;
        }
        const type = want.body.trigger_type;
        if ((used.get(type) ?? 0) >= (0, plan_1.triggerLimit)(type)) {
            const taken = others.find(r => r.trigger_type === type);
            result.notes.push(taken
                ? `Skipped "${want.body.name}": Discord allows ${(0, plan_1.triggerLimit)(type) === 1 ? "one rule" : `${(0, plan_1.triggerLimit)(type)} rules`} of this kind and "${taken.name}" (not made by Aegis) already uses ${(0, plan_1.triggerLimit)(type) === 1 ? "it" : "the room"}.`
                : `Skipped "${want.body.name}": the server is at Discord's limit for this kind of rule.`);
            return null;
        }
        const made = await api.create(want.body, reason);
        used.set(type, (used.get(type) ?? 0) + 1);
        result.created++;
        result.ruleIds[want.slot] = made.id;
        return null;
    }
    catch (err) {
        const f = classify(err);
        if (stops(f.kind))
            return f;
        result.notes.push(`Couldn't save "${want.body.name}": ${f.message}`);
        if (current)
            result.ruleIds[want.slot] = current.id;
        return null;
    }
}
/** Delete every Aegis-owned rule. Rules made by anyone else stay. */
async function removeOwned(api, botId, stored, reason) {
    return applyPlan(api, { rules: [], notes: [] }, botId, stored, reason);
}
