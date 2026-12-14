/**
 * top.gg votes, one row per voter: when they last voted, how many votes, and
 * whether that vote's coin bonus is still unclaimed. Bot-wide, not per server.
 * A row is deleted 90 days after the user's last vote.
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
  },
  { versionKey: false },
);
TopggVoteSchema.index(
  { lastVoteAt: 1 },
  { expireAfterSeconds: VOTE_RETENTION_DAYS * 24 * 60 * 60 },
);

export const TopggVoteModel =
  mongoose.models.TopggVote ?? mongoose.model("TopggVote", TopggVoteSchema);
