/**
 * Discord AutoMod rules that Thalor created in a server through Discord's Auto
 * Moderation API. Only rule IDs, which kinds of rule the server chose and the
 * last sync result are kept; the rules themselves live in Discord.
 */
import mongoose from "mongoose";
import "./querySafety";

const DiscordAutomodStateSchema = new mongoose.Schema({
  guildId: { type: String, required: true, unique: true, maxlength: 20 },
  /** False once the rules were removed; sync does nothing until set up again. */
  active: { type: Boolean, default: false },
  /** Which native rules the server wants, e.g. { presets: true, spam: true }. */
  kinds: { type: mongoose.Schema.Types.Mixed, default: null },
  /** Discord keyword presets: 1 profanity, 2 sexual content, 3 slurs. */
  presets: { type: [Number], default: [] },
  /** Shown to the member when Discord blocks their message. */
  customMessage: { type: String, default: null, maxlength: 150 },
  /** Rule ID per slot ("words-1", "invites", "spam" …). */
  ruleIds: { type: mongoose.Schema.Types.Mixed, default: null },
  lastSyncAt: { type: Date, default: null },
  lastSyncBy: { type: String, default: null, maxlength: 20 },
  lastError: { type: String, default: null, maxlength: 300 },
  updatedAt: { type: Date, default: Date.now },
}, { versionKey: false });

export const DiscordAutomodStateModel = mongoose.models.DiscordAutomodState
  ?? mongoose.model("DiscordAutomodState", DiscordAutomodStateSchema);
