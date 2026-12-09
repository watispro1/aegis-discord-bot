/**
 * Reading Thalor-owned native rules back: one line per rule for /automod
 * discord status, and the cross-server count for /developer automod-stats.
 */
import type { Client } from "discord.js";
import { ACTION, TRIGGER, type RuleBody } from "./plan";
import { ownedRules, type ApiRule, type RulesApi } from "./sync";
import { botCanManageGuild, discordRulesApi } from "./discordApi";

/** Rules Discord counts toward the AutoMod badge. */
export const BADGE_TARGET = 100;

const TRIGGER_TEXT: Record<number, string> = {
  [TRIGGER.keyword]: "keyword", [TRIGGER.spam]: "spam", [TRIGGER.preset]: "preset lists",
  [TRIGGER.mentionSpam]: "mention spam", [TRIGGER.memberProfile]: "member names",
};

function plural(n: number, word: string): string {
  return `${n} ${word}${n === 1 ? "" : "s"}`;
}

function minutes(seconds: number): string {
  if (seconds % 86_400 === 0) return plural(seconds / 86_400, "day");
  if (seconds % 3_600 === 0) return plural(seconds / 3_600, "hour");
  return plural(Math.round(seconds / 60), "minute");
}

/** What one rule catches and does, in a short line. Pure. */
export function describeRule(rule: RuleBody): string {
  const m = rule.trigger_metadata ?? {};
  const words = Array.isArray(m.keyword_filter) ? m.keyword_filter.length : 0;
  const patterns = Array.isArray(m.regex_patterns) ? m.regex_patterns.length : 0;
  const catches = rule.trigger_type === TRIGGER.mentionSpam
    ? `more than ${Number(m.mention_total_limit ?? 0)} mentions${m.mention_raid_protection_enabled ? " and mention raids" : ""}`
    : rule.trigger_type === TRIGGER.preset ? `Discord's ${plural(Array.isArray(m.presets) ? m.presets.length : 0, "word list")}`
    : rule.trigger_type === TRIGGER.spam ? "suspected spam"
    : [words ? plural(words, "keyword") : "", patterns ? plural(patterns, "pattern") : ""].filter(Boolean).join(" and ") || TRIGGER_TEXT[rule.trigger_type] || "content";
  const does: string[] = [];
  for (const a of rule.actions ?? []) {
    if (a.type === ACTION.block) does.push("blocks the message");
    if (a.type === ACTION.blockInteraction) does.push("stops the member chatting until they rename");
    if (a.type === ACTION.alert && a.metadata?.channel_id) does.push(`alerts <#${String(a.metadata.channel_id)}>`);
    if (a.type === ACTION.timeout) does.push(`times out for ${minutes(Number(a.metadata?.duration_seconds ?? 0))}`);
  }
  const exempt = (rule.exempt_roles?.length ?? 0) + (rule.exempt_channels?.length ?? 0);
  return `${rule.enabled ? "" : "(off) "}Catches ${catches}; ${does.join(", ") || "no action"}${exempt ? ` · ${exempt} exemption${exempt === 1 ? "" : "s"}` : ""}`;
}

/** Status lines for the rules Thalor owns in one server. */
export async function ownedRuleLines(api: RulesApi, botId: string, stored: Record<string, string>): Promise<{ rules: ApiRule[]; lines: string[]; others: number }> {
  const all = await api.list();
  const rules = ownedRules(all, botId, stored);
  return {
    rules,
    others: all.length - rules.length,
    lines: rules.map(r => `**${r.name.replace(/[*_`~|]/g, "")}**: ${describeRule(r)}`),
  };
}

export interface GuildRuleCount {
  guildId: string;
  name: string;
  /** Enabled rules created by Thalor (what the badge counts), or null when they couldn't be read. */
  count: number | null;
  note?: string;
}

/**
 * Count enabled rules whose creator is Thalor in every server, one server at a time
 * (the REST client queues on rate limits). Servers where Thalor lacks Manage
 * Server can't be listed and count as null.
 */
export async function countAegisRules(client: Client, apiFor: (guildId: string) => RulesApi = id => discordRulesApi(client, id)): Promise<GuildRuleCount[]> {
  const botId = client.user?.id ?? "";
  const out: GuildRuleCount[] = [];
  for (const guild of client.guilds.cache.values()) {
    if (!botCanManageGuild(guild)) {
      out.push({ guildId: guild.id, name: guild.name, count: null, note: "no Manage Server" });
      continue;
    }
    try {
      const rules = await apiFor(guild.id).list();
      out.push({ guildId: guild.id, name: guild.name, count: rules.filter(r => r.creator_id === botId && r.enabled).length });
    } catch (err) {
      out.push({ guildId: guild.id, name: guild.name, count: null, note: err instanceof Error ? err.message.slice(0, 60) : "error" });
    }
  }
  return out;
}

/** Totals and the badge progress line. Pure. */
export function summarizeCounts(rows: readonly GuildRuleCount[]): { total: number; servers: number; unreadable: number; progress: string } {
  const total = rows.reduce((n, r) => n + (r.count ?? 0), 0);
  const servers = rows.filter(r => (r.count ?? 0) > 0).length;
  const unreadable = rows.filter(r => r.count === null).length;
  const left = Math.max(0, BADGE_TARGET - total);
  const progress = left === 0
    ? `${total}/${BADGE_TARGET}: enough for Discord's AutoMod badge (Discord grants it on its own schedule).`
    : `${total}/${BADGE_TARGET}: ${left} more Thalor-made rules needed for the AutoMod badge.`;
  return { total, servers, unreadable, progress };
}
