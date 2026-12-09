/**
 * Nickname cleanup (dehoist): settings storage and the member handler.
 *
 * Off by default. Settings are cached for a minute per server in a bounded
 * TtlCache, so a join or nickname change costs no database read in a busy
 * server and a server that never turns it on holds a single "off" entry.
 */
import { PermissionFlagsBits, type GuildMember, type PartialGuildMember } from "discord.js";
import { DehoistConfigModel } from "../database/featureModels";
import { TtlCache } from "../utils/ttlCache";
import {
  DEFAULT_FALLBACK_NAME,
  DEHOIST_REASON,
  cleanFallback,
  planDehoist,
  type DehoistPlan,
} from "./dehoistLogic";

export interface DehoistSettings {
  enabled: boolean;
  fallbackName: string;
}

export const DEHOIST_OFF: DehoistSettings = Object.freeze({
  enabled: false,
  fallbackName: DEFAULT_FALLBACK_NAME,
});

export interface DehoistStore {
  get(guildId: string): Promise<DehoistSettings>;
  set(guildId: string, settings: DehoistSettings): Promise<void>;
}

const SAFE_ID = /^\d{17,20}$/;

export const mongoDehoistStore: DehoistStore = {
  async get(guildId) {
    if (!SAFE_ID.test(guildId)) return DEHOIST_OFF;
    const doc = (await DehoistConfigModel.findOne({ guildId: String(guildId) }).lean()) as {
      enabled?: boolean;
      fallbackName?: string;
    } | null;
    if (!doc) return DEHOIST_OFF;
    return { enabled: doc.enabled === true, fallbackName: cleanFallback(doc.fallbackName) };
  },
  async set(guildId, settings) {
    await DehoistConfigModel.updateOne(
      { guildId: String(guildId) },
      {
        $set: {
          enabled: settings.enabled === true,
          fallbackName: cleanFallback(settings.fallbackName),
          updatedAt: new Date(),
        },
      },
      { upsert: true },
    );
  },
};

const CACHE_MS = 60_000;
const CACHE_MAX = 5_000;

export class DehoistService {
  private readonly cache = new TtlCache<DehoistSettings>(CACHE_MS, CACHE_MAX);

  constructor(private readonly store: DehoistStore) {}

  async settings(guildId: string): Promise<DehoistSettings> {
    return this.cache.getOrLoad(guildId, () => this.store.get(guildId));
  }

  async save(guildId: string, settings: DehoistSettings): Promise<void> {
    await this.store.set(guildId, settings);
    this.cache.delete(guildId);
  }

  forgetGuild(guildId: string): number {
    this.cache.delete(guildId);
    return 0;
  }

  get cacheSize(): number {
    return this.cache.size;
  }
}

export const dehoistService = new DehoistService(mongoDehoistStore);

/** The plan for a live member, read from discord.js. */
export function planForMember(member: GuildMember, fallback: string): DehoistPlan {
  return planDehoist(
    {
      isBot: member.user.bot,
      isOwner: member.guild.ownerId === member.id,
      canManageNicknames: member.permissions.has(PermissionFlagsBits.ManageNicknames),
      manageable: member.manageable,
      displayName: member.displayName,
    },
    fallback,
  );
}

/** Applies the plan; returns the new nickname, or null when nothing changed. */
export async function applyDehoist(member: GuildMember, fallback: string): Promise<string | null> {
  const plan = planForMember(member, fallback);
  if (!plan.change) return null;
  const me = member.guild.members.me;
  if (!me?.permissions.has(PermissionFlagsBits.ManageNicknames)) return null;
  await member.setNickname(plan.nickname, DEHOIST_REASON);
  return plan.nickname;
}

/** Join and nickname-change hook. Does nothing unless the server turned dehoisting on. */
export async function dehoistOnMemberEvent(
  member: GuildMember,
  old?: GuildMember | PartialGuildMember | null,
): Promise<string | null> {
  if (member.user.bot) return null;
  // On an update, only a change to the shown name matters (roles, timeouts and so on are ignored).
  if (old && !old.partial && old.displayName === member.displayName) return null;
  const settings = await dehoistService.settings(member.guild.id);
  if (!settings.enabled) return null;
  return applyDehoist(member, settings.fallbackName);
}
