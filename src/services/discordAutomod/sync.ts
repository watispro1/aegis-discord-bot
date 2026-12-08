/**
 * Brings a server's Thalor-owned Discord AutoMod rules in line with a plan:
 * deletes what is no longer wanted, edits what changed, creates what is
 * missing. Running it twice changes nothing the second time.
 *
 * "Thalor-owned" means Discord reports Thalor as the rule's creator. Rules made
 * by people or other bots are never edited or deleted; when one already holds
 * a slot Discord allows only once (spam, mention spam …), Thalor skips its own.
 */
import { LEGACY_RULE_PREFIX, RULE_PREFIX, triggerLimit, type DesiredRule, type NativePlan, type RuleBody } from "./plan";

/** A rule as Discord's API returns it (the fields Thalor reads). */
export interface ApiRule extends RuleBody {
  id: string;
  creator_id: string;
}

/** The four calls the sync makes. The Discord adapter wraps the REST client; tests pass a fake. */
export interface RulesApi {
  list(): Promise<ApiRule[]>;
  create(body: RuleBody, reason: string): Promise<ApiRule>;
  edit(ruleId: string, body: Partial<RuleBody>, reason: string): Promise<ApiRule>;
  remove(ruleId: string, reason: string): Promise<void>;
}

export type FailureKind = "missing_permission" | "rate_limited" | "invalid" | "unknown";

/** A failed call, classified. Thrown by adapters; anything else is "unknown". */
export class RuleApiError extends Error {
  constructor(readonly kind: FailureKind, message: string, readonly retryAfterSeconds: number | null = null) {
    super(message);
    this.name = "RuleApiError";
  }
}

export interface SyncResult {
  created: number;
  updated: number;
  deleted: number;
  unchanged: number;
  /** Rule ID per slot after the run (only rules that exist in Discord). */
  ruleIds: Record<string, string>;
  /** Plain sentences: plan notes plus anything skipped. */
  notes: string[];
  /** Set when the run stopped early; what was done before it still counts. */
  failure: { kind: FailureKind; message: string } | null;
}

const sorted = (list: readonly unknown[] | undefined) => [...(list ?? [])].map(String).sort();

