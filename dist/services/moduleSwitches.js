"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MODULE_LABELS = void 0;
exports.moduleEnabled = moduleEnabled;
exports.moduleOffMessage = moduleOffMessage;
/**
 * Whole-module on/off switches set on the dashboard (tickets, giveaways,
 * scheduled messages, ban appeals). An off module refuses new use: no new
 * tickets, giveaways, scheduled messages or appeal submissions. Anything that
 * already exists keeps working, so switching a module off never loses data.
 */
const configuration_1 = require("./configuration");
const guildConfigNormalize_1 = require("./guildConfigNormalize");
exports.MODULE_LABELS = {
    tickets: "Tickets",
    giveaways: "Giveaways",
    scheduled: "Scheduled messages",
    appeals: "Ban appeals",
};
/** Fails open (true) when the config cannot be read, so a database blip never disables a module. */
async function moduleEnabled(guildId, key) {
    if (!guildId)
        return true;
    try {
        return (0, guildConfigNormalize_1.normalizeModuleSwitches)((await (0, configuration_1.getGuildConfig)(guildId)).modules)[key];
    }
    catch {
        return true;
    }
}
function moduleOffMessage(key) {
    return `❌ ${exports.MODULE_LABELS[key]} are switched off in this server. A server manager can turn them back on from the dashboard's Modules & backup page.`;
}
