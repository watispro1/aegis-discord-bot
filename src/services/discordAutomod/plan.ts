/**
 * Turns Thalor's automod settings into Discord-native AutoMod rules: the rule
 * bodies Thalor wants in a server, before any API call. Pure, so the mapping
 * and Discord's limits are tested without a client.
 *
 * Discord limits followed here (Auto Moderation API docs):
 * - per server: 6 keyword rules, and 1 each of spam, keyword preset, mention
 *   spam and member profile;
 * - keyword rules: up to 1000 keywords of at most 60 characters, 10 regex
 *   patterns of at most 260 characters, 100 allow-list entries;
 * - 20 exempt roles and 50 exempt channels per rule;
 * - timeouts only on keyword and mention-spam rules, at most 28 days;
 * - a block message's custom text is at most 150 characters.
 */
import { plural } from "../../utils/format";
import type { AutomodConfig, AutomodRuleKey } from "../automod";

export type NativeKind = "presets" | "spam" | "mentions" | "invites" | "words" | "profile";
export const NATIVE_KINDS: readonly NativeKind[] = ["presets", "spam", "mentions", "invites", "words", "profile"];

export const TRIGGER = { keyword: 1, spam: 3, preset: 4, mentionSpam: 5, memberProfile: 6 } as const;
export const ACTION = { block: 1, alert: 2, timeout: 3, blockInteraction: 4 } as const;
export const EVENT = { messageSend: 1, memberUpdate: 2 } as const;
/** Discord keyword presets. */
export const PRESET = { profanity: 1, sexualContent: 2, slurs: 3 } as const;

export const LIMITS = {
  keywordRules: 6,
  keywords: 1000,
  keywordLength: 60,
  keywordAllowList: 100,
  exemptRoles: 20,
  exemptChannels: 50,
  timeoutSeconds: 2_419_200,
  customMessage: 150,
} as const;

/** How many rules of each trigger type Discord allows in one server. */
export function triggerLimit(triggerType: number): number {
  return triggerType === TRIGGER.keyword ? LIMITS.keywordRules : 1;
}

/** Every rule Thalor creates starts with this, so staff can tell them apart in Server Settings. */
export const RULE_PREFIX = "Thalor: ";
/** Prefix of rules made before the rename to Thalor; still recognised as ours so live rules keep syncing. */
export const LEGACY_RULE_PREFIX = "Aegis: ";

export const KIND_LABELS: Record<NativeKind, string> = {
  presets: "Harmful language (Discord's profanity, sexual content and slur lists)",
  spam: "Suspected spam (Discord's spam detection)",
  mentions: "Mention spam and mention raids",
  invites: "Invite links to other servers",
  words: "Your blocked words",
  profile: "Member names (blocked words and staff impersonation in names)",
};

export interface NativeSettings {
  /** False after the rules were removed. */
  active: boolean;
  kinds: Record<NativeKind, boolean>;
  presets: number[];
  customMessage: string | null;
}

/** What `/automod discord setup` creates: everything except the member-name rule, which can lock members out until they rename. */
export const RECOMMENDED_KINDS: Record<NativeKind, boolean> = {
  presets: true, spam: true, mentions: true, invites: true, words: true, profile: false,
};

export const DEFAULT_PRESETS: readonly number[] = [PRESET.profanity, PRESET.sexualContent, PRESET.slurs];
export const DEFAULT_CUSTOM_MESSAGE = "This message was blocked by the server's AutoMod.";

export function defaultNativeSettings(): NativeSettings {
  return { active: false, kinds: { ...RECOMMENDED_KINDS }, presets: [...DEFAULT_PRESETS], customMessage: null };
}

/** Clean a stored record (or a partial one) into settings. */
export function normalizeNativeSettings(raw: Partial<NativeSettings> | null | undefined): NativeSettings {
  const base = defaultNativeSettings();
  const kinds = { ...base.kinds };
  for (const k of NATIVE_KINDS) if (typeof raw?.kinds?.[k] === "boolean") kinds[k] = raw.kinds[k];
  const presets = Array.isArray(raw?.presets)
    ? [...new Set(raw.presets.map(Number).filter(p => p === 1 || p === 2 || p === 3))].sort()
    : base.presets;
  const message = typeof raw?.customMessage === "string" ? raw.customMessage.trim().slice(0, LIMITS.customMessage) : "";
  return { active: raw?.active === true, kinds, presets, customMessage: message || null };
}

/** What the planner needs to know about the server itself. */
export interface GuildFacts {
  /** Thalor holds Moderate Members, which Discord requires for a timeout action. */
  botCanTimeout: boolean;
  /** The log channel for automod alerts, already checked to be a text channel. */
  alertChannelId: string | null;
  /** Staff roles to exempt (ModMail staff, roles with moderation permissions). */
  staffRoleIds: string[];
  /** The server's own invite codes (vanity first), allowed by the invite rule. */
  ownInviteCodes: string[];
}

export interface RuleBody {
  name: string;
  event_type: number;
  trigger_type: number;
  trigger_metadata: Record<string, unknown>;
  actions: Array<{ type: number; metadata?: Record<string, unknown> }>;
  enabled: boolean;
  exempt_roles: string[];
  exempt_channels: string[];
}

