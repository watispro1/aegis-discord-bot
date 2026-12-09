/**
 * Settings export and import for the dashboard (Manage Server / owner only).
 *
 * Export is a JSON snapshot of the guild config and automod rules. Import is
 * strict: the file must be an Thalor export, it may not carry Mongo operators,
 * every value is re-normalised by the same functions the bot uses, and every
 * channel or role it names is checked against this server: hidden or unknown
 * channels and roles the viewer could not pick are dropped with a warning
 * instead of being saved. Pure, so the whole rule set is unit-tested.
 */
import { plainInputProblem } from "../../utils/mongoSafe";
import { normalizeGuildConfig, type GuildConfig, type GuildConfigUpdate } from "../../services/guildConfigNormalize";
import { normalizeEconomyConfig, type EconomyConfig } from "../../services/economyLogic";
import type { AutomodConfig, AutomodRuleKey } from "../../services/automod";
import type { ValidationContext } from "./validation";
import { limitValue, num, type PremiumLimitKey } from "../../config/premium";

export const SETTINGS_FORMAT = "aegis-settings";
export const SETTINGS_FORMAT_VERSION = 1;
/** Largest import accepted (a full blocked-word list is about 60 KB of JSON). */
export const SETTINGS_IMPORT_MAX_CHARS = 200_000;
/** Shape limits for an import: deeper, longer or wider than any real export. */
export const SETTINGS_IMPORT_LIMITS = { maxDepth: 8, maxString: 6_000, maxArray: 1_000, maxKeys: 200 };

export interface SettingsExport {
  format: typeof SETTINGS_FORMAT;
  version: number;
  exportedAt: string;
  source: { guildId: string; guildName: string };
  config: Omit<GuildConfig, "guildId" | "prefix" | "language">;
  automod: Omit<AutomodConfig, "guildId">;
  /** Economy settings only; balances, inventory and shop items are not exported. */
  economy: EconomyConfig;
}

export function exportSettings(guildId: string, guildName: string, config: GuildConfig, automod: AutomodConfig, economy: EconomyConfig, nowMs = Date.now()): SettingsExport {
  const { guildId: _g, prefix: _p, language: _l, ...rest } = config;
  const { guildId: _a, ...rules } = automod;
  return { format: SETTINGS_FORMAT, version: SETTINGS_FORMAT_VERSION, exportedAt: new Date(nowMs).toISOString(), source: { guildId, guildName }, config: rest, automod: rules, economy };
}

export type ImportResult =
  | { ok: true; update: GuildConfigUpdate; automod: Partial<Omit<AutomodConfig, "guildId">> | null; economy: EconomyConfig | null; warnings: string[] }
  | { ok: false; error: string };

/** Automod rule keys in an export (the AUTOMOD_RULE_KEYS list, repeated so this file stays free of Mongo imports). */
const IMPORT_RULE_KEYS = ["words", "links", "mentions", "spam", "caps", "invites", "duplicates", "emoji"] as const satisfies readonly AutomodRuleKey[];

function rec(v: unknown): Record<string, unknown> {
  return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {};
}

