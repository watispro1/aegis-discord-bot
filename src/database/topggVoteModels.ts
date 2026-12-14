/**
 * top.gg votes, one row per voter: when they last voted, how many votes, the
 * vote streak, and whether that vote's coin bonus is still unclaimed. Bot-wide,
 * not per server. A row is deleted 90 days after the user's last vote.
 *
 * Vote reminders, one row per user who turned them on: when the next reminder
 * is due. Deleted when they turn it off, after REMINDER_MAX_FAILURES DMs in a
 * row could not be delivered, or 90 days after their last vote or change.
 */
import mongoose from "mongoose";
import "./querySafety";

export const VOTE_RETENTION_DAYS = 90;

const TopggVoteSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, maxlength: 20 },
    lastVoteAt: { type: Date, required: true },
    weekend: { type: Boolean, default: false },
    votes: { type: Number, default: 0, min: 0 },
    perkAmount: { type: Number, default: 0, min: 0 },
    perkPending: { type: Boolean, default: false },
    perkGuildId: { type: String, default: null, maxlength: 20 },
    streak: { type: Number, default: 0, min: 0 },
    bestStreak: { type: Number, default: 0, min: 0 },
  },
  { versionKey: false },
);
TopggVoteSchema.index(
  { lastVoteAt: 1 },
  { expireAfterSeconds: VOTE_RETENTION_DAYS * 24 * 60 * 60 },
);

export const TopggVoteModel =
  mongoose.models.TopggVote ?? mongoose.model("TopggVote", TopggVoteSchema);

export const REMINDER_RETENTION_DAYS = 90;

const TopggVoteReminderSchema = new mongoose.Schema(
  {
    userId: { type: String, required: true, unique: true, maxlength: 20 },
    /** When the next "you can vote again" DM is due; null when none is waiting. */
    remindAt: { type: Date, default: null },
    /** DMs in a row that could not be delivered. */
    failures: { type: Number, default: 0, min: 0 },
    /** The user's last vote or reminder change; the row expires 90 days after it. */
    lastActiveAt: { type: Date, required: true },
  },
  { versionKey: false },
);
TopggVoteReminderSchema.index({ remindAt: 1 });
TopggVoteReminderSchema.index(
  { lastActiveAt: 1 },
  { expireAfterSeconds: REMINDER_RETENTION_DAYS * 24 * 60 * 60 },
);

export const TopggVoteReminderModel =
  mongoose.models.TopggVoteReminder ?? mongoose.model("TopggVoteReminder", TopggVoteReminderSchema);
