/**
 * Anti-nuke: settings storage, the audit-log handler and the response.
 *
 * Off by default (an opt-in module per server, /antinuke enable). Settings
 * are cached for a minute per server, so the audit-log event costs one map
 * lookup in a server that never turned it on. The rules (what counts, who is
 * exempt, which roles go) are in antiNukeLogic.ts.
 */
import {
  EmbedBuilder,
  PermissionFlagsBits,
  type Client,
  type EmbedData,
  type Guild,
  type GuildAuditLogsEntry,
  type GuildMember,
} from "discord.js";
import { AntiNukeConfigModel } from "../database/featureModels";
import { TtlCache } from "../utils/ttlCache";
import { logger } from "../utils/logger";
import { COLORS } from "../utils/embedStyle";
import { sendGuildLog } from "./logging";
import {
  ANTINUKE_OFF,
  NukeTracker,
  burstSummary,
  exemptReason,
  normalizeAntiNuke,
  nukeKindFor,
  planStrip,
  type AntiNukeSettings,
  type Burst,
} from "./antiNukeLogic";

export interface AntiNukeStore {
  get(guildId: string): Promise<AntiNukeSettings>;
  set(guildId: string, settings: AntiNukeSettings): Promise<void>;
}

const SAFE_ID = /^\d{17,20}$/;

export const mongoAntiNukeStore: AntiNukeStore = {
  async get(guildId) {
    if (!SAFE_ID.test(guildId)) return ANTINUKE_OFF;
    const doc = (await AntiNukeConfigModel.findOne({ guildId: String(guildId) }).lean()) as Record<
      string,
      unknown
    > | null;
    return normalizeAntiNuke(doc as Partial<Record<keyof AntiNukeSettings, unknown>> | null);
  },
  async set(guildId, settings) {
    const s = normalizeAntiNuke(settings);
    await AntiNukeConfigModel.updateOne(
      { guildId: String(guildId) },
      { $set: { ...s, updatedAt: new Date() } },
      { upsert: true },
    );
  },
};

const CACHE_MS = 60_000;
const CACHE_MAX = 5_000;

export class AntiNukeService {
  private readonly cache = new TtlCache<AntiNukeSettings>(CACHE_MS, CACHE_MAX);
  readonly tracker = new NukeTracker();

  constructor(private readonly store: AntiNukeStore) {}

  async settings(guildId: string): Promise<AntiNukeSettings> {
    return this.cache.getOrLoad(guildId, () => this.store.get(guildId));
  }

  async save(guildId: string, settings: AntiNukeSettings): Promise<void> {
    await this.store.set(guildId, settings);
    this.cache.delete(guildId);
  }

  forgetGuild(guildId: string): number {
    this.cache.delete(guildId);
    this.tracker.forgetGuild(guildId);
    return 0;
  }
}

export const antiNukeService = new AntiNukeService(mongoAntiNukeStore);

const REASON = "Thalor anti-nuke: too many destructive actions in a short time";

export interface ResponseResult {
  stripped: string[];
  blocked: string[];
  timedOut: boolean;
  problems: string[];
}

/** Strips the member's dangerous roles or times them out, falling back to the other when the first cannot work. */
export async function respondToNuke(
  member: GuildMember,
  s: AntiNukeSettings,
): Promise<ResponseResult> {
  const out: ResponseResult = { stripped: [], blocked: [], timedOut: false, problems: [] };
  const me = member.guild.members.me;
  const canRoles = Boolean(me?.permissions.has(PermissionFlagsBits.ManageRoles));
  const canTimeout = Boolean(me?.permissions.has(PermissionFlagsBits.ModerateMembers));
  const strip = async () => {
    if (!canRoles) return void out.problems.push("Thalor is missing Manage Roles");
    const plan = planStrip(
      member.roles.cache.map((r) => ({
        id: r.id,
        permissions: r.permissions.bitfield,
        managed: r.managed,
        position: r.position,
      })),
      me?.roles.highest.position ?? 0,
    );
    out.blocked = plan.blocked;
    if (!plan.strip.length) return;
    try {
      await member.roles.remove(plan.strip, REASON);
      out.stripped = plan.strip;
    } catch (err) {
      out.problems.push(`removing roles failed (${(err as Error).message ?? "unknown error"})`);
    }
  };
  const timeout = async () => {
    if (!canTimeout) return void out.problems.push("Thalor is missing Moderate Members");
    if (!member.moderatable)
      return void out.problems.push(
        "Discord does not let Thalor time this member out (Administrator, or above Thalor's role)",
      );
    try {
      await member.timeout(s.timeoutMinutes * 60_000, REASON);
      out.timedOut = true;
    } catch (err) {
      out.problems.push(`timeout failed (${(err as Error).message ?? "unknown error"})`);
    }
  };
  if (s.action === "timeout") {
    await timeout();
    if (!out.timedOut) await strip();
  } else {
    await strip();
    // Roles Thalor could not remove (managed or above it) leave the danger in place: time out as well.
    if (!out.stripped.length || out.blocked.length) await timeout();
  }
  return out;
}

