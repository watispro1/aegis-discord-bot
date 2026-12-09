/**
 * The last Thalor release posted to each release-notes channel, plus a short
 * lease so only one bot process posts at a time. Bot-wide, not per server: the
 * channel is in the support server and no member data is kept.
 */
import mongoose from "mongoose";
import "./querySafety";

const ReleaseAnnouncementSchema = new mongoose.Schema({
  channelId: { type: String, required: true, unique: true, maxlength: 20 },
  /** Bot version last posted here, e.g. "3.16.0"; null until the first post. */
  version: { type: String, default: null, maxlength: 20 },
  /** Dashboard version at that post, so the next post mentions it only when it changed. */
  dashboardVersion: { type: String, default: null, maxlength: 20 },
  messageId: { type: String, default: null, maxlength: 20 },
  announcedAt: { type: Date, default: null },
  leaseOwner: { type: String, default: null, maxlength: 64 },
  leaseUntil: { type: Date, default: null },
}, { versionKey: false });

export const ReleaseAnnouncementModel = mongoose.models.ReleaseAnnouncement
  ?? mongoose.model("ReleaseAnnouncement", ReleaseAnnouncementSchema);
