/**
 * The Discord side of native AutoMod: the REST calls behind RulesApi, error
 * classification, and the server facts the planner needs (alert channel,
 * staff roles, the server's own invite codes).
 */
import { ChannelType, DiscordAPIError, PermissionFlagsBits, RateLimitError, Routes, type Client, type Guild } from "discord.js";
import { getGuildConfig } from "../configuration";
import { RuleApiError, type ApiRule, type RulesApi } from "./sync";
import type { GuildFacts, RuleBody } from "./plan";

export const MANAGE_SERVER_HELP =
  "Thalor needs the **Manage Server** permission to create Discord AutoMod rules (Discord's Auto Moderation API requires it). " +
  "Thalor's invite asks for it, so it is missing only if Thalor was added before the invite included it or someone took it away. " +
  "Give Thalor's role Manage Server in Server Settings → Roles (or open the invite again and approve it), then run this again.";

/** Turn a REST failure into a RuleApiError with a sentence a moderator can act on. */
export function toRuleError(err: unknown): RuleApiError {
  if (err instanceof RuleApiError) return err;
  if (err instanceof RateLimitError) {
    return new RuleApiError("rate_limited", "Discord is rate limiting AutoMod changes for this server. Try again in a minute.", Math.ceil(err.retryAfter / 1000));
  }
  if (err instanceof DiscordAPIError) {
    if (err.status === 403 || err.code === 50013 || err.code === 50001) return new RuleApiError("missing_permission", MANAGE_SERVER_HELP);
    if (err.status === 429) return new RuleApiError("rate_limited", "Discord is rate limiting AutoMod changes for this server. Try again in a minute.");
    if (err.status === 400) return new RuleApiError("invalid", `Discord refused the rule (${String(err.message).slice(0, 200)})`);
  }
  return new RuleApiError("unknown", err instanceof Error ? err.message.slice(0, 200) : "unknown error");
}

async function call<T>(fn: () => Promise<unknown>): Promise<T> {
  try {
    return await fn() as T;
  } catch (err) {
    throw toRuleError(err);
  }
}

/** RulesApi over the bot's REST client. Every write carries an audit-log reason. */
export function discordRulesApi(client: Client, guildId: string): RulesApi {
  const all = Routes.guildAutoModerationRules(guildId);
  const one = (id: string) => Routes.guildAutoModerationRule(guildId, id);
  const why = (reason: string) => reason.slice(0, 512);
  return {
    list: () => call<ApiRule[]>(() => client.rest.get(all)),
    create: (body: RuleBody, reason: string) => call<ApiRule>(() => client.rest.post(all, { body, reason: why(reason) })),
    edit: (id: string, body: Partial<RuleBody>, reason: string) => call<ApiRule>(() => client.rest.patch(one(id), { body, reason: why(reason) })),
    remove: (id: string, reason: string) => call<void>(() => client.rest.delete(one(id), { reason: why(reason) })),
  };
}

export interface RoleFacts {
  id: string;
  managed: boolean;
  permissions: bigint;
}

const MOD_BITS = PermissionFlagsBits.ManageMessages | PermissionFlagsBits.ModerateMembers | PermissionFlagsBits.KickMembers | PermissionFlagsBits.BanMembers;
const ALREADY_EXEMPT = PermissionFlagsBits.Administrator | PermissionFlagsBits.ManageGuild;

/**
 * Staff roles to exempt from the native rules: the ModMail staff role, then
 * roles with moderation permissions. Discord already exempts Administrator and
 * Manage Server, so those roles don't use up the 20 exempt-role places. Pure.
 */
export function pickStaffRoles(roles: readonly RoleFacts[], guildId: string, configured: readonly (string | null | undefined)[]): string[] {
  const out = configured.filter((id): id is string => typeof id === "string" && id !== guildId);
  for (const r of roles) {
    if (r.id === guildId || r.managed) continue;
    if ((r.permissions & ALREADY_EXEMPT) !== 0n) continue;
    if ((r.permissions & MOD_BITS) !== 0n) out.push(r.id);
  }
  return [...new Set(out)];
}

/** The server's own invite codes: its vanity URL first, then up to 20 invites that never expire. */
async function ownInviteCodes(guild: Guild): Promise<string[]> {
  const codes = guild.vanityURLCode ? [guild.vanityURLCode] : [];
  const invites = await guild.invites.fetch().catch(() => null);
  if (invites) for (const inv of invites.values()) if (!inv.maxAge && codes.length < 21) codes.push(inv.code);
  return codes;
}

export async function guildFacts(guild: Guild): Promise<GuildFacts> {
  const me = guild.members.me ?? await guild.members.fetchMe().catch(() => null);
  const config = await getGuildConfig(guild.id);
  const wanted = config.logChannels?.modActions || (config.loggingEnabled ? config.loggingChannelId : null);
  const channel = wanted ? guild.channels.cache.get(wanted) : null;
  const usable = channel && (channel.type === ChannelType.GuildText || channel.type === ChannelType.GuildAnnouncement);
  const roles = [...guild.roles.cache.values()].map(r => ({ id: r.id, managed: r.managed, permissions: r.permissions.bitfield }));
  return {
    botCanTimeout: Boolean(me?.permissions.has(PermissionFlagsBits.ModerateMembers)),
    alertChannelId: usable ? channel.id : null,
    staffRoleIds: pickStaffRoles(roles, guild.id, [config.modmail?.staffRoleId]),
    ownInviteCodes: await ownInviteCodes(guild),
  };
}

/** Whether Thalor holds Manage Server here; false when its member can't be read. */
export function botCanManageGuild(guild: Guild): boolean {
  return Boolean(guild.members.me?.permissions.has(PermissionFlagsBits.ManageGuild));
}
