"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.CASE_AUTOCOMPLETE_SCAN = exports.CASE_EXPORT_MAX_BYTES = void 0;
exports.caseExportProblem = caseExportProblem;
exports.caseIdHelp = caseIdHelp;
exports.caseChoice = caseChoice;
const discord_js_1 = require("discord.js");
const mongoose_1 = require("mongoose");
const mongo_1 = require("../../database/mongo");
const logging_1 = require("../../services/logging");
const moderationCases_1 = require("../../services/moderationCases");
const casePaging_1 = require("../../services/casePaging");
const premium_1 = require("../../services/premium");
const premiumLimits_1 = require("../../services/premiumLimits");
const user_1 = require("./case/user");
const safeText_1 = require("../../utils/safeText");
const autocomplete_1 = require("../../utils/autocomplete");
const confirmation_1 = require("../../utils/confirmation");
const caseSearch_1 = require("../shared/caseSearch");
const caseLookup_1 = require("./lib/caseLookup");
const presets_1 = require("./lib/presets");
/** Discord's attachment limit for a bot is 10 MiB; stay under it with room for the request itself. */
exports.CASE_EXPORT_MAX_BYTES = 9_500_000;
/** Why /case export can't send a file, or null when it can. Pure. */
function caseExportProblem(found, max, bytes, upsell = "") {
    if (found > max) {
        return `❌ This server has more than ${max.toLocaleString("en-US")} moderation cases, the most one export holds. The Cases page on the dashboard exports a filtered range as CSV.${upsell}`;
    }
    if (bytes > exports.CASE_EXPORT_MAX_BYTES)
        return "❌ The export is larger than Discord lets a bot attach. The Cases page on the dashboard exports a filtered range as CSV.";
    return null;
}
/** How many recent cases the case_id autocomplete searches. */
exports.CASE_AUTOCOMPLETE_SCAN = 200;
/** Shown when a case ID is malformed or unknown, pointing at where IDs come from. */
function caseIdHelp(caseId, problem) {
    const shown = caseId.length > 40 ? `${caseId.slice(0, 40)}…` : caseId;
    return problem === "invalid"
        ? `❌ \`${shown}\` is not a case ID. Pick one from the list as you type, or find it with \`/case user\`.`
        : `❌ No case \`${shown}\` in this server. It may have been deleted or expired; \`/case user\` lists a member's cases.`;
}
/** One autocomplete entry for a case: action, reason and age, with the full ID as the value. */
function caseChoice(record, now = Date.now()) {
    const id = String(record._id);
    const reason = (record.reason || "No reason").replace(/\s+/g, " ");
    return {
        name: `${record.action.toUpperCase()} · ${(0, autocomplete_1.shortAge)(record.createdAt, now)} · ${reason.slice(0, 48)} · …${id.slice(-6)}`,
        value: id,
        keywords: `${record.userId} ${reason}`,
    };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("case")
        .setDescription("Moderation case lookup, search, reason edits, deletion, and log export.")
        .setDMPermission(false)
        .addSubcommand(sub => sub
        .setName("view")
        .setDescription("View one moderation case or warning in full.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("user")
        .setDescription("List a member's moderation cases, newest first, with paging.")
        .addUserOption(opt => opt.setName("user").setDescription("The member whose cases to list").setRequired(true))
        .addStringOption(opt => opt.setName("action").setDescription("Only cases with this action")
        .addChoices(...casePaging_1.CASE_USER_ACTIONS.map(a => ({ name: a, value: a }))))
        .addBooleanOption(opt => opt.setName("hide_revoked").setDescription("Leave out cases that were undone (default: show them)")))
        .addSubcommand(caseSearch_1.addCaseSearchSubcommand)
        .addSubcommand(sub => sub
        .setName("edit")
        .setDescription("Rewrite the reason on a moderation case or warning.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true))
        .addStringOption(opt => opt.setName("reason").setDescription("The new reason: pick a preset or type your own").setRequired(true).setMaxLength(512).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("delete")
        .setDescription("Permanently delete a case record (Administrator). Does not undo the action.")
        .addStringOption(opt => opt.setName("case_id").setMaxLength(100).setDescription("Case ID; start typing to pick a recent case").setRequired(true).setAutocomplete(true)))
        .addSubcommand(sub => sub
        .setName("export")
        .setDescription("Download this server's moderation cases as a JSON file (Manage Server)."))
        .setDefaultMemberPermissions(discord_js_1.PermissionFlagsBits.ModerateMembers),
    category: "moderation",
    guildOnly: true,
    userPermissions: [discord_js_1.PermissionFlagsBits.ModerateMembers],
    async autocomplete(interaction) {
        // Autocomplete skips the executor's permission check, so check here:
        // case reasons are staff-only.
        if (!interaction.guildId || !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers)) {
            await interaction.respond([]);
            return;
        }
        const focused = interaction.options.getFocused(true);
        if (focused.name === "reason") {
            await interaction.respond((0, presets_1.generalReasonSuggestions)(String(focused.value ?? "")));
            return;
        }
        if (focused.name !== "case_id") {
            await interaction.respond([]);
            return;
        }
        const sub = interaction.options.getSubcommand(false);
        // View and edit also accept warning IDs; delete removes cases only.
        const [records, warnings] = await Promise.all([
            mongo_1.ModerationCaseModel.find({ guildId: interaction.guildId })
                .select("_id action reason userId createdAt")
                .sort({ createdAt: -1 })
                .limit(exports.CASE_AUTOCOMPLETE_SCAN)
                .lean()
                .catch(() => []),
            sub === "delete" ? Promise.resolve([]) : (0, caseLookup_1.recentWarningsForAutocomplete)(interaction.guildId, 50),
        ]);
        const merged = [...records, ...warnings].sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
        const now = Date.now();
        await interaction.respond((0, autocomplete_1.rankChoices)(merged.map(r => caseChoice(r, now)), String(focused.value)));
    },
    async execute(interaction) {
        if (!interaction.guild)
            return;
        const subcommand = interaction.options.getSubcommand();
        if (subcommand === "search") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers)) {
                await interaction.reply({ content: "❌ You need `Moderate Members` permission to search cases.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await (0, caseSearch_1.runCaseSearch)(interaction);
            return;
        }
        if (subcommand === "view") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers)) {
                await interaction.reply({ content: "❌ You need `Moderate Members` permission to view cases.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const caseId = interaction.options.getString("case_id", true);
            if (!(0, mongoose_1.isValidObjectId)(caseId)) {
                await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const record = await (0, caseLookup_1.findCaseOrWarning)(interaction.guild.id, caseId);
            if (!record) {
                await interaction.reply({ content: caseIdHelp(caseId, "missing"), flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const icon = user_1.CASE_ACTION_ICONS[record.action.toLowerCase()] ?? "📜";
            const at = Math.floor(record.createdAt.getTime() / 1000);
            const embed = new discord_js_1.EmbedBuilder()
                .setTitle(`${icon} ${record.kind === "warning" ? "Warning" : "Moderation Case"} …${caseId.slice(-6)}${record.revoked ? " (revoked)" : ""}`)
                .setColor((0, caseLookup_1.caseColor)(record.action, record.revoked))
                .addFields({ name: "👤 Target User", value: `<@${record.userId}> (\`${record.userId}\`)`, inline: true }, { name: "🛡️ Moderator", value: `<@${record.moderatorId}>`, inline: true }, { name: "⚖️ Action", value: `\`${record.action.toUpperCase()}\``, inline: true }, { name: "📝 Reason", value: (0, safeText_1.truncate)(record.reason, 1024), inline: false }, ...(record.details ? [{ name: "ℹ️ Details", value: (0, safeText_1.truncate)(record.details, 1024), inline: false }] : []), ...(record.proofUrl ? [{ name: "📎 Proof", value: `[Attachment](${record.proofUrl})`, inline: false }] : []), ...(record.revoked ? [{
                    name: "↩️ Revoked",
                    value: `By ${record.revokedBy ? `<@${record.revokedBy}>` : "staff"}${record.revokedAt ? ` <t:${Math.floor(record.revokedAt.getTime() / 1000)}:R>` : ""}`,
                    inline: false,
                }] : []), { name: "📅 Timestamp", value: `<t:${at}:F> (<t:${at}:R>)`, inline: false })
                .setFooter({ text: `ID: ${caseId} · /case edit to change the reason` })
                .setTimestamp();
            await interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: { parse: [] } });
            return;
        }
        if (subcommand === "user") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers)) {
                await interaction.reply({ content: "❌ You need `Moderate Members` permission to view cases.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await (0, user_1.runCaseUser)(interaction);
            return;
        }
        if (subcommand === "edit") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ModerateMembers)) {
                await interaction.reply({ content: "❌ You need `Moderate Members` permission to edit cases.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const caseId = interaction.options.getString("case_id", true);
            if (!(0, mongoose_1.isValidObjectId)(caseId)) {
                await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const newReason = interaction.options.getString("reason", true).trim();
            if (!newReason) {
                await interaction.reply({ content: "❌ The new reason can't be empty.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            // Acknowledge before the database write so a slow lookup never shows "This interaction failed".
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const edited = await (0, moderationCases_1.editCaseReason)(interaction.guild.id, caseId, newReason);
            if (!edited) {
                await interaction.editReply({ content: caseIdHelp(caseId, "missing") });
                return;
            }
            const warning = edited.kind === "warning";
            const targetId = edited.userId;
            const previous = { reason: edited.previousReason };
            if (previous.reason === newReason) {
                await interaction.editReply({ content: `ℹ️ That ${warning ? "warning" : "case"} already has this reason. Nothing changed.` });
                return;
            }
            await interaction.editReply({
                content: `✅ Updated the reason on ${warning ? "warning" : "case"} \`${caseId}\`.\n**Before:** ${(0, safeText_1.truncate)(previous.reason ?? "None", 700)}\n**After:** ${(0, safeText_1.truncate)(newReason, 700)}`,
                allowedMentions: { parse: [] },
            });
            await (0, logging_1.sendGuildLog)(interaction.client, interaction.guild.id, {
                title: "✏️ Case Reason Edited",
                color: 0x3498DB,
                description: `**${warning ? "Warning" : "Case"}:** \`${caseId}\`${targetId ? `\n**User:** <@${targetId}>` : ""}\n**Old reason:** ${previous?.reason ?? "Unknown"}\n**New reason:** ${newReason}\n**Edited by:** ${interaction.user.tag}`,
            }, "modActions").catch(() => null);
            return;
        }
        if (subcommand === "delete") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.Administrator)) {
                await interaction.reply({ content: "❌ You need `Administrator` permission to delete moderation cases.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            const caseId = interaction.options.getString("case_id", true);
            if (!(0, mongoose_1.isValidObjectId)(caseId)) {
                await interaction.reply({ content: caseIdHelp(caseId, "invalid"), flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            // Acknowledge before the lookup; the confirmation then edits this ephemeral reply.
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const record = await mongo_1.ModerationCaseModel.findOne({ guildId: interaction.guild.id, _id: caseId }).lean().catch(() => null);
            if (!record) {
                const other = await (0, caseLookup_1.findCaseOrWarning)(interaction.guild.id, caseId);
                await interaction.editReply({
                    content: other?.kind === "warning"
                        ? `ℹ️ \`${caseId}\` is a warning, not a case. Edit its reason with \`/case edit\`, or remove the member's warnings with \`/clearwarnings\`.`
                        : caseIdHelp(caseId, "missing"),
                });
                return;
            }
            const icon = user_1.CASE_ACTION_ICONS[record.action.toLowerCase()] ?? "📜";
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                embeds: [
                    new discord_js_1.EmbedBuilder()
                        .setColor(0xED4245)
                        .setTitle("Delete this case?")
                        .setDescription(`${icon} \`${record.action.toUpperCase()}\` on <@${record.userId}> by <@${record.moderatorId}>, <t:${Math.floor(new Date(record.createdAt).getTime() / 1000)}:R>\n` +
                        `**Reason:** ${(record.reason || "No reason provided").slice(0, 900)}\n\n` +
                        "The record is removed for good. It does not undo the action itself.")
                        .setFooter({ text: `Case ${caseId}` }),
                ],
                confirmLabel: "Delete case",
            });
            if (answer !== "confirmed")
                return;
            const res = await mongo_1.ModerationCaseModel.deleteOne({ guildId: interaction.guild.id, _id: caseId }).catch(() => null);
            if (!res || res.deletedCount === 0) {
                await interaction.editReply({ content: caseIdHelp(caseId, "missing"), embeds: [] });
                return;
            }
            await interaction.editReply({ content: `🗑️ Case \`${caseId}\` deleted.`, embeds: [] });
            await (0, logging_1.sendGuildLog)(interaction.client, interaction.guild.id, {
                title: "🗑️ Case Deleted",
                color: 0xED4245,
                description: `**Case:** \`${caseId}\`\n**Action:** ${record.action.toUpperCase()} on <@${record.userId}>\n**Reason was:** ${(record.reason || "None").slice(0, 500)}\n**Deleted by:** ${interaction.user.tag}`,
            }, "modActions").catch(() => null);
            return;
        }
        if (subcommand === "export") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                await interaction.reply({ content: "❌ You need `Manage Server` permission to export logs.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const max = await (0, premium_1.premiumLimit)(interaction.guild.id, "caseExport");
            const cases = await mongo_1.ModerationCaseModel.find({ guildId: interaction.guild.id })
                .select("guildId userId moderatorId action reason details proofUrl revoked revokedBy revokedAt createdAt")
                .sort({ createdAt: -1 })
                .limit(max + 1)
                .lean();
            const buffer = cases.length > max ? Buffer.alloc(0) : Buffer.from(JSON.stringify(cases, null, 2), "utf-8");
            const problem = caseExportProblem(cases.length, max, buffer.length, (0, premiumLimits_1.premiumUpsell)("caseExport", max));
            if (problem) {
                await interaction.editReply(problem);
                return;
            }
            const attachment = new discord_js_1.AttachmentBuilder(buffer, { name: `moderation-export-${interaction.guild.id}.json` });
            await interaction.editReply({
                content: `📊 Exported **${cases.length}** moderation case(s) for ${interaction.guild.name}.`,
                files: [attachment],
            });
            return;
        }
    },
};
exports.default = exports.command;
