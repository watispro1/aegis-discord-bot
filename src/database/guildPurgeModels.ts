/**
 * Servers whose data is waiting to be deleted: one record per server.
 *
 * `left`: Thalor was removed; the purge runs once `purgeAfter` passes, and a
 * re-add before then cancels it. `request`: the server owner asked for
 * deletion and the first attempt did not finish, so the retention sweep
 * retries it. The record itself is deleted last, once every store is clean.
 */
import mongoose from "mongoose";
import "./querySafety";

const GuildPurgeSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true, maxlength: 20 },
  reason: { type: String, enum: ["left", "request"], required: true },
  purgeAfter: { type: Date, required: true },
  requestedBy: { type: String, default: null, maxlength: 20 },
  attempts: { type: Number, default: 0 },
  lastError: { type: String, default: null, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
}, { versionKey: false });
GuildPurgeSchema.index({ purgeAfter: 1 });
export const GuildPurgeModel = mongoose.models.GuildPurge ?? mongoose.model("GuildPurge", GuildPurgeSchema);
