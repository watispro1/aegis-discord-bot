"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CASE_HISTORY_LIMIT = void 0;
exports.caseHistoryLine = caseHistoryLine;
exports.attachTimeoutActions = attachTimeoutActions;
/**
 * The buttons under a /timeout result: Undo (5 minutes), Extend (+1h) and
 * Case History. Split from timeout.ts to keep it under the 400-line limit;
 * the handler is now guarded so a failed press answers instead of throwing.
 */
const embedStyle_1 = require("../../../utils/embedStyle");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../../database/mongo");
const hierarchy_1 = require("../../../permissions/hierarchy");
const logging_1 = require("../../../services/logging");
const moderationCases_1 = require("../../../services/moderationCases");
const moderationUndo_1 = require("../../../services/moderationUndo");
const modLogLinks_1 = require("../../../services/modLogLinks");
const collectorGuard_1 = require("../../../utils/collectorGuard");
const listPager_1 = require("../../../utils/listPager");
const logger_1 = require("../../../utils/logger");
const safeText_1 = require("../../../utils/safeText");
const softFail_1 = require("../../../utils/softFail");
const logic_1 = require("./logic");
/** How many cases the Case History button pages through. */
exports.CASE_HISTORY_LIMIT = 25;
/** One line of the Case History list. Pure. */
function caseHistoryLine(c, idx) {
    const at = Math.floor(new Date(c.createdAt).getTime() / 1000);
    const id = c._id ? ` · \`…${String(c._id).slice(-6)}\`` : "";
    return `**${idx + 1}.** \`${c.action.toUpperCase()}\`${c.revoked ? " *(revoked)*" : ""} — ${(0, safeText_1.truncate)(String(c.reason || "No reason").replace(/\s+/g, " "), 200)} (<t:${at}:R>)${id}`;
}
function attachTimeoutActions(ctx) {
    const { interaction, resultMsg, target, guildId, caseId, appliedAt, resultEmbed } = ctx;
    const actionCollector = resultMsg.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        time: moderationUndo_1.UNDO_WINDOW_MS,
    });
    actionCollector.on("collect", (bi) => (0, collectorGuard_1.guardCollect)("timeout-actions", bi, async () => {
        if (!(0, moderationUndo_1.canPressUndo)("timeout", bi.memberPermissions)) {
            await bi.reply({ content: "❌ Only moderators can use these buttons.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const hierarchyOk = await (0, hierarchy_1.isRoleHierarchyValid)(interaction.client, guildId, bi.user.id, target.id);
        if (!hierarchyOk) {
            await bi.reply({
                content: "❌ You cannot change this timeout because the member has an equal or higher role.",
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
            return;
        }
        if (bi.customId === `timeout_undo_${target.id}`) {
            if (!(0, moderationUndo_1.isUndoWindowOpen)(appliedAt, Date.now())) {
                await bi.reply({ content: "⏱️ The 5-minute undo window has passed. Use `/removetimeout` instead.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await bi.deferUpdate();
            const refreshedMember = await interaction.guild.members.fetch(target.id).catch(() => null);
            if (!refreshedMember) {
                await bi.followUp({ content: "❌ Member no longer found in the server.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            try {
                await refreshedMember.timeout(null, (0, safeText_1.auditReason)(`Timeout undone by ${bi.user.tag}`));
            }
            catch (undoErr) {
                logger_1.logger.warn(`Undo timeout failed for ${target.id} in ${guildId}`, undoErr);
                await bi.followUp({ content: "❌ Could not lift the timeout. Check my permissions.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const revoked = caseId ? await (0, moderationCases_1.revokeModerationCase)(guildId, caseId, bi.user.id) : false;
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: "↩️ Timeout Undone",
                color: embedStyle_1.COLORS.ok,
                description: `**User:** ${target.user.tag} (<@${target.user.id}>)\n**Undone by:** ${bi.user.tag}${caseId ? `\n**Case:** \`${caseId}\`${revoked ? " (marked revoked)" : ""}` : ""}`,
            }, "modActions", caseId ? [(0, modLogLinks_1.modLogRow)(guildId, target.id, caseId)] : undefined);
            actionCollector.stop("undone");
            await bi.editReply({
                embeds: [resultEmbed.setColor(embedStyle_1.COLORS.ok).setTitle("↩️ Timeout Undone")],
                components: [new discord_js_1.ActionRowBuilder().addComponents((0, moderationUndo_1.buildUndoButton)(`timeout_undo_${target.id}`, "done"))],
            });
        }
        else if (bi.customId === `timeout_extend_${target.id}`) {
            await bi.deferUpdate();
            const refreshedMember = await interaction.guild.members.fetch(target.id).catch(() => null);
            if (!refreshedMember) {
                await bi.followUp({ content: "❌ Member no longer found in the server.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const { untilMs, durationMs } = (0, logic_1.extendedTimeout)(refreshedMember.communicationDisabledUntil, Date.now());
            const newUntil = new Date(untilMs);
            const extended = (await refreshedMember.timeout(durationMs, (0, safeText_1.auditReason)(`Timeout extended +1h by ${bi.user.tag}`))
                .catch((0, softFail_1.softFail)(`Timeout extension for ${target.id} in ${guildId}`))) !== null;
            if (!extended) {
                // Don't record or log an extension that did not happen.
                await bi.followUp({ content: "❌ Could not extend the timeout. Check my permissions and role position.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const extendCaseId = await (0, moderationCases_1.addModerationCase)({
                guildId,
                userId: target.id,
                moderatorId: bi.user.id,
                action: "timeout",
                reason: `Timeout extended by +1h via quick action by ${bi.user.tag}`,
                details: `Extended until ${newUntil.toISOString()}`,
            });
            await (0, logging_1.sendGuildLog)(interaction.client, guildId, {
                title: "⏱️ Timeout Extended (+1h)",
                color: embedStyle_1.COLORS.warn,
                description: `**User:** ${target.user.tag} (<@${target.user.id}>)\n**Extended by:** ${bi.user.tag}\n**New Expiry:** <t:${Math.floor(newUntil.getTime() / 1000)}:R>`,
            }, "modActions", [(0, modLogLinks_1.modLogRow)(guildId, target.id, extendCaseId)]);
            await bi.followUp({
                content: `⏩ Timeout extended. New expiry: <t:${Math.floor(newUntil.getTime() / 1000)}:R>`,
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        else if (bi.customId === `timeout_cases_${target.id}`) {
            const cases = await mongo_1.ModerationCaseModel.find({ guildId, userId: target.id })
                .select("_id action reason revoked createdAt")
                .sort({ createdAt: -1 })
                .limit(exports.CASE_HISTORY_LIMIT)
                .lean();
            // Paged (it used to stop at 5) and ephemeral; only the presser can turn pages.
            await (0, listPager_1.replyPagedList)(bi, {
                title: `📜 Recent cases for ${target.user.tag}`,
                lines: cases.map((c, idx) => caseHistoryLine(c, idx)),
                empty: `✅ <@${target.id}> has no moderation cases recorded.`,
                perPage: 8,
                note: cases.length >= exports.CASE_HISTORY_LIMIT ? `Newest ${exports.CASE_HISTORY_LIMIT} · /case user for all` : "/case view for details",
                ephemeral: true,
            });
        }
    }));
    actionCollector.on("end", async (_c, endReason) => {
        if (endReason === "undone")
            return;
        await interaction.editReply({ components: [] }).catch(() => null);
    });
}
