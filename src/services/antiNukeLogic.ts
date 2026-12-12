/**
 * Anti-nuke rules, kept free of Discord and Mongo so they can be unit tested.
 *
 * Anti-nuke is an opt-in, per-server module (off by default). It watches the
 * audit log for destructive actions (channel deletes, role deletes, bans and
 * kicks) and counts them per executor in a sliding window. When one account
 * reaches the threshold, Thalor strips that member's dangerous roles or times
 * them out, and alerts the log channel. The owner, Thalor itself and
 * whitelisted members and roles are never acted on.
 */
import { AuditLogEvent, PermissionFlagsBits } from "discord.js";

export type NukeKind = "channelDelete" | "roleDelete" | "ban" | "kick";
export type AntiNukeAction = "strip" | "timeout";

export interface AntiNukeSettings {
  enabled: boolean;
  /** Destructive actions by one account within the window that trigger a response. */
  threshold: number;
  windowSeconds: number;
  action: AntiNukeAction;
  /** Used by the timeout action, and as the fallback when roles cannot be stripped. */
  timeoutMinutes: number;
  whitelistUsers: string[];
  whitelistRoles: string[];
}

export const ANTINUKE_LIMITS = {
  threshold: { min: 2, max: 20, default: 3 },
  windowSeconds: { min: 5, max: 300, default: 10 },
  timeoutMinutes: { min: 1, max: 40_320, default: 60 },
  whitelist: 25,
} as const;

export const ANTINUKE_OFF: AntiNukeSettings = Object.freeze({
  enabled: false,
  threshold: ANTINUKE_LIMITS.threshold.default,
  windowSeconds: ANTINUKE_LIMITS.windowSeconds.default,
  action: "strip",
  timeoutMinutes: ANTINUKE_LIMITS.timeoutMinutes.default,
  whitelistUsers: [],
  whitelistRoles: [],
}) as AntiNukeSettings;

export const NUKE_KIND_LABELS: Record<NukeKind, string> = {
  channelDelete: "channel deletes",
  roleDelete: "role deletes",
  ban: "bans",
  kick: "kicks",
};

/** Permissions whose holder can wreck a server; roles granting any of them are stripped. */
export const DANGEROUS_PERMISSIONS: ReadonlyArray<bigint> = [
  PermissionFlagsBits.Administrator,
  PermissionFlagsBits.ManageGuild,
  PermissionFlagsBits.ManageRoles,
  PermissionFlagsBits.ManageChannels,
  PermissionFlagsBits.ManageWebhooks,
  PermissionFlagsBits.BanMembers,
  PermissionFlagsBits.KickMembers,
  PermissionFlagsBits.ModerateMembers,
];

const SNOWFLAKE = /^\d{17,20}$/;

function clampInt(raw: unknown, lim: { min: number; max: number; default: number }): number {
  const n = typeof raw === "number" ? raw : Number(raw);
  if (!Number.isFinite(n)) return lim.default;
  return Math.min(lim.max, Math.max(lim.min, Math.round(n)));
}

function idList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return [...new Set(raw.map(String).filter((id) => SNOWFLAKE.test(id)))].slice(
    0,
    ANTINUKE_LIMITS.whitelist,
  );
}

/** Stored or typed settings to valid ones: numbers clamped, IDs checked, unknown values replaced by defaults. */
export function normalizeAntiNuke(
  raw: Partial<Record<keyof AntiNukeSettings, unknown>> | null | undefined,
): AntiNukeSettings {
  if (!raw) return { ...ANTINUKE_OFF, whitelistUsers: [], whitelistRoles: [] };
  return {
    enabled: raw.enabled === true,
    threshold: clampInt(raw.threshold, ANTINUKE_LIMITS.threshold),
    windowSeconds: clampInt(raw.windowSeconds, ANTINUKE_LIMITS.windowSeconds),
    action: raw.action === "timeout" ? "timeout" : "strip",
    timeoutMinutes: clampInt(raw.timeoutMinutes, ANTINUKE_LIMITS.timeoutMinutes),
    whitelistUsers: idList(raw.whitelistUsers),
    whitelistRoles: idList(raw.whitelistRoles),
  };
}

/** The anti-nuke kind of an audit log action, or null for actions it ignores. */
export function nukeKindFor(action: number): NukeKind | null {
  switch (action) {
    case AuditLogEvent.ChannelDelete:
      return "channelDelete";
    case AuditLogEvent.RoleDelete:
      return "roleDelete";
    case AuditLogEvent.MemberBanAdd:
      return "ban";
    case AuditLogEvent.MemberKick:
      return "kick";
    default:
      return null;
  }
}

