"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.finishPurge = finishPurge;
exports.respondViaButton = respondViaButton;
/**
 * The second half of /purge: delete the chosen messages, record the case,
 * show who and what was removed, and log it. Split from purge.ts so both
 * halves stay readable; used after the confirm click and for small purges
 * that skip the preview.
 */
const discord_js_1 = require("discord.js");
const incidentHooks_1 = require("../../../services/incidentHooks");
const deletedMessages_1 = require("../../../services/deletedMessages");
const logging_1 = require("../../../services/logging");
const moderationCases_1 = require("../../../services/moderationCases");
const modLogLinks_1 = require("../../../services/modLogLinks");
const purgeRunner_1 = require("../../../services/purgeRunner");
const purgeFilters_1 = require("../../../services/purgeFilters");
const embedStyle_1 = require("../../../utils/embedStyle");
const logger_1 = require("../../../utils/logger");
async function finishPurge(ctx) {
    const { interaction, channel, guildId, toDelete } = ctx;
    const outcome = await (0, purgeRunner_1.runPurge)(toDelete.map(c => c.message), {
        deleteOne: (m) => { (0, deletedMessages_1.markMessageDeletedByBot)(m.id); return m.delete(); },
        bulkDelete: async (batch) => (await channel.bulkDelete(batch, true)).keys(),
        onBatchError: (err, size) => logger_1.logger.warn(`Purge batch of ${size} failed in channel ${channel.id} guild ${guildId}`, err),
    });
    const deletedCount = outcome.deleted;
    const skips = (0, purgeRunner_1.describePurgeSkips)(outcome);
    if (deletedCount === 0) {
        await ctx.respond({
            content: `❌ No messages were deleted${skips ? ` (${skips})` : ""}. Check my permissions in this channel.`,
            embeds: [],
            components: [],
        }).catch((err) => logger_1.logger.warn(`Could not report purge result in guild ${guildId}`, err));
        return;
    }
    // Summary of what was removed. When some deletes failed it covers the selection, and says so.
    const summary = (0, purgeFilters_1.summarizePurge)(toDelete);
    const summaryLabel = deletedCount === toDelete.length ? "Removed" : "Selected";
    // Record the case before the result so the confirmation can link to it.
    const caseOwnerId = ctx.targetId ?? interaction.user.id;
    (0, incidentHooks_1.noteIncidentDeletes)(guildId, deletedCount, `/purge by ${interaction.user.tag}`);
    const caseId = await (0, moderationCases_1.addModerationCase)({
        guildId,
        userId: caseOwnerId,
        moderatorId: interaction.user.id,
        action: "purge",
        reason: ctx.reason,
        details: `Channel: #${channel.name || channel.id} | Deleted ${deletedCount} message(s) [Filter: ${ctx.filter}]`,
    });
    const filterLine = `${ctx.filterText}${ctx.targetId ? ` + from <@${ctx.targetId}>` : ""}`;
    const resultEmbed = new discord_js_1.EmbedBuilder()
        .setColor(embedStyle_1.COLORS.danger)
        .setTitle("🗑️ Messages Purged")
        .setDescription(`Deleted **${deletedCount}** of ${toDelete.length} in <#${channel.id}>.${skips ? `\nSkipped: ${skips}.` : ""}`)
        .addFields({ name: "Filter", value: filterLine, inline: true }, { name: "Moderator", value: interaction.user.tag, inline: true }, { name: summaryLabel, value: (0, purgeFilters_1.purgeSummaryText)(summary).slice(0, 1024), inline: false })
        .setFooter((0, embedStyle_1.footer)([ctx.skippedNote, caseId ? `Case ID: ${caseId}` : ""].filter(Boolean).join(" · ") || "Purge complete"))
        .setTimestamp();
    await ctx.respond({
        content: null,
        embeds: [resultEmbed],
        components: caseId ? [(0, modLogLinks_1.caseActionsRow)(guildId, caseOwnerId, caseId)] : [],
    }).catch((err) => logger_1.logger.warn(`Could not report purge result in guild ${guildId}`, err));
    await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
        title: "🗑️ Messages Purged",
        color: embedStyle_1.COLORS.danger,
        description: `**Channel:** <#${channel.id}>\n**Deleted:** ${deletedCount}/${toDelete.length}${skips ? ` (${skips})` : ""}\n**Filter:** ${ctx.filterText}\n**User Filter:** ${ctx.targetId ? `<@${ctx.targetId}>` : "None"}\n**Reason:** ${ctx.reason}\n**Moderator:** ${interaction.user.tag}\n**${summaryLabel}:** ${(0, purgeFilters_1.purgeSummaryText)(summary)}`,
    }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, caseOwnerId, caseId)] : undefined);
}
/** Respond helper for a confirm button press (already deferred with deferUpdate). */
function respondViaButton(i) {
    return (payload) => i.editReply(payload);
}