export interface DesiredRule {
  /** Stable key for the rule ID in the database: "words-1", "invites", "spam" … */
  slot: string;
  kind: NativeKind;
  body: RuleBody;
}

export interface NativePlan {
  rules: DesiredRule[];
  /** Things the plan left out and why, in plain sentences. */
  notes: string[];
}

/** Invite links on Discord's own domains; Rust regex, case-insensitive. */
export const INVITE_PATTERN = String.raw`(?i)(discord(app)?\.com/invite|discord\.gg|dsc\.gg)/[a-z0-9-]+`;

/** Names that pretend to be Discord or its staff, for the member-name rule. */
export const IMPERSONATION_KEYWORDS: readonly string[] = [
  "*discord staff*", "*discord support*", "*discord moderator*", "*discord admin*", "*trust and safety*", "*system message*",
];

/** Which Thalor rule supplies each native rule's own exemptions and action. */
const SOURCE_RULE: Record<NativeKind, AutomodRuleKey | null> = {
  presets: "words", spam: "spam", mentions: "mentions", invites: "invites", words: "words", profile: null,
};

/** A blocked word as a Discord keyword: Thalor matches anywhere in a message, so it gets wildcards on both sides. */
export function toKeyword(word: string): string | null {
  const w = word.trim().toLowerCase();
  if (!w || w.includes("*")) return null;
  const keyword = `*${w}*`;
  return keyword.length <= LIMITS.keywordLength ? keyword : null;
}

