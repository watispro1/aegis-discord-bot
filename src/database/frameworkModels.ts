/**
 * Per-server settings for plugins built on MythicalPluginMk3: one document per
 * server and plugin, `{ guildId, plugin, values }`. Listed in the guild data
 * registry, so it is deleted with the rest of a server's data.
 */
import mongoose from "mongoose";
import "./querySafety";

const FrameworkConfigSchema = new mongoose.Schema({
  guildId: { type: String, required: true, maxlength: 20 },
  plugin: { type: String, required: true, maxlength: 64 },
  values: { type: mongoose.Schema.Types.Mixed, default: {} },
  updatedAt: { type: Date, default: Date.now },
}, { collection: "frameworkconfigs", versionKey: false, minimize: false });
FrameworkConfigSchema.index({ guildId: 1, plugin: 1 }, { unique: true });

export const FrameworkConfigModel = mongoose.models.FrameworkConfig ?? mongoose.model("FrameworkConfig", FrameworkConfigSchema);
