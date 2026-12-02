"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.COLLECT_FAILED = void 0;
exports.guardCollect = guardCollect;
/**
 * Runs a component-collector "collect" handler so a failure (an expired
 * interaction, a Discord API error, a database blip) is logged and answered
 * with a short ephemeral notice instead of becoming an unhandled promise
 * rejection that leaves the user with "This interaction failed".
 */
const discord_js_1 = require("discord.js");
const logger_1 = require("./logger");
exports.COLLECT_FAILED = "⚠️ That didn't work: the request expired or Discord refused it. Run the command again.";
async function guardCollect(label, i, handler) {
    try {
        await handler();
    }
    catch (err) {
        logger_1.logger.warn(`Collector handler failed (${label}):`, err);
        try {
            if (i.deferred || i.replied)
                await i.followUp({ content: exports.COLLECT_FAILED, flags: discord_js_1.MessageFlags.Ephemeral });
            else
                await i.reply({ content: exports.COLLECT_FAILED, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        catch {
            // The interaction token is gone; nothing more to say.
        }
    }
}
