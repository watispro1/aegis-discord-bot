/** Where a server's native AutoMod choices and rule IDs are kept. */
import { DiscordAutomodStateModel } from "../../database/discordAutomodModels";
import { normalizeNativeSettings, type NativeSettings } from "./plan";

export interface NativeState {
  settings: NativeSettings;
  ruleIds: Record<string, string>;
  lastSyncAt: Date | null;
  lastSyncBy: string | null;
  lastError: string | null;
}

export interface NativeStore {
  get(guildId: string): Promise<NativeState>;
  save(guildId: string, state: NativeState): Promise<void>;
}

const SNOWFLAKE = /^\d{17,20}$/;
const SLOT = /^[a-z]+(?:-\d)?$/;

/** Rule IDs read back from storage: only slot names Thalor uses and real snowflakes. */
export function cleanRuleIds(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  return Object.fromEntries(Object.entries(raw as Record<string, unknown>)
    .filter(([slot, id]) => SLOT.test(slot) && typeof id === "string" && SNOWFLAKE.test(id))) as Record<string, string>;
}

export function emptyNativeState(): NativeState {
  return { settings: normalizeNativeSettings(null), ruleIds: {}, lastSyncAt: null, lastSyncBy: null, lastError: null };
}

export const LEFT_SERVER_NOTE = "Thalor was removed from this server. Discord keeps the rules Thalor made; delete them in Server Settings → AutoMod, or run /automod discord setup after re-adding Thalor to manage them again.";

/**
 * Thalor left the server: turn native rules off and forget their IDs, so no
 * sync runs against a server Thalor is not in. Discord does not delete the
 * rules with the bot, and a bot that has left can't delete them either.
 * Servers that never used native rules get no record.
 */
export async function forgetRulesOnLeave(store: NativeStore, guildId: string): Promise<boolean> {
  const state = await store.get(guildId);
  if (!state.settings.active && !Object.keys(state.ruleIds).length && !state.lastSyncAt) return false;
  state.settings.active = false;
  state.ruleIds = {};
  state.lastError = LEFT_SERVER_NOTE;
  await store.save(guildId, state);
  return true;
}

export function memoryNativeStore(): NativeStore & { rows: Map<string, NativeState> } {
  const rows = new Map<string, NativeState>();
  return {
    rows,
    async get(guildId) { return structuredClone(rows.get(guildId) ?? emptyNativeState()); },
    async save(guildId, state) { rows.set(guildId, structuredClone(state)); },
  };
}

export const mongoNativeStore: NativeStore = {
  async get(guildId) {
    const doc = await DiscordAutomodStateModel.findOne({ guildId }).lean() as Record<string, unknown> | null;
    if (!doc) return emptyNativeState();
    return {
      settings: normalizeNativeSettings(doc as Partial<NativeSettings>),
      ruleIds: cleanRuleIds(doc.ruleIds),
      lastSyncAt: doc.lastSyncAt instanceof Date ? doc.lastSyncAt : null,
      lastSyncBy: typeof doc.lastSyncBy === "string" ? doc.lastSyncBy : null,
      lastError: typeof doc.lastError === "string" ? doc.lastError : null,
    };
  },
  async save(guildId, state) {
    const s = state.settings;
    await DiscordAutomodStateModel.updateOne({ guildId }, {
      $set: {
        active: s.active, kinds: { ...s.kinds }, presets: s.presets, customMessage: s.customMessage,
        ruleIds: cleanRuleIds(state.ruleIds), lastSyncAt: state.lastSyncAt, lastSyncBy: state.lastSyncBy,
        lastError: state.lastError ? state.lastError.slice(0, 300) : null, updatedAt: new Date(),
      },
    }, { upsert: true });
  },
};
