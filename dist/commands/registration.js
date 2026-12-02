"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.commandRegistrationData = commandRegistrationData;
exports.slashCommandRegistrationData = slashCommandRegistrationData;
/**
 * Payload sent to Discord's command-registration endpoints.
 *
 * Commands marked `guildOnly` are tagged with the Guild context so Discord
 * hides them in the DM slash menu; commands that work in DMs keep whatever
 * contexts they set themselves. Doing it here, rather than on every builder,
 * keeps the bot's startup registration, `npm run deploy` and `/sync` identical.
 * Right-click (Apps) context menus are appended after the slash commands.
 */
const discord_js_1 = require("discord.js");
const loader_1 = require("./loader");
const contextMenus_1 = require("./contextMenus");
function commandRegistrationData() {
    return [...slashCommandRegistrationData(), ...(0, contextMenus_1.contextMenuRegistrationData)()];
}
function slashCommandRegistrationData() {
    return Array.from(loader_1.commands.values(), (command) => {
        // The CommandData union also covers subcommand builders, which are never
        // registered on their own; every loaded command is a top-level chat input.
        const data = command.data.toJSON();
        if (command.guildOnly) {
            if (!data.contexts) {
                data.contexts = [discord_js_1.InteractionContextType.Guild];
            }
            data.dm_permission = false;
        }
        return data;
    });
}
