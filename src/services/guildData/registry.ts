/**
 * Every place Thalor keeps data about a server, in one list.
 *
 * purgeGuildData() deletes from each entry here and the retention sweep reads
 * the retention windows from it, so a store missing from this file is a store
 * that keeps data after a server is removed. tests/guildDataRegistry.test.ts
 * fails when a Mongo model with a guildId field, or an AegisDB collection, is
 * neither listed here nor in NOT_GUILD_SCOPED with a reason.
 */
import {
  AutomodModel, AutoResponderModel, GiveawayModel, GuildConfigModel, LegacyPluginSettingsModel, ModerationCaseModel,
  PollModel, RolePanelModel, StaffNoteModel, SuggestionModel, TaskModel, TicketModel, VerificationModel, WarningModel,
  AutomodHitModel, BanAppealModel, JoinWelcomeModel, StarboardConfigModel, StarboardEntryModel, UserActivityModel,
  WatchlistEntryModel, DashboardAuditModel,
} from "../../database/mongo";
import { EconomyAccountModel, EconomyConfigModel, EconomyTransactionModel, InventoryModel, ShopItemModel } from "../../database/economyModels";
import { DigestRunModel, ModmailSnippetModel, ModmailThreadModel } from "../../database/modmailModels";
import { PremiumEntitlementModel } from "../../database/premiumModels";
import { GuildPurgeModel } from "../../database/guildPurgeModels";
import { DiscordAutomodStateModel } from "../../database/discordAutomodModels";
import { FrameworkConfigModel } from "../../database/frameworkModels";
import { AntiNukeConfigModel, AutoChannelModel, DehoistConfigModel, StickyMessageModel } from "../../database/featureModels";
import { IncidentModel } from "../incidentStore";
import { MemberFlowModel } from "../memberFlow";
import { TRANSACTION_TTL_DAYS } from "../economyLogic";

type Filter = Record<string, unknown>;

/** The part of a Mongoose model the purge and the sweep use, so tests can pass memory collections. */
export interface GuildModel {
  deleteMany(filter: Filter): PromiseLike<{ deletedCount?: number }>;
  distinct(field: string, filter: Filter): PromiseLike<unknown[]>;
}

export interface Retention {
  /** Date field the window is measured from. Rows where it is null are never expired. */
  field: string;
  /** Days after `field`; 0 means "once `field` has passed". */
  days: number;
}

export interface MongoGuildStore {
  /** The Mongoose model name. */
  model: string;
  /** What it holds, for the purge report. */
  label: string;
  /** Kept when Thalor leaves and deleted only on an owner's request (see the privacy page). */
  keepOnLeave?: boolean;
  /** Timers armed in memory for these rows, cancelled before the rows go. */
  timers?: "scheduler" | "giveaway";
  /**
   * Rows that stay even on an owner's request, because something outside
   * Thalor writes them back: a running Premium subscription is re-saved by the
   * next Discord entitlement sync or Stripe event. They go once it ends.
   */
  keepOnRequest?: { filter: Filter; reason: string };
  /** Deleted only after every other store succeeded (the pending-purge record). */
  last?: boolean;
  /** The documented retention window, enforced by the sweep as well as any TTL index. */
  retention?: Retention;
}

const YEAR = 365;

export const MONGO_GUILD_STORES: readonly MongoGuildStore[] = [
  { model: "GuildConfig", label: "server settings" },
  { model: "AutomodConfig", label: "automod settings" },
  { model: "DiscordAutomodState", label: "Discord AutoMod rule IDs" },
  { model: "Verification", label: "verification settings" },
  { model: "LegacyPluginSettings", label: "old feature settings" },
  { model: "StarboardConfig", label: "starboard settings" },
  { model: "EconomyConfig", label: "economy settings" },
  { model: "FrameworkConfig", label: "plugin settings" },
  { model: "StickyMessage", label: "sticky messages" },
  { model: "AutoChannel", label: "auto-thread and auto-publish channels" },
  { model: "DehoistConfig", label: "nickname cleanup settings" },
  { model: "AntiNukeConfig", label: "anti-nuke settings" },
  { model: "AutoResponder", label: "auto-responders" },
  { model: "RolePanel", label: "role panels" },
  { model: "ModmailSnippet", label: "ModMail snippets" },
  { model: "Warning", label: "warnings", retention: { field: "createdAt", days: YEAR } },
  { model: "ModerationCase", label: "moderation cases", retention: { field: "createdAt", days: YEAR } },
  { model: "StaffNote", label: "staff notes", retention: { field: "createdAt", days: YEAR } },
  { model: "BanAppeal", label: "ban appeals" },
  { model: "AutomodHit", label: "automod hits" },
  { model: "WatchlistEntry", label: "watchlist entries", retention: { field: "expiresAt", days: 0 } },
  { model: "UserActivity", label: "member activity", retention: { field: "lastMessageAt", days: 180 } },
  { model: "Incident", label: "Incident Mode reports", retention: { field: "endedAt", days: 90 } },
  { model: "Ticket", label: "tickets" },
  { model: "ModmailThread", label: "ModMail tickets and transcripts", retention: { field: "expiresAt", days: 0 } },
  { model: "Suggestion", label: "suggestions" },
  { model: "Giveaway", label: "giveaways", timers: "giveaway" },
  { model: "Poll", label: "polls" },
  { model: "StarboardEntry", label: "starboard entries" },
  { model: "ScheduledTask", label: "reminders, scheduled posts and timed actions", timers: "scheduler" },
  { model: "EconomyAccount", label: "economy balances" },
  { model: "EconomyTransaction", label: "economy transactions", retention: { field: "createdAt", days: TRANSACTION_TTL_DAYS } },
  { model: "EconomyShopItem", label: "shop items" },
  { model: "EconomyInventory", label: "inventories" },
  { model: "MemberFlow", label: "join and leave counts", retention: { field: "date", days: 120 } },
  { model: "DashboardAudit", label: "dashboard activity", retention: { field: "createdAt", days: 180 } },
  { model: "DigestRun", label: "staff digest history", retention: { field: "postedAt", days: 400 } },
  { model: "JoinWelcome", label: "join welcome marker", retention: { field: "sentAt", days: 30 } },
  {
    model: "PremiumEntitlement", label: "Premium subscription records", keepOnLeave: true,
    keepOnRequest: { filter: { status: { $ne: "canceled" } }, reason: "running subscription kept until it ends; cancel it, then delete again" },
  },
  { model: "GuildPurge", label: "pending deletion record", last: true },
];

