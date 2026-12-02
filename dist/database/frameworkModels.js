"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.FrameworkConfigModel = void 0;
/**
 * Per-server settings for plugins built on MythicalPluginMk3: one document per
 * server and plugin, `{ guildId, plugin, values }`. Listed in the guild data
 * registry, so it is deleted with the rest of a server's data.
 */
const mongoose_1 = __importDefault(require("mongoose"));
require("./querySafety");
const FrameworkConfigSchema = new mongoose_1.default.Schema({
    guildId: { type: String, required: true, maxlength: 20 },
    plugin: { type: String, required: true, maxlength: 64 },
    values: { type: mongoose_1.default.Schema.Types.Mixed, default: {} },
    updatedAt: { type: Date, default: Date.now },
}, { collection: "frameworkconfigs", versionKey: false, minimize: false });
FrameworkConfigSchema.index({ guildId: 1, plugin: 1 }, { unique: true });
exports.FrameworkConfigModel = mongoose_1.default.models.FrameworkConfig ?? mongoose_1.default.model("FrameworkConfig", FrameworkConfigSchema);