type AlertEmbed = Omit<EmbedData, "timestamp">;

/** The alert posted to the log channel (exported for tests). */
export function alertEmbed(
  executorId: string,
  burst: Burst,
  s: AntiNukeSettings,
  result: ResponseResult | null,
): AlertEmbed {
  const done: string[] = [];
  if (result?.stripped.length)
    done.push(
      `Removed ${result.stripped.length} role(s): ${result.stripped.map((id) => `<@&${id}>`).join(", ")}`,
    );
  if (result?.timedOut) done.push(`Timed out for ${s.timeoutMinutes} minute(s)`);
  if (result?.blocked.length)
    done.push(
      `Could not remove ${result.blocked.map((id) => `<@&${id}>`).join(", ")} (managed or above Thalor's role)`,
    );
  if (result?.problems.length) done.push(...result.problems.map((p) => `⚠️ ${p}`));
  if (!result)
    done.push(
      "⚠️ The account is no longer in the server, so nothing could be removed. Check the audit log and bans.",
    );
  return {
    color: COLORS.danger,
    title: "🚨 Anti-nuke triggered",
    description: `<@${executorId}> (\`${executorId}\`) made **${burstSummary(burst)}** within ${s.windowSeconds} seconds (threshold ${s.threshold}).`,
    fields: [
      {
        name: "What Thalor did",
        value: done.join("\n").slice(0, 1024) || "Nothing",
        inline: false,
      },
      {
        name: "Next steps",
        value:
          "Check the audit log, restore what was deleted, and reset the account's password or token if it was compromised. `/antinuke status` shows the settings.",
        inline: false,
      },
    ],
  };
}

/** Posts the alert to the log channel, or DMs the owner when the server has no log channel. */
async function alert(client: Client, guild: Guild, embed: AlertEmbed): Promise<void> {
  const sent = await sendGuildLog(client, guild.id, embed, "modActions").catch(() => false);
  if (sent) return;
  const owner = await guild.fetchOwner().catch(() => null);
  await owner
    ?.send({
      content: `Anti-nuke alert in **${guild.name}** (no log channel is set up):`,
      embeds: [new EmbedBuilder(embed).setTimestamp()],
    })
    .catch(() => undefined);
}

/** The audit-log hook. Does nothing unless the server turned anti-nuke on. */
export async function antiNukeOnAuditEntry(
  entry: Pick<GuildAuditLogsEntry, "action" | "executorId">,
  guild: Guild,
  o: {
    now?: number;
    service?: AntiNukeService;
    notify?: (client: Client, guild: Guild, embed: AlertEmbed) => Promise<void>;
  } = {},
): Promise<boolean> {
  const now = o.now ?? Date.now();
  const service = o.service ?? antiNukeService;
  const kind = nukeKindFor(entry.action);
  const executorId = entry.executorId;
  if (!kind || !executorId) return false;
  const s = await service.settings(guild.id);
  if (!s.enabled) return false;
  const client = guild.client;
  const facts = {
    executorId,
    botUserId: client.user?.id ?? null,
    ownerId: guild.ownerId,
    roleIds: [] as string[],
  };
  // Cheap checks first: Thalor, the owner and whitelisted users need no member fetch.
  if (exemptReason(facts, s)) return false;
  const burst = service.tracker.record(guild.id, executorId, kind, now, s.windowSeconds * 1000);
  if (burst.total < s.threshold) return false;
  const member = await guild.members.fetch(executorId).catch(() => null);
  if (member && exemptReason({ ...facts, roleIds: [...member.roles.cache.keys()] }, s))
    return false;
  if (!service.tracker.shouldTrigger(guild.id, executorId, burst, s.threshold, now)) return false;
  logger.warn(`Anti-nuke triggered in ${guild.id} by ${executorId}: ${burstSummary(burst)}`);
  const result = member ? await respondToNuke(member, s) : null;
  await (o.notify ?? alert)(client, guild, alertEmbed(executorId, burst, s, result));
  return true;
}
