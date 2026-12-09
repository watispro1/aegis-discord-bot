/** Starboard, Ghost Watch, ban appeals, automod hit log and member activity models. Split out of mongo.ts. */
import mongoose from "mongoose";
import "./querySafety";

// Starboard

/**
 * Per-guild starboard configuration stored in MongoDB.
 * Read on every starboard reaction (cached in services/starboard.ts).
 */
const StarboardConfigSchema = new mongoose.Schema({
  guildId:         { type: String, required: true, unique: true },
  channelId:       { type: String, default: null },       // target channel
  emoji:           { type: String, default: "⭐" },        // trigger emoji
  threshold:       { type: Number, default: 3 },          // minimum reactions
  selfStar:        { type: Boolean, default: false },      // allow author to star own message
  ignoredChannels: { type: [String], default: [] },       // channels excluded from starring
  ignoredRoles:    { type: [String], default: [] },       // roles whose messages are excluded
  enabled:         { type: Boolean, default: true },
  updatedAt:       { type: Date, default: Date.now },
});
export const StarboardConfigModel = mongoose.model("StarboardConfig", StarboardConfigSchema);

/**
 * Tracks messages that have already been posted to the starboard to prevent
 * duplicate entries and enable live count updates on the starboard embed.
 */
const StarboardEntrySchema = new mongoose.Schema({
  guildId:         { type: String, required: true },
  sourceChannelId: { type: String, required: true },  // channel of original message
  sourceMessageId: { type: String, required: true },  // ID of original message
  authorId:        { type: String, required: true },
  starboardMessageId: { type: String, required: true }, // posted embed message ID
  starboardChannelId: { type: String, default: null },  // channel the embed was posted in (null on older entries)
  starCount:       { type: Number, default: 0 },
  excerpt:         { type: String, default: null },     // short plain text of the original, for /starboard top
  createdAt:       { type: Date, default: Date.now },
});
StarboardEntrySchema.index({ guildId: 1, sourceMessageId: 1 }, { unique: true });
StarboardEntrySchema.index({ guildId: 1, createdAt: -1 });
// /starboard top: equality on guild (and author), sort by stars, range on createdAt for a period.
StarboardEntrySchema.index({ guildId: 1, starCount: -1, createdAt: 1 });
StarboardEntrySchema.index({ guildId: 1, authorId: 1, starCount: -1, createdAt: 1 });
export const StarboardEntryModel = mongoose.model("StarboardEntry", StarboardEntrySchema);

// Ghost Watch (Watchlist)

/**
 * A watchlist entry places a member under silent staff surveillance.
 * Any activity event (message, edit, delete, join, leave, role change) fires
 * an instant DM to the moderator who placed the watch.
 */
const WatchlistEntrySchema = new mongoose.Schema({
  guildId:      { type: String, required: true },
  targetId:     { type: String, required: true },   // watched member
  moderatorId:  { type: String, required: true },   // receives DM alerts
  reason:       { type: String, default: null },
  expiresAt:    { type: Date, default: null },       // null = indefinite
  events:       { type: [String], default: ["message", "edit", "delete", "join", "leave", "roleChange"] },
  alertCount:   { type: Number, default: 0 },        // how many alerts fired
  alertChannelId: { type: String, default: null },   // optional staff channel that also gets alerts
  createdAt:    { type: Date, default: Date.now },
});
WatchlistEntrySchema.index({ guildId: 1, targetId: 1, moderatorId: 1 }, { unique: true });
WatchlistEntrySchema.index({ guildId: 1, targetId: 1 });
WatchlistEntrySchema.index({ expiresAt: 1 });  // S1: speeds up expiry scan and deleteMany
export const WatchlistEntryModel = mongoose.model("WatchlistEntry", WatchlistEntrySchema);

// Ban Appeal Workflow

/**
 * When a member is banned, Thalor generates a unique appeal code and persists
 * the appeal record. Staff can approve/deny via the /appeal command.
 */
const BanAppealSchema = new mongoose.Schema({
  appealCode:   { type: String, required: true, unique: true },  // e.g. "AGS-3F9X"
  guildId:      { type: String, required: true },
  userId:       { type: String, required: true },
  moderatorId:  { type: String, required: true },               // who issued the ban
  banReason:    { type: String, required: true },
  appealText:   { type: String, default: null },                // submitted by the banned user
  status:       { type: String, enum: ["pending", "approved", "denied", "expired"], default: "pending" },
  reviewedBy:   { type: String, default: null },
  reviewNote:   { type: String, default: null },
  reviewedAt:   { type: Date, default: null },
  createdAt:    { type: Date, default: Date.now },
  expiresAt:    { type: Date, default: null },                  // optional appeal deadline
});
BanAppealSchema.index({ guildId: 1, status: 1, createdAt: -1 });
BanAppealSchema.index({ guildId: 1, userId: 1 });
export const BanAppealModel = mongoose.model("BanAppeal", BanAppealSchema);

// Automod Hit Log (for Mod Report analytics)

/**
 * Each automod enforcement action is recorded here so /modreport can aggregate
 * trend data: top triggered rules, busiest hours, most flagged users, etc.
 */