/** Split into chunks of `size`. */
function chunk<T>(list: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

const unique = (ids: readonly string[]) => [...new Set(ids)];

/**
 * A native rule's exempt roles and channels. Configured exemptions (global, then
 * the rule's own) come before the staff roles Thalor adds, so Discord's cap drops
 * the automatic ones first. Anything still over the cap is recorded in `capped`
 * (message to the rules it applies to) so the plan can report it once.
 */
type CapNotes = Map<string, string[]>;

function exemptions(config: AutomodConfig, kind: NativeKind, facts: GuildFacts, capped?: CapNotes): { roles: string[]; channels: string[] } {
  const source = SOURCE_RULE[kind];
  const rule = source ? config[source] : null;
  const configured = unique([...config.exemptRoleIds, ...(rule?.exemptRoleIds ?? [])]);
  const allRoles = unique([...configured, ...facts.staffRoleIds]);
  const allChannels = kind === "profile" ? [] : unique([...config.exemptChannelIds, ...(rule?.exemptChannelIds ?? [])]);
  const roles = allRoles.slice(0, LIMITS.exemptRoles);
  const channels = allChannels.slice(0, LIMITS.exemptChannels);
  if (capped) {
    const add = (message: string) => capped.set(message, [...(capped.get(message) ?? []), kind]);
    const droppedConfigured = configured.slice(LIMITS.exemptRoles);
    const droppedStaff = allRoles.length - roles.length - droppedConfigured.length;
    if (droppedConfigured.length) {
      add(`Discord allows ${LIMITS.exemptRoles} exempt roles per rule, so these exempt roles are not exempt there: ${droppedConfigured.map(id => `<@&${id}>`).join(", ")}.`);
    }
    if (droppedStaff > 0) add(`${plural(droppedStaff, "staff role")} ${droppedStaff === 1 ? "was" : "were"} left out of Discord's ${LIMITS.exemptRoles}-role exemption list to keep your configured exemptions.`);
    if (allChannels.length > channels.length) {
      add(`Discord allows ${LIMITS.exemptChannels} exempt channels per rule, so ${plural(allChannels.length - channels.length, "exempt channel")} ${allChannels.length - channels.length === 1 ? "was" : "were"} left out.`);
    }
  }
  return { roles, channels };
}

/** One note per distinct cap problem, naming the rules it affects. */
function capNotes(capped: CapNotes): string[] {
  return [...capped].map(([message, kinds]) => {
    const names = unique(kinds).map(k => KIND_LABELS[k as NativeKind].split(" (")[0]);
    return `${names.join(", ")}: ${message}`;
  });
}

function messageActions(config: AutomodConfig, kind: NativeKind, facts: GuildFacts, message: string): RuleBody["actions"] {
  const actions: RuleBody["actions"] = [{ type: ACTION.block, metadata: { custom_message: message } }];
  if (facts.alertChannelId) actions.push({ type: ACTION.alert, metadata: { channel_id: facts.alertChannelId } });
  const source = SOURCE_RULE[kind];
  const canTimeout = kind === "words" || kind === "invites" || kind === "mentions";
  if (canTimeout && source && config[source].action === "timeout" && facts.botCanTimeout) {
    const seconds = Math.max(60, Math.min(config.timeoutMinutes * 60, LIMITS.timeoutSeconds));
    actions.push({ type: ACTION.timeout, metadata: { duration_seconds: seconds } });
  }
  return actions;
}

function rule(slot: string, kind: NativeKind, name: string, trigger: number, metadata: Record<string, unknown>, actions: RuleBody["actions"], ex: { roles: string[]; channels: string[] }, event: number = EVENT.messageSend): DesiredRule {
  return {
    slot, kind,
    body: {
      name: `${RULE_PREFIX}${name}`.slice(0, 100),
      event_type: event, trigger_type: trigger, trigger_metadata: metadata,
      actions, enabled: true, exempt_roles: ex.roles, exempt_channels: ex.channels,
    },
  };
}

/** The native rules Thalor wants in a server. Rules are ordered presets, spam, mentions, invites, words, profile. */
export function buildNativePlan(config: AutomodConfig, settings: NativeSettings, facts: GuildFacts): NativePlan {
  const rules: DesiredRule[] = [];
  const notes: string[] = [];
  if (!settings.active) return { rules, notes };
  const message = settings.customMessage ?? DEFAULT_CUSTOM_MESSAGE;
  const on = settings.kinds;
  const capped: CapNotes = new Map();

  if (on.presets && settings.presets.length) {
    rules.push(rule("presets", "presets", "Harmful language", TRIGGER.preset, { presets: [...settings.presets], allow_list: [] },
      messageActions(config, "presets", facts, message), exemptions(config, "presets", facts, capped)));
  }
  if (on.spam) {
    rules.push(rule("spam", "spam", "Suspected spam", TRIGGER.spam, {}, messageActions(config, "spam", facts, message), exemptions(config, "spam", facts, capped)));
  }
  if (on.mentions) {
    const limit = Math.max(1, Math.min(50, config.mentions.threshold));
    rules.push(rule("mentions", "mentions", "Mention spam", TRIGGER.mentionSpam,
      { mention_total_limit: limit, mention_raid_protection_enabled: true },
      messageActions(config, "mentions", facts, message), exemptions(config, "mentions", facts, capped)));
  }

  let keywordRules = 0;
  if (on.invites) {
    const codes = unique([...facts.ownInviteCodes, ...config.invites.allowedCodes].map(c => c.toLowerCase()));
    const allow = codes.flatMap(c => [`*discord.gg/${c}`, `*/invite/${c}`]).filter(k => k.length <= LIMITS.keywordLength);
    if (allow.length > LIMITS.keywordAllowList) notes.push(`Only the first ${LIMITS.keywordAllowList / 2} allowed invite codes fit in Discord's invite rule.`);
    rules.push(rule("invites", "invites", "Invite links", TRIGGER.keyword,
      { keyword_filter: [], regex_patterns: [INVITE_PATTERN], allow_list: allow.slice(0, LIMITS.keywordAllowList) },
      messageActions(config, "invites", facts, message), exemptions(config, "invites", facts, capped)));
    keywordRules++;
  }

  const keywords = unique(config.words.list.map(toKeyword).filter((k): k is string => k !== null));
  const skipped = config.words.list.length - config.words.list.filter(w => toKeyword(w) !== null).length;
  if (skipped > 0) notes.push(`${plural(skipped, "blocked word")} ${skipped === 1 ? "was" : "were"} left out of Discord's rules: longer than ${LIMITS.keywordLength - 2} characters or containing "*".`);
  if (on.words && keywords.length) {
    const room = LIMITS.keywordRules - keywordRules;
    const parts = chunk(keywords, LIMITS.keywords);
    if (parts.length > room) notes.push(`Only ${room * LIMITS.keywords} blocked words fit in Discord's ${room} remaining keyword rules.`);
    parts.slice(0, room).forEach((part, i) => {
      const name = parts.length > 1 ? `Blocked words (${i + 1})` : "Blocked words";
      rules.push(rule(`words-${i + 1}`, "words", name, TRIGGER.keyword, { keyword_filter: part, regex_patterns: [], allow_list: [] },
        messageActions(config, "words", facts, message), exemptions(config, "words", facts, capped)));
    });
  } else if (on.words) {
    notes.push("No blocked words are saved yet, so there is no blocked-words rule. Add words with /automod words add, then sync.");
  }

  if (on.profile) {
    const names = unique([...IMPERSONATION_KEYWORDS, ...keywords]).slice(0, LIMITS.keywords);
    const actions: RuleBody["actions"] = [{ type: ACTION.blockInteraction }];
    if (facts.alertChannelId) actions.push({ type: ACTION.alert, metadata: { channel_id: facts.alertChannelId } });
    rules.push(rule("profile", "profile", "Member names", TRIGGER.memberProfile, { keyword_filter: names, regex_patterns: [], allow_list: [] },
      actions, exemptions(config, "profile", facts, capped), EVENT.memberUpdate));
  }

  notes.push(...capNotes(capped));
  if (!facts.alertChannelId) notes.push("No log channel is set, so Discord blocks without posting an alert. Set one with /config logging.");
  const wantsTimeout = (["words", "invites", "mentions"] as const).some(k => on[k] && config[k].action === "timeout");
  if (wantsTimeout && !facts.botCanTimeout) notes.push("Thalor lacks Moderate Members, so the native rules block messages but can't time members out.");
  return { rules, notes };
}
