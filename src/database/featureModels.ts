/**
 * Settings for the opt-in channel and member features added after 4.3.0:
 * sticky messages, auto-thread and auto-publish channels, nickname cleanup
 * (dehoist) and anti-nuke (4.5.0). Each is off until staff turn it on, so a server with no rows here
 * sees no change in behaviour.
 */
import mongoose from "mongoose";
import "./querySafety";

/** One sticky message per channel, re-posted at the bottom after new messages. */
const StickyMessageSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  channelId: { type: String, required: true, unique: true },
  content: { type: String, required: true, maxlength: 2000 },
  /** Post as an embed card (true) or as plain text. */
  embed: { type: Boolean, default: true },
  /** The copy Thalor posted last, deleted when the next one goes up. */
  lastMessageId: { type: String, default: null },
  createdBy: { type: String, required: true },
  updatedAt: { type: Date, default: Date.now },
});
StickyMessageSchema.index({ guildId: 1 });
export const StickyMessageModel = mongoose.model("StickyMessage", StickyMessageSchema);

/** A channel where Thalor opens a thread on each new message, publishes each announcement, or both. */
const AutoChannelSchema = new mongoose.Schema({
  guildId: { type: String, required: true },
  channelId: { type: String, required: true, unique: true },
  thread: { type: Boolean, default: false },
  /** Thread name template; {user}, {content} and {date} are filled in. */
  threadName: { type: String, default: null, maxlength: 100 },
  /** Minutes of inactivity before Discord archives the thread (60, 1440, 4320 or 10080). */
  archiveMinutes: { type: Number, default: 1440 },
  threadBots: { type: Boolean, default: false },
  publish: { type: Boolean, default: false },
  publishBots: { type: Boolean, default: false },
  updatedAt: { type: Date, default: Date.now },
});
AutoChannelSchema.index({ guildId: 1 });
export const AutoChannelModel = mongoose.model("AutoChannel", AutoChannelSchema);

/** Per-server nickname cleanup: strips characters used to hoist a name to the top of the member list. */
const DehoistConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  enabled: { type: Boolean, default: false },
  /** Used when nothing is left after cleaning. */
  fallbackName: { type: String, default: "Member", maxlength: 32 },
  updatedAt: { type: Date, default: Date.now },
});
export const DehoistConfigModel = mongoose.model("DehoistConfig", DehoistConfigSchema);

/** Per-server anti-nuke (opt-in): thresholds, the response and who is never acted on. */
const AntiNukeConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true },
  enabled: { type: Boolean, default: false },
  threshold: { type: Number, default: 3 },
  windowSeconds: { type: Number, default: 10 },
  /** "strip" removes the executor's dangerous roles; "timeout" times them out. */
  action: { type: String, enum: ["strip", "timeout"], default: "strip" },
  timeoutMinutes: { type: Number, default: 60 },
  whitelistUsers: { type: [String], default: [] },
  whitelistRoles: { type: [String], default: [] },
  updatedAt: { type: Date, default: Date.now },
});
export const AntiNukeConfigModel = mongoose.model("AntiNukeConfig", AntiNukeConfigSchema);