/** Mongo models that have no per-server data, and why. */
export const NOT_GUILD_SCOPED: Readonly<Record<string, string>> = {
  DashboardSession: "a person's login, kept 7 days; its cached server list is theirs, not the server's",
  DashboardRateLimit: "hashed client address per minute, no server ID",
  StripeEvent: "Stripe event IDs only, kept 30 days",
  StatusSample: "bot health samples, no server or user data",
  StatusNotice: "public status page notices",
  ReleaseAnnouncement: "last release posted per release-notes channel, bot-wide; no member data",
  TopggVote: "one row per top.gg voter, bot-wide (at most the ID of the server a vote bonus went to); deleted 90 days after the last vote",
  TopggVoteReminder: "one row per user who turned on top.gg vote reminders, bot-wide, no server ID; deleted when turned off, after 3 undelivered DMs, or 90 days after the last vote or change",
};

export { AEGIS_GUILD_COLLECTIONS, AEGIS_RETENTION } from "../../database/aegisDb/guildData";

/** In-memory state tied to a server, cleared by the purge. `before` runs ahead of the database deletes. */
export const MEMORY_GUILD_STORES = [
  { name: "mirror", label: "queued AegisDB writes", when: "before" },
  { name: "activity", label: "unsaved member activity", when: "before" },
  { name: "lowTrust", label: "queued low-trust rechecks", when: "before" },
  { name: "configCache", label: "cached server settings", when: "after" },
  { name: "automodCache", label: "cached automod settings", when: "after" },
  { name: "responderCache", label: "cached auto-responders", when: "after" },
  { name: "starboardCache", label: "cached starboard settings", when: "after" },
  { name: "trustCache", label: "cached Trust Scores", when: "after" },
  { name: "watchlistCache", label: "cached watchlist", when: "after" },
  { name: "frameworkCache", label: "cached plugin settings and permission overrides", when: "after" },
  { name: "channelFeatureCache", label: "sticky, auto-channel, nickname cleanup and anti-nuke settings in memory", when: "after" },
] as const;

export type MemoryStoreName = (typeof MEMORY_GUILD_STORES)[number]["name"];

/**
 * Short-lived memory not cleared by the purge: each expires on its own within
 * minutes and holds nothing that is written back to the database.
 */
export const SHORT_LIVED_MEMORY: Readonly<Record<string, string>> = {
  economyConfigCache: "economy settings, 30 seconds",
  modmailThreadOwners: "ModMail thread lookups, 60 seconds",
  incidentJoinTracker: "join timestamps for raid detection, a few minutes",
  verificationCaptchas: "pending captcha answers, minutes",
  rateLimits: "command cooldowns and spam counters, seconds to minutes",
};

const MODELS: Readonly<Record<string, unknown>> = {
  GuildConfig: GuildConfigModel, AutomodConfig: AutomodModel, Verification: VerificationModel,
  LegacyPluginSettings: LegacyPluginSettingsModel, StarboardConfig: StarboardConfigModel, EconomyConfig: EconomyConfigModel,
  AutoResponder: AutoResponderModel, RolePanel: RolePanelModel, ModmailSnippet: ModmailSnippetModel, Warning: WarningModel,
  ModerationCase: ModerationCaseModel, StaffNote: StaffNoteModel, BanAppeal: BanAppealModel, AutomodHit: AutomodHitModel,
  WatchlistEntry: WatchlistEntryModel, UserActivity: UserActivityModel, Incident: IncidentModel, Ticket: TicketModel,
  ModmailThread: ModmailThreadModel, Suggestion: SuggestionModel, Giveaway: GiveawayModel, Poll: PollModel,
  StarboardEntry: StarboardEntryModel, ScheduledTask: TaskModel, EconomyAccount: EconomyAccountModel,
  EconomyTransaction: EconomyTransactionModel, EconomyShopItem: ShopItemModel, EconomyInventory: InventoryModel,
  MemberFlow: MemberFlowModel, DashboardAudit: DashboardAuditModel, DigestRun: DigestRunModel, JoinWelcome: JoinWelcomeModel,
  PremiumEntitlement: PremiumEntitlementModel, GuildPurge: GuildPurgeModel, DiscordAutomodState: DiscordAutomodStateModel,
  FrameworkConfig: FrameworkConfigModel, StickyMessage: StickyMessageModel, AutoChannel: AutoChannelModel,
  DehoistConfig: DehoistConfigModel, AntiNukeConfig: AntiNukeConfigModel,
};

/** The real Mongoose model for a registry entry. */
export function mongoModel(name: string): GuildModel {
  const model = MODELS[name];
  if (!model) throw new Error(`No model registered for ${name}`);
  return model as GuildModel;
}
