"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.DELETE_DATA_PROMPT = void 0;
exports.deleteDataResult = deleteDataResult;
exports.runDeleteData = runDeleteData;
const confirmation_1 = require("../../../utils/confirmation");
const logger_1 = require("../../../utils/logger");
const departures_1 = require("../../../services/guildData/departures");
const purge_1 = require("../../../services/guildData/purge");
exports.DELETE_DATA_PROMPT = [
    "**Delete everything Aegis stores about this server?**",
    "This removes settings, warnings, cases, staff notes, appeals, tickets, ModMail transcripts, Incident Mode reports, " +
        "economy balances and shop, giveaways, polls, suggestions, starboard, reminders and timed actions, automod and Trust Score data, " +
        "dashboard activity and Premium subscription records. A running Premium subscription's record stays until the subscription ends. It cannot be undone.",
    "Messages Aegis already posted in Discord stay; delete them in Discord. Aegis stays in the server with default settings.",
].join("\n\n");
/** The reply after a deletion. Pure. */
function deleteDataResult(report) {
    const premiumKept = report.stores.some(s => s.store === "PremiumEntitlement" && s.skipped);
    const keptNote = premiumKept ? " The record of this server's running Premium subscription stays until it ends; cancel it in Discord, then run this again once it has ended." : "";
    if (report.complete) {
        const scope = premiumKept ? "" : " Aegis now has no stored data for this server beyond what it records from here on.";
        return `Deleted ${report.total} record(s).${scope}${keptNote}`;
    }
    const failed = report.stores.filter(s => s.error).map(s => s.store).join(", ");
    return `Deleted ${report.total} record(s), but some stores could not be cleared (${failed}). Aegis retries those automatically within the hour.${keptNote}`;
}
async function runDeleteData(interaction) {
    const guild = interaction.guild;
    if (!guild)
        return;
    if (interaction.user.id !== guild.ownerId) {
        await interaction.editReply({ content: "Only the server owner can delete this server's data." });
        return;
    }
    const answer = await (0, confirmation_1.requestConfirmation)(interaction, { content: exports.DELETE_DATA_PROMPT, confirmLabel: "Delete all server data", timeoutMs: 60_000 });
    if (answer !== "confirmed")
        return;
    await interaction.editReply({ content: "Deleting…", components: [] }).catch(() => null);
    const report = await (0, departures_1.purgeOnRequest)(guild.id, interaction.user.id);
    logger_1.logger.info(`Owner ${interaction.user.id} deleted data for ${guild.id}: ${(0, purge_1.summarizePurge)(report)}`);
    await interaction.editReply({ content: deleteDataResult(report) });
}
