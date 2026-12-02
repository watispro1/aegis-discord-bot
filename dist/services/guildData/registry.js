"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHORT_LIVED_MEMORY = exports.MEMORY_GUILD_STORES = exports.AEGIS_RETENTION = exports.AEGIS_GUILD_COLLECTIONS = exports.NOT_GUILD_SCOPED = exports.MONGO_GUILD_STORES = void 0;
exports.mongoModel = mongoModel;
/**
 * Every place Aegis keeps data about a server, in one list.
 *
 * purgeGuildData() deletes from each entry here and the retention sweep reads
 * the retention windows from it, so a store missing from this file is a store
 * that keeps data after a server is removed. tests/guildDataRegistry.test.ts
 * fails when a Mongo model with a guildId field, or an AegisDB collection, is
 * neither listed here nor in NOT_GUILD_SCOPED with a reason.
 */
const mongo_1 = require("../../database/mongo");
const economyModels_1 = require("../../database/economyModels");
const modmailModels_1 = require("../../database/modmailModels");
const premiumModels_1 = require("../../database/premiumModels");
const guildPurgeModels_1 = require("../../database/guildPurgeModels");
const discordAutomodModels_1 = require("../../database/discordAutomodModels");
const frameworkModels_1 = require("../../database/frameworkModels");
const incidentStore_1 = require("../incidentStore");
const memberFlow_1 = require("../memberFlow");
const economyLogic_1 = require("../economyLogic");
const YEAR = 365;
exports.MONGO_GUILD_STORES = [
    { model: "GuildConfig", label: "server settings" },
    { model: "AutomodConfig", label: "automod settings" },
    { model: "DiscordAutomodState", label: "Discord AutoMod rule IDs" },
    { model: "Verification", label: "verification settings" },
    { model: "LegacyPluginSettings", label: "old feature settings" },
    { model: "StarboardConfig", label: "starboard settings" },
    { model: "EconomyConfig", label: "economy settings" },
    { model: "FrameworkConfig", label: "plugin settings" },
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
    { model: "EconomyTransaction", label: "economy transactions", retention: { field: "createdAt", days: economyLogic_1.TRANSACTION_TTL_DAYS } },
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
exports.NOT_GUILD_SCOPED = {
    DashboardSession: "a person's login, kept 7 days; its cached server list is theirs, not the server's",
    DashboardRateLimit: "hashed client address per minute, no server ID",
    StripeEvent: "Stripe event IDs only, kept 30 days",
    StatusSample: "bot health samples, no server or user data",
    StatusNotice: "public status page notices",
    ReleaseAnnouncement: "last release posted per release-notes channel, bot-wide; no member data",
};
var guildData_1 = require("../../database/aegisDb/guildData");
Object.defineProperty(exports, "AEGIS_GUILD_COLLECTIONS", { enumerable: true, get: function () { return guildData_1.AEGIS_GUILD_COLLECTIONS; } });
Object.defineProperty(exports, "AEGIS_RETENTION", { enumerable: true, get: function () { return guildData_1.AEGIS_RETENTION; } });
/** In-memory state tied to a server, cleared by the purge. `before` runs ahead of the database deletes. */
exports.MEMORY_GUILD_STORES = [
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
];
/**
 * Short-lived memory not cleared by the purge: each expires on its own within
 * minutes and holds nothing that is written back to the database.
 */
exports.SHORT_LIVED_MEMORY = {
    economyConfigCache: "economy settings, 30 seconds",
    modmailThreadOwners: "ModMail thread lookups, 60 seconds",
    incidentJoinTracker: "join timestamps for raid detection, a few minutes",
    verificationCaptchas: "pending captcha answers, minutes",
    rateLimits: "command cooldowns and spam counters, seconds to minutes",
};
const MODELS = {
    GuildConfig: mongo_1.GuildConfigModel, AutomodConfig: mongo_1.AutomodModel, Verification: mongo_1.VerificationModel,
    LegacyPluginSettings: mongo_1.LegacyPluginSettingsModel, StarboardConfig: mongo_1.StarboardConfigModel, EconomyConfig: economyModels_1.EconomyConfigModel,
    AutoResponder: mongo_1.AutoResponderModel, RolePanel: mongo_1.RolePanelModel, ModmailSnippet: modmailModels_1.ModmailSnippetModel, Warning: mongo_1.WarningModel,
    ModerationCase: mongo_1.ModerationCaseModel, StaffNote: mongo_1.StaffNoteModel, BanAppeal: mongo_1.BanAppealModel, AutomodHit: mongo_1.AutomodHitModel,
    WatchlistEntry: mongo_1.WatchlistEntryModel, UserActivity: mongo_1.UserActivityModel, Incident: incidentStore_1.IncidentModel, Ticket: mongo_1.TicketModel,
    ModmailThread: modmailModels_1.ModmailThreadModel, Suggestion: mongo_1.SuggestionModel, Giveaway: mongo_1.GiveawayModel, Poll: mongo_1.PollModel,
    StarboardEntry: mongo_1.StarboardEntryModel, ScheduledTask: mongo_1.TaskModel, EconomyAccount: economyModels_1.EconomyAccountModel,
    EconomyTransaction: economyModels_1.EconomyTransactionModel, EconomyShopItem: economyModels_1.ShopItemModel, EconomyInventory: economyModels_1.InventoryModel,
    MemberFlow: memberFlow_1.MemberFlowModel, DashboardAudit: mongo_1.DashboardAuditModel, DigestRun: modmailModels_1.DigestRunModel, JoinWelcome: mongo_1.JoinWelcomeModel,
    PremiumEntitlement: premiumModels_1.PremiumEntitlementModel, GuildPurge: guildPurgeModels_1.GuildPurgeModel, DiscordAutomodState: discordAutomodModels_1.DiscordAutomodStateModel,
    FrameworkConfig: frameworkModels_1.FrameworkConfigModel,
};
/** The real Mongoose model for a registry entry. */
function mongoModel(name) {
    const model = MODELS[name];
    if (!model)
        throw new Error(`No model registered for ${name}`);
    return model;
}
