"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.EXPIRED_COMPONENT_MESSAGE = void 0;
exports.answerExpiredComponent = answerExpiredComponent;
/**
 * Answer a component interaction that nothing handled, for example a button on
 * a message from before a restart or one whose collector has already ended.
 * Without this the member sees Discord's "This interaction failed" after three
 * seconds and has no idea that running the command again fixes it.
 */
const discord_js_1 = require("discord.js");
exports.EXPIRED_COMPONENT_MESSAGE = "⌛ That button or menu isn't active for you any more. Run the command again to get a fresh one.";
/**
 * Give an active collector a moment to take the interaction first. If nobody
 * acknowledged it, explain how to get fresh buttons. Returns true when the
 * fallback answered.
 */
async function answerExpiredComponent(interaction, waitMs = 2000, pollMs = 100) {
    for (let waited = 0; waited < waitMs; waited += pollMs) {
        if (interaction.replied || interaction.deferred)
            return false;
        await new Promise(resolve => setTimeout(resolve, pollMs));
    }
    if (interaction.replied || interaction.deferred)
        return false;
    try {
        await interaction.reply({ content: exports.EXPIRED_COMPONENT_MESSAGE, flags: discord_js_1.MessageFlags.Ephemeral });
        return true;
    }
    catch {
        // The three-second token ran out or Discord already answered it.
        return false;
    }
}
