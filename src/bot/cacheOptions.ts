/**
 * Gateway intents and discord.js cache limits for the bot client.
 *
 * Thalor runs on a 256 MB host. discord.js caches every message, reaction,
 * presence and member it sees by default (messages up to 200 per channel), and
 * with Partials and MessageContent on, that grew to most of the heap within
 * minutes of a restart. The limits below keep the caches bounded; features that
 * need an older message (edit and delete logs, automod on edits, starboard)
 * already work from partials and fetch what they need.
 */
import {
  GatewayIntentBits,
  Options,
  type CacheFactory,
  type GuildMember,
  type SweeperOptions,
  type User,
} from "discord.js";

/** Messages kept per channel. Enough for recent edit/delete logs and quick-undo replies. */
export const MESSAGE_CACHE_PER_CHANNEL = 50;
/** Members kept per guild (the bot's own member is always kept on top of this). */
export const MEMBER_CACHE_PER_GUILD = 200;
/** Cached messages older than this are swept. */
export const MESSAGE_LIFETIME_SECONDS = 30 * 60;
/** How often the message sweeper runs. */
export const MESSAGE_SWEEP_INTERVAL_SECONDS = 5 * 60;
/** Archived threads older than this are swept, checked every hour. */
export const THREAD_LIFETIME_SECONDS = 60 * 60;
export const THREAD_SWEEP_INTERVAL_SECONDS = 60 * 60;
/**
 * How often cached users are swept (4.7.0). The user cache had no limit: every
 * message author, member and interaction user stayed in client.users for the
 * life of the process, long after the 200-per-guild member limit and the
 * message sweeper had dropped what referenced them. Every read of
 * client.users.cache already falls back to users.fetch, and cached members and
 * messages keep their own reference to their user, so sweeping is safe.
 */
export const USER_SWEEP_INTERVAL_SECONDS = 30 * 60;

/** Sweeps every cached user except Thalor's own. */
export function sweepableUser(user: Pick<User, "id" | "client">): boolean {
  return user.id !== user.client.user?.id;
}

/**
 * The gateway intents Thalor asks for.
 *
 * GuildPresences is not among them. A bot's own presence (client.user.setPresence,
 * the "Watching N servers" activity) needs no intent at all; the intent only
 * delivers *other* users' presence updates, which were cached for every member
 * of every server and read by nothing except a status line in /userinfo. It is
 * also a privileged intent that Discord asks verified bots to justify.
 */
export function botIntents(): GatewayIntentBits[] {
  return [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildVoiceStates,
    // Starboard: without this intent Discord never sends reaction events.
    GatewayIntentBits.GuildMessageReactions,
    // ModMail: members DM Thalor. Not privileged; DM channels arrive as partials (Partials.Channel).
    GatewayIntentBits.DirectMessages,
    // Anti-nuke (opt-in, src/services/antiNuke*.ts): audit log entries for channel and role
    // deletes, bans and kicks. Not privileged; Discord only sends them where Thalor can View Audit Log.
    GatewayIntentBits.GuildModeration,
  ];
}

/** Keeps the bot's own member (guild.members.me) whatever the limit. */
export function keepOwnMember(member: Pick<GuildMember, "id" | "client">): boolean {
  return member.id === member.client.user?.id;
}

/** The per-manager limits handed to Options.cacheWithLimits (exported for tests). */
export function cacheLimitSettings(): Parameters<typeof Options.cacheWithLimits>[0] {
  return {
    ...Options.DefaultMakeCacheSettings,
    // No presence intent, so nothing should land here; 0 makes sure of it.
    PresenceManager: 0,
    // Reactions are never cached; the starboard reads counts from Discord (services/starboard.ts).
    ReactionManager: 0,
    MessageManager: MESSAGE_CACHE_PER_CHANNEL,
    GuildMemberManager: {
      maxSize: MEMBER_CACHE_PER_GUILD,
      keepOverLimit: (member: GuildMember) => keepOwnMember(member),
    },
  };
}

export function makeBotCache(): CacheFactory {
  return Options.cacheWithLimits(cacheLimitSettings());
}

export const BOT_SWEEPERS: SweeperOptions = {
  ...Options.DefaultSweeperSettings,
  messages: { interval: MESSAGE_SWEEP_INTERVAL_SECONDS, lifetime: MESSAGE_LIFETIME_SECONDS },
  threads: { interval: THREAD_SWEEP_INTERVAL_SECONDS, lifetime: THREAD_LIFETIME_SECONDS },
  users: {
    interval: USER_SWEEP_INTERVAL_SECONDS,
    filter: () => (user: User) => sweepableUser(user),
  },
};
