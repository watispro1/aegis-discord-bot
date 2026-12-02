"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.InteractionRouter = void 0;
exports.componentFailureMessage = componentFailureMessage;
/**
 * A small customId router for buttons, select menus and modal submits.
 *
 * Each route matches a customId either by prefix (a string) or by regular
 * expression. The first matching route wins, so more specific routes go first
 * when two could match. customId formats are part of the bot's public surface:
 * buttons on messages posted months ago still carry the old IDs, so a route's
 * pattern must keep matching everything it matched before.
 */
const discord_js_1 = require("discord.js");
const logger_1 = require("../../utils/logger");
const errorReport_1 = require("../../utils/errorReport");
/** What a member sees when a button, menu or modal handler throws: a known Discord refusal explained, else a retry hint, plus the error ID. */
function componentFailureMessage(err, routeName, errorId) {
    const report = (0, errorReport_1.describeCommandError)(err, routeName, errorId);
    if (report.silent)
        return null;
    if (report.expected)
        return report.message;
    return `⚠️ That button or menu didn't work. Run the command again to get a fresh one.\n-# Error ID: \`${errorId}\``;
}
class InteractionRouter {
    routes;
    constructor(routes) {
        this.routes = [...routes];
    }
    /** The route that would handle this customId, or null. */
    find(customId) {
        for (const route of this.routes) {
            if (typeof route.match === "string") {
                if (customId.startsWith(route.match))
                    return { route, match: null };
                continue;
            }
            const match = customId.match(route.match);
            if (match)
                return { route, match };
        }
        return null;
    }
    /**
     * Run the matching handler. Returns false when no route matched (component
     * collectors inside commands handle their own IDs), true otherwise. A handler
     * that throws gets a generic ephemeral error so the user is never left with
     * "This interaction failed".
     */
    async dispatch(interaction) {
        const customId = interaction.customId;
        if (!customId)
            return false;
        const hit = this.find(customId);
        if (!hit)
            return false;
        try {
            // Handlers get the full discord.js interaction; tests pass a stand-in.
            await hit.route.handle(interaction, hit.match);
        }
        catch (err) {
            const errorId = (0, errorReport_1.newErrorId)();
            logger_1.logger.child({ errorId, component: hit.route.name }).error(`[${errorId}] Component handler "${hit.route.name}" failed for customId "${customId}":`, err);
            const message = componentFailureMessage(err, hit.route.name, errorId);
            if (!message)
                return true;
            if (!interaction.replied && !interaction.deferred) {
                await interaction.reply({ content: message, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
            }
            else if (interaction.deferred && !interaction.replied) {
                await interaction.editReply({ content: message }).catch(() => null);
            }
        }
        return true;
    }
}
exports.InteractionRouter = InteractionRouter;
