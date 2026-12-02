"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ticketRoutes = void 0;
const moduleSwitches_1 = require("../../services/moduleSwitches");
/**
 * Ticket panel and in-ticket buttons.
 *
 * customIds (unchanged): ticket_create_<staffRoleId|general>, ticket_claim_<ticketId>, ticket_close_<ticketId>
 */
const discord_js_1 = require("discord.js");
const ticketService_1 = require("../../services/ticketService");
const channels_1 = require("../../utils/channels");
const ticketPermissions_1 = require("../../services/ticketPermissions");
const errorReport_1 = require("../../utils/errorReport");
const logger_1 = require("../../utils/logger");
exports.ticketRoutes = [
    {
        name: "ticket-create",
        match: /^ticket_create_/,
        async handle(interaction) {
            if (!interaction.isButton() || !interaction.guild)
                return;
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            if (!(await (0, moduleSwitches_1.moduleEnabled)(interaction.guild.id, "tickets"))) {
                await interaction.editReply((0, moduleSwitches_1.moduleOffMessage)("tickets"));
                return;
            }
            const staffRoleId = interaction.customId.replace("ticket_create_", "");
            const result = await (0, ticketService_1.createTicketChannel)(interaction.guild, interaction.user.id, "General Support", staffRoleId === "general" ? null : staffRoleId);
            await interaction.editReply({
                content: result.ok
                    ? result.reused
                        ? `ℹ️ You already have an open ticket: ${result.channel}.`
                        : `✅ Ticket created! Please head to ${result.channel}.`
                    : (0, ticketPermissions_1.ticketCreationFailureMessage)(result.reason),
            });
        },
    },
    {
        name: "ticket-claim",
        match: /^ticket_claim_(.+)$/,
        async handle(interaction, match) {
            if (!interaction.isButton() || !interaction.guild || !interaction.channel)
                return;
            const ticketId = match?.[1] ?? "";
            // Acknowledge first: the claim reads and writes the database and checks
            // permissions, which can take longer than Discord's 3-second window.
            await interaction.deferUpdate();
            let result;
            try {
                result = await (0, ticketService_1.claimTicket)(interaction.guild, interaction.channelId, interaction.user.id);
            }
            catch (err) {
                // Answer here: after deferUpdate the router's editReply would overwrite the ticket message.
                const errorId = (0, errorReport_1.newErrorId)();
                logger_1.logger.child({ errorId, component: "ticket-claim" }).error(`[${errorId}] Ticket claim failed in ${interaction.channelId}:`, err);
                const report = (0, errorReport_1.describeCommandError)(err, "Claim ticket", errorId);
                if (!report.silent)
                    await interaction.followUp({ content: report.message, flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
                return;
            }
            if (result.status === "forbidden") {
                await interaction.followUp({ content: "❌ Only support staff can claim tickets.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            if (result.status === "not_ticket") {
                await interaction.followUp({ content: "❌ This ticket is no longer open.", flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            if (result.status === "already") {
                await interaction.followUp({ content: `ℹ️ This ticket is already claimed by <@${result.claimedBy}>.`, flags: discord_js_1.MessageFlags.Ephemeral });
                return;
            }
            await interaction.editReply({ components: [(0, ticketService_1.buildTicketControls)(ticketId, interaction.user.tag ?? interaction.user.username)] });
            if ("send" in interaction.channel) {
                await interaction.channel.send({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0xF1C40F)
                            .setTitle("🙋 Ticket Claimed")
                            .setDescription(`This ticket is now being handled by <@${interaction.user.id}>.`)
                            .setTimestamp(),
                    ],
                    allowedMentions: { parse: [] },
                }).catch(() => null);
            }
        },
    },
    {
        name: "ticket-close",
        match: /^ticket_close_/,
        async handle(interaction) {
            if (!interaction.isButton() || !interaction.guild)
                return;
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            if (!(await (0, ticketService_1.canCloseTicket)(interaction.guild, interaction.channelId, interaction.user.id))) {
                await interaction.editReply({ content: "❌ Only the ticket opener or support staff can close this ticket." });
                return;
            }
            if ((0, channels_1.isObfuscatedChannel)(interaction.channel)) {
                await interaction.editReply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(interaction.channelId)} The ticket stays open until then.` });
                return;
            }
            const closed = await (0, ticketService_1.closeTicket)(interaction.guild, interaction.channelId, interaction.user.id, "Closed via button");
            await interaction.editReply({ content: closed ? "🔒 Ticket closure initiated." : "❌ Unable to close ticket." });
        },
    },
];