/** The parts of a rule Thalor sets, in a form two rules can be compared by. */
function fingerprint(rule: RuleBody): string {
  const m = rule.trigger_metadata ?? {};
  const meta = {
    keyword_filter: sorted(m.keyword_filter as unknown[]),
    regex_patterns: sorted(m.regex_patterns as unknown[]),
    allow_list: sorted(m.allow_list as unknown[]),
    presets: sorted(m.presets as unknown[]),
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

export function sameRule(a: RuleBody, b: RuleBody): boolean {
  return fingerprint(a) === fingerprint(b);
}

/** The fields a PATCH may carry: the trigger type can't change in place. */
function patchBody(body: RuleBody): Partial<RuleBody> {
  const { trigger_type: _trigger, ...rest } = body;
  return rest;
}

function classify(err: unknown): { kind: FailureKind; message: string } {
  if (err instanceof RuleApiError) return { kind: err.kind, message: err.message };
  return { kind: "unknown", message: err instanceof Error ? err.message : String(err) };
}

/** Whether a failure should stop the whole run (no point trying the next rule). */
const stops = (kind: FailureKind) => kind === "missing_permission" || kind === "rate_limited";

/** Rules this bot created that Thalor may manage: named with the prefix, or recorded in a slot. */
export function ownedRules(rules: readonly ApiRule[], botId: string, stored: Record<string, string> = {}): ApiRule[] {
  const known = new Set(Object.values(stored));
  return rules.filter(r => r.creator_id === botId && (r.name.startsWith(RULE_PREFIX) || r.name.startsWith(LEGACY_RULE_PREFIX) || known.has(r.id)));
}

export async function applyPlan(api: RulesApi, plan: NativePlan, botId: string, stored: Record<string, string>, reason: string): Promise<SyncResult> {
  const result: SyncResult = { created: 0, updated: 0, deleted: 0, unchanged: 0, ruleIds: {}, notes: [...plan.notes], failure: null };
  let existing: ApiRule[];
  try {
    existing = await api.list();
  } catch (err) {
    // Nothing was read, so nothing changed: keep every stored ID.
    result.failure = classify(err);
    result.ruleIds = { ...stored };
    return result;
  }

  const mine = ownedRules(existing, botId, stored);
  const others = existing.filter(r => !mine.includes(r));
  const claimed = new Map<string, ApiRule>();
  for (const want of plan.rules) {
    const free = (r: ApiRule) => ![...claimed.values()].includes(r) && r.trigger_type === want.body.trigger_type;
    const match = mine.find(r => r.id === stored[want.slot] && free(r)) ?? mine.find(r => r.name === want.body.name && free(r));
    if (match) claimed.set(want.slot, match);
  }

  // Deletes first, so their slots are free for the creates below.
  const leftover = mine.filter(r => ![...claimed.values()].includes(r));
  for (const [i, r] of leftover.entries()) {
    try {
      await api.remove(r.id, reason);
      result.deleted++;
    } catch (err) {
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

  const used = new Map<number, number>();
  for (const r of [...others, ...claimed.values()]) used.set(r.trigger_type, (used.get(r.trigger_type) ?? 0) + 1);

  for (const want of plan.rules) {
    const failure = await applyOne(api, want, claimed.get(want.slot) ?? null, others, used, reason, result);
    if (failure) { result.failure = failure; return withKept(result, claimed); }
  }
  return result;
}

/**
 * Keep the stored slot of each rule that is still in Discord after a failed
 * delete, so the next sync or remove can find it even if staff renamed it.
 */
function keepUndeleted(result: SyncResult, stored: Record<string, string>, rules: readonly ApiRule[]): void {
  const ids = new Set(rules.map(r => r.id));
  for (const [slot, id] of Object.entries(stored)) if (ids.has(id) && !result.ruleIds[slot]) result.ruleIds[slot] = id;
}

/** On an early stop, keep the IDs of rules that were matched but not reached yet. */
function withKept(result: SyncResult, claimed: Map<string, ApiRule>): SyncResult {
  for (const [slot, r] of claimed) if (!result.ruleIds[slot]) result.ruleIds[slot] = r.id;
  return result;
}

async function applyOne(
  api: RulesApi, want: DesiredRule, current: ApiRule | null, others: readonly ApiRule[],
  used: Map<number, number>, reason: string, result: SyncResult,
): Promise<{ kind: FailureKind; message: string } | null> {
  try {
    if (current) {
      if (sameRule(current, want.body)) {
        result.unchanged++;
      } else {
        await api.edit(current.id, patchBody(want.body), reason);
        result.updated++;
      }
      result.ruleIds[want.slot] = current.id;
      return null;
    }
    const type = want.body.trigger_type;
    if ((used.get(type) ?? 0) >= triggerLimit(type)) {
      const taken = others.find(r => r.trigger_type === type);
      result.notes.push(taken
        ? `Skipped "${want.body.name}": Discord allows ${triggerLimit(type) === 1 ? "one rule" : `${triggerLimit(type)} rules`} of this kind and "${taken.name}" (not made by Thalor) already uses ${triggerLimit(type) === 1 ? "it" : "the room"}.`
        : `Skipped "${want.body.name}": the server is at Discord's limit for this kind of rule.`);
      return null;
    }
    const made = await api.create(want.body, reason);
    used.set(type, (used.get(type) ?? 0) + 1);
    result.created++;
    result.ruleIds[want.slot] = made.id;
    return null;
  } catch (err) {
    const f = classify(err);
    if (stops(f.kind)) return f;
    result.notes.push(`Couldn't save "${want.body.name}": ${f.message}`);
    if (current) result.ruleIds[want.slot] = current.id;
    return null;
  }
}

/** Delete every Thalor-owned rule. Rules made by anyone else stay. */
export async function removeOwned(api: RulesApi, botId: string, stored: Record<string, string>, reason: string): Promise<SyncResult> {
  return applyPlan(api, { rules: [], notes: [] }, botId, stored, reason);
}