export function parseSettingsImport(text: string, ctx: ValidationContext): ImportResult {
  if (typeof text !== "string" || !text.trim()) return { ok: false, error: "Paste the contents of an Thalor settings export, or choose the file." };
  if (text.length > SETTINGS_IMPORT_MAX_CHARS) return { ok: false, error: `That file is too large (over ${SETTINGS_IMPORT_MAX_CHARS.toLocaleString("en-US")} characters).` };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch { return { ok: false, error: "That is not valid JSON. Use the file the Export button downloads." }; }
  const problem = plainInputProblem(raw, SETTINGS_IMPORT_LIMITS);
  if (problem) {
    return { ok: false, error: problem.endsWith("key Thalor does not accept")
      ? "That file contains keys Thalor does not accept (names starting with $ or containing dots)."
      : `That file is not a valid Thalor export (${problem.slice(0, 120)}).` };
  }
  const doc = rec(raw);
  if (doc.format !== SETTINGS_FORMAT) return { ok: false, error: "That is not an Thalor settings export." };
  if (doc.version !== SETTINGS_FORMAT_VERSION) return { ok: false, error: `Unsupported export version (expected ${SETTINGS_FORMAT_VERSION}).` };

  const warnings: string[] = [];
  const cfg = normalizeGuildConfig("import", rec(doc.config) as never);
  const channelOk = (id: string | null | undefined, label: string): string | null => {
    if (!id) return null;
    if (ctx.hiddenChannelIds?.has(id)) { warnings.push(`${label}: Thalor can't see that channel here, so it was left empty.`); return null; }
    if (!ctx.textChannelIds.has(id)) { warnings.push(`${label}: that channel does not exist in this server, so it was left empty.`); return null; }
    return id;
  };
  const roleOk = (id: string | null | undefined, label: string): string | null => {
    if (!id) return null;
    const r = ctx.roles.get(id);
    if (!r) { warnings.push(`${label}: that role does not exist in this server, so it was left empty.`); return null; }
    if (!r.assignable || r.aboveViewer) { warnings.push(`${label}: that role is above Thalor or above your highest role, so it was left empty.`); return null; }
    return id;
  };

  const logChannels = cfg.logChannels
    ? Object.fromEntries(Object.entries(cfg.logChannels).flatMap(([k, v]) => { const ok = channelOk(v, `Log channel for ${k}`); return ok ? [[k, ok]] : []; }))
    : null;
  const incident = cfg.incident!;
  const keepChannels = (ids: string[], label: string) => ids.filter(id => channelOk(id, label) !== null);
  const update: GuildConfigUpdate = {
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
  if (update.loggingEnabled && !update.loggingChannelId) warnings.push("Logging stays on but has no channel yet; pick one on the Logging page.");
  if (update.welcomeEnabled && !update.welcomeChannelId) warnings.push("Welcome messages stay on but have no channel yet; pick one on the Welcome page.");

  let automod: Partial<Omit<AutomodConfig, "guildId">> | null = null;
  if (doc.automod !== undefined) {
    const a = rec(doc.automod);
    const channelHere = (id: unknown): id is string => typeof id === "string" && ctx.textChannelIds.has(id) && !ctx.hiddenChannelIds?.has(id);
    const roleHere = (id: unknown): id is string => typeof id === "string" && ctx.roles.has(id);
    let dropped = 0;
    const keep = (list: unknown, ok: (id: unknown) => id is string): string[] => {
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
      if (!rule || typeof rule !== "object" || Array.isArray(rule)) return [key, rule];
      const r = rule as Record<string, unknown>;
      return [key, {
        ...r,
        ...(r.exemptChannelIds !== undefined ? { exemptChannelIds: keep(r.exemptChannelIds, channelHere) } : {}),
        ...(r.exemptRoleIds !== undefined ? { exemptRoleIds: keep(r.exemptRoleIds, roleHere) } : {}),
      }];
    }));
    if (dropped > 0) warnings.push(`Automod: ${dropped} exempt channel(s) or role(s) don't exist in this server and were skipped.`);
    capImportedLists(rules, ctx.premium === true, warnings);
    // updateAutomodConfig re-normalises every rule (actions, thresholds, word list caps).
    automod = {
      ...rules,
      ...(a.timeoutMinutes !== undefined ? { timeoutMinutes: a.timeoutMinutes } : {}),
      exemptChannelIds, exemptRoleIds,
    } as Partial<Omit<AutomodConfig, "guildId">>;
  }
  const economy = doc.economy === undefined ? null : normalizeEconomyConfig(rec(doc.economy));
  return { ok: true, update, automod, economy, warnings };
}

/** List fields an import can fill whose size Premium raises: rule, field, limit, what an entry is called. */
const CAPPED_LISTS: ReadonlyArray<[string, string, PremiumLimitKey, string]> = [
  ["words", "list", "automodWords", "blocked words"],
  ["links", "allowedDomains", "automodAllowlist", "allowed domains"],
  ["invites", "allowedCodes", "automodAllowlist", "allowed invites"],
];

/**
 * Keep imported automod lists within this server's caps, so a file exported
 * from a Premium server can't lift a free server past its limits. The first
 * entries are kept, as they would be on the automod page.
 */
function capImportedLists(rules: Record<string, unknown>, premium: boolean, warnings: string[]): void {
  for (const [key, field, limit, noun] of CAPPED_LISTS) {
    const rule = rules[key];
    if (!rule || typeof rule !== "object" || Array.isArray(rule)) continue;
    const list = (rule as Record<string, unknown>)[field];
    const cap = limitValue(limit, premium);
    if (!Array.isArray(list) || list.length <= cap) continue;
    rules[key] = { ...(rule as Record<string, unknown>), [field]: list.slice(0, cap) };
    warnings.push(`Automod: this server keeps up to ${num(cap)} ${noun}, so the first ${num(cap)} of ${num(list.length)} were imported.`);
  }
}