const AutomodHitSchema = new mongoose.Schema({
  guildId:    { type: String, required: true },
  userId:     { type: String, required: true },
  channelId:  { type: String, required: true },
  rule:       { type: String, required: true },   // "words" | "links" | "mentions" | "spam" | "caps"
  action:     { type: String, required: true },   // "delete" | "timeout" | "warn"
  content:    { type: String, default: null },    // truncated snippet (max 200 chars)
  triggeredAt:{ type: Date, default: Date.now },
});
AutomodHitSchema.index({ guildId: 1, triggeredAt: -1 });
AutomodHitSchema.index({ guildId: 1, userId: 1, triggeredAt: -1 });
AutomodHitSchema.index({ guildId: 1, rule: 1, triggeredAt: -1 });
export const AutomodHitModel = mongoose.model("AutomodHit", AutomodHitSchema);

const UserActivitySchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  userId: { type: String, required: true },
  messageCount: { type: Number, default: 0 },
  lastMessageAt: { type: Date, default: Date.now },
  lastMessageDate: { type: String, default: '' },
  // UTC days ("2026-11-01") with at least one message, last 30 days only. Counts, never content.
  recentDays: { type: [String], default: [] },
});
UserActivitySchema.index({ guildId: 1, userId: 1 }, { unique: true });
// Members silent for 180 days lose their activity counters (Trust Score privacy TTL).
UserActivitySchema.index({ lastMessageAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });
export const UserActivityModel = mongoose.model('UserActivity', UserActivitySchema);


/**
 * Servers Thalor has posted its one-time "thanks for adding Thalor" welcome in.
 * The unique key makes the claim race-safe; the TTL lets a server that re-adds
 * Thalor more than 30 days later see the welcome again.
 */
const JoinWelcomeSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  sentAt: { type: Date, default: Date.now },
});
JoinWelcomeSchema.index({ sentAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });
export const JoinWelcomeModel = mongoose.model("JoinWelcome", JoinWelcomeSchema);

const GiveawaySchema = new mongoose.Schema({
  guildId:       { type: String, required: true },
  channelId:     { type: String, required: true },
  messageId:     { type: String, required: true, unique: true },
  prize:         { type: String, required: true },
  description:   { type: String, default: null },
  winnerCount:   { type: Number, default: 1 },
  requiredRoleId:{ type: String, default: null },
  requiredLevel: { type: Number, default: 0 },
  minAccountAgeDays: { type: Number, default: 0, min: 0, max: 3650 },
  minMemberDays: { type: Number, default: 0, min: 0, max: 365 },
  hostId:        { type: String, required: true },
  entrants:      { type: [String], default: [] },
  winners:       { type: [String], default: [] },
  // Everyone who has won this giveaway before a reroll, so rerolls pick new people.
  previousWinners: { type: [String], default: [] },
  // Server boosters get `boosterMultiplier` tickets; boosting is checked when they enter.
  boosterMultiplier: { type: Number, default: 1, min: 1, max: 10 },
  boosterEntrants: { type: [String], default: [] },
  // Members holding bonusRoleId when they enter get `bonusEntries` tickets.
  bonusRoleId:   { type: String, default: null },
  bonusEntries:  { type: Number, default: 1, min: 1, max: 10 },
  bonusEntrants: { type: [String], default: [] },
  // Ended with /giveaway cancel: no winners drawn, never rerolled.
  cancelled:     { type: Boolean, default: false },
  endsAt:        { type: Date, required: true },
  endedAt:       { type: Date, default: null },
  ended:         { type: Boolean, default: false },
  // End/reroll guards (see services/giveawayTransitions): false while one end
  // is drawing winners; rerollSeq is bumped by each successful reroll.
  winnersDrawn:  { type: Boolean, default: null },
  rerollSeq:     { type: Number, default: 0 },
  createdAt:     { type: Date, default: Date.now },
});
GiveawaySchema.index({ guildId: 1, ended: 1, endsAt: 1 });
GiveawaySchema.index({ ended: 1, winnersDrawn: 1 }); // boot restore across all guilds
export const GiveawayModel = mongoose.model("Giveaway", GiveawaySchema);

/**
 * A /poll. Votes live here (not in memory) so buttons keep working and timed
 * polls still close after a restart. `votes` maps user ID → picked option indices.
 */
const PollSchema = new mongoose.Schema({
  guildId:      { type: String, required: true },
  channelId:    { type: String, required: true },
  messageId:    { type: String, required: true, unique: true },
  creatorId:    { type: String, required: true },
  creatorTag:   { type: String, default: "" },
  question:     { type: String, required: true, maxlength: 300 },
  options:      { type: [String], required: true },
  multiselect:  { type: Boolean, default: false },
  anonymous:    { type: Boolean, default: false },
  imageUrl:     { type: String, default: null },
  votes:        { type: mongoose.Schema.Types.Mixed, default: {} },
  endsAt:       { type: Date, default: null },
  closeTaskId:  { type: String, default: null },
  ended:        { type: Boolean, default: false },
  endedAt:      { type: Date, default: null },
  createdAt:    { type: Date, default: Date.now },
}, { minimize: false });
PollSchema.index({ guildId: 1, ended: 1 });
export const PollModel = mongoose.model("Poll", PollSchema);