export interface ExecutorFacts {
  executorId: string;
  botUserId: string | null;
  ownerId: string;
  /** Role IDs the executor holds (empty when they are not a member any more). */
  roleIds: readonly string[];
}

/** Why an executor is never acted on, or null when they are fair game. */
export function exemptReason(e: ExecutorFacts, s: AntiNukeSettings): string | null {
  if (e.botUserId && e.executorId === e.botUserId) return "Thalor itself";
  if (e.executorId === e.ownerId) return "the server owner";
  if (s.whitelistUsers.includes(e.executorId)) return "whitelisted member";
  if (e.roleIds.some((r) => s.whitelistRoles.includes(r))) return "whitelisted role";
  return null;
}

export interface Burst {
  total: number;
  byKind: Partial<Record<NukeKind, number>>;
}

/**
 * Sliding-window counts of destructive actions per (server, executor). One
 * account triggers at most once per cooldown, so a burst of 40 deletes gets
 * one response and one alert. Bounded: the oldest entry is dropped when full.
 */
export class NukeTracker {
  private readonly events = new Map<string, Array<{ at: number; kind: NukeKind }>>();
  private readonly triggered = new Map<string, number>();

  constructor(
    private readonly maxKeys = 5_000,
    private readonly cooldownMs = 5 * 60_000,
  ) {}

  /** Records one action and returns the counts inside the window, including it. */
  record(guildId: string, executorId: string, kind: NukeKind, at: number, windowMs: number): Burst {
    const key = `${guildId}:${executorId}`;
    const list = (this.events.get(key) ?? []).filter((e) => at - e.at < windowMs);
    list.push({ at, kind });
    this.events.delete(key);
    this.events.set(key, list.slice(-100));
    while (this.events.size > this.maxKeys) {
      const oldest = this.events.keys().next().value;
      if (oldest === undefined) break;
      this.events.delete(oldest);
    }
    const byKind: Partial<Record<NukeKind, number>> = {};
    for (const e of list) byKind[e.kind] = (byKind[e.kind] ?? 0) + 1;
    return { total: list.length, byKind };
  }

  /** True the first time an executor crosses the threshold in a cooldown; false while already handled. */
  shouldTrigger(
    guildId: string,
    executorId: string,
    burst: Burst,
    threshold: number,
    at: number,
  ): boolean {
    if (burst.total < threshold) return false;
    const key = `${guildId}:${executorId}`;
    const last = this.triggered.get(key);
    if (last !== undefined && at - last < this.cooldownMs) return false;
    this.triggered.set(key, at);
    if (this.triggered.size > this.maxKeys) {
      const oldest = this.triggered.keys().next().value;
      if (oldest !== undefined) this.triggered.delete(oldest);
    }
    return true;
  }

  forgetGuild(guildId: string): void {
    for (const key of [...this.events.keys()])
      if (key.startsWith(`${guildId}:`)) this.events.delete(key);
    for (const key of [...this.triggered.keys()])
      if (key.startsWith(`${guildId}:`)) this.triggered.delete(key);
  }

  get size(): number {
    return this.events.size;
  }
}

export interface RoleFacts {
  id: string;
  permissions: bigint;
  /** Integration and booster roles: Discord does not let anyone remove them. */
  managed: boolean;
  position: number;
}

/** Whether a permission bitfield includes any dangerous permission. */
export function isDangerous(permissions: bigint): boolean {
  return DANGEROUS_PERMISSIONS.some((p) => (permissions & p) === p);
}

/**
 * Which of a member's roles to strip: the dangerous ones Thalor can remove
 * (below its highest role, not managed). `blocked` are dangerous roles it
 * cannot remove, so the response falls back to a timeout.
 */
export function planStrip(
  roles: readonly RoleFacts[],
  botTopPosition: number,
): { strip: string[]; blocked: string[] } {
  const strip: string[] = [];
  const blocked: string[] = [];
  for (const r of roles) {
    if (!isDangerous(r.permissions)) continue;
    if (r.managed || r.position >= botTopPosition) blocked.push(r.id);
    else strip.push(r.id);
  }
  return { strip, blocked };
}

/** "3 channel deletes, 1 ban" for the alert. */
export function burstSummary(b: Burst): string {
  return (Object.keys(NUKE_KIND_LABELS) as NukeKind[])
    .filter((k) => b.byKind[k])
    .map(
      (k) =>
        `${b.byKind[k]} ${b.byKind[k] === 1 ? NUKE_KIND_LABELS[k].replace(/s$/, "") : NUKE_KIND_LABELS[k]}`,
    )
    .join(", ");
}
