/** An in-memory Discord AutoMod rules API for the native AutoMod tests. */
import { RuleApiError, type ApiRule, type RulesApi } from "../../src/services/discordAutomod/sync";
import type { RuleBody } from "../../src/services/discordAutomod/plan";

export const BOT_ID = "900000000000000001";
export const HUMAN_ID = "900000000000000002";

export interface FakeApi extends RulesApi {
  rules: ApiRule[];
  calls: { create: number; edit: number; remove: number; list: number };
  reasons: string[];
  /** Throw this from the next write call(s). */
  failWrites: RuleApiError | null;
  failList: RuleApiError | null;
}

export function fakeApi(initial: ApiRule[] = []): FakeApi {
  let next = 1000;
  const api: FakeApi = {
    rules: initial.map(r => structuredClone(r)),
    calls: { create: 0, edit: 0, remove: 0, list: 0 },
    reasons: [],
    failWrites: null,
    failList: null,
    async list() {
      api.calls.list++;
      if (api.failList) throw api.failList;
      return structuredClone(api.rules);
    },
    async create(body: RuleBody, reason: string) {
      if (api.failWrites) throw api.failWrites;
      api.calls.create++;
      api.reasons.push(reason);
      const rule: ApiRule = { ...structuredClone(body), id: `80000000000000${next++}`, creator_id: BOT_ID };
      api.rules.push(rule);
      return structuredClone(rule);
    },
    async edit(id: string, body: Partial<RuleBody>, reason: string) {
      if (api.failWrites) throw api.failWrites;
      api.calls.edit++;
      api.reasons.push(reason);
      const rule = api.rules.find(r => r.id === id);
      if (!rule) throw new RuleApiError("invalid", "Unknown rule");
      Object.assign(rule, structuredClone(body));
      return structuredClone(rule);
    },
    async remove(id: string, reason: string) {
      if (api.failWrites) throw api.failWrites;
      api.calls.remove++;
      api.reasons.push(reason);
      api.rules = api.rules.filter(r => r.id !== id);
    },
  };
  return api;
}

/** A rule someone else made in the server. */
export function humanRule(id: string, name: string, triggerType: number): ApiRule {
  return {
    id, name, creator_id: HUMAN_ID, event_type: 1, trigger_type: triggerType, trigger_metadata: {},
    actions: [{ type: 1 }], enabled: true, exempt_roles: [], exempt_channels: [],
  };
}
