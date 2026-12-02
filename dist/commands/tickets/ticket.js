"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.ticketCreationGaps = ticketCreationGaps;
const discord_js_1 = require("discord.js");
const ticketService_1 = require("../../services/ticketService");
const channels_1 = require("../../utils/channels");
const confirmation_1 = require("../../utils/confirmation");
const logger_1 = require("../../utils/logger");
const setupKit_1 = require("../config/kit/setupKit");
const builder_1 = require("./ticket/builder");
const manage_1 = require("./ticket/manage");
/** The panel channel also needs Read Message History so older panels can be found and replaced. */
const PANEL_PERMISSIONS = [...setupKit_1.POST_EMBED_PERMISSIONS, [discord_js_1.PermissionFlagsBits.ReadMessageHistory, "Read Message History"]];
/** Server-wide permissions Aegis needs to open ticket channels when members click the panel. */
function ticketCreationGaps(has) {
    return [[discord_js_1.PermissionFlagsBits.ManageChannels, "Manage Channels"], [discord_js_1.PermissionFlagsBits.ManageRoles, "Manage Roles"]]
        .filter(([bit]) => !has(bit)).map(([, name]) => name);
}
async function setupPanel(interaction, guild) {
    if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
        return (0, setupKit_1.replyError)(interaction, "❌ You need `Manage Channels` permission to set up ticket panels.");
    }
    const channel = interaction.options.getChannel("channel", true);
    const staffRole = interaction.options.getRole("staff_role");
    const title = interaction.options.getString("title")?.trim() || null;
    const description = interaction.options.getString("description")?.trim() || null;
    if (staffRole && staffRole.id === guild.id) {
        return (0, setupKit_1.replyError)(interaction, "❌ @everyone can't be the staff role: every member would see every ticket. Pick your support team's role.");
    }
    // Check the channel first so a missing permission is named instead of surfacing as a generic error.
    const problem = await (0, setupKit_1.botChannelProblem)(guild, channel, PANEL_PERMISSIONS);
    if (problem)
        return (0, setupKit_1.replyError)(interaction, problem);
    // Replacing older panels reads and deletes messages, which can outlast Discord's 3-second window.
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    try {
        await (0, ticketService_1.postTicketPanel)(channel, { staffRoleId: staffRole?.id ?? null, title, description });
    }
    catch (err) {
        logger_1.logger.warn(`Ticket panel could not be posted in ${channel.id} of guild ${guild.id}:`, err);
        await interaction.editReply(`❌ Aegis couldn't post the ticket panel in ${channel}. Check that it can **View Channel**, **Send Messages** and **Embed Links** there, then run this again.`);
        return;
    }
    const gaps = ticketCreationGaps((bit) => (0, setupKit_1.botHas)(guild, bit));
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(gaps.length ? 0xFEE75C : 0x57F287)
        .setTitle("✅ Ticket Panel Posted")
        .setDescription(`The panel is live in ${channel}. Older Aegis ticket panels there were replaced.${gaps.length ? `\n⚠️ Aegis lacks **${gaps.join("**, **")}** server-wide, so clicking the panel can't open tickets yet. Grant it in Server Settings → Roles → Aegis.` : ""}`)
        .addFields({ name: "🛡️ Staff role", value: staffRole ? `<@&${staffRole.id}>` : "None (only members with Manage Channels see tickets)", inline: true }, { name: "⚙️ More settings", value: "`/ticket settings` for transcripts and auto-close", inline: true })
        .setTimestamp();
    await interaction.editReply({ embeds: [embed], components: [(0, setupKit_1.dashboardRow)(guild.id, "settings/tickets")], allowedMentions: { parse: [] } });
}
async function closeHere(interaction, guild) {
    const reason = interaction.options.getString("reason")?.trim() || "Resolved";
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    if (!await (0, ticketService_1.canCloseTicket)(guild, interaction.channelId, interaction.user.id)) {
        await interaction.editReply("❌ Run this inside an open ticket. Only the ticket opener or support staff can close it.");
        return;
    }
    if ((0, channels_1.isObfuscatedChannel)(interaction.channel)) {
        await interaction.editReply(`❌ ${(0, channels_1.hiddenChannelMessage)(interaction.channelId)} The ticket stays open until then.`);
        return;
    }
    const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
        content: `🔒 Close this ticket? A transcript is saved and the channel is deleted.\n**Reason:** ${reason.slice(0, 500)}`,
        confirmLabel: "Close ticket",
    });
    if (answer !== "confirmed")
        return;
    const closed = await (0, ticketService_1.closeTicket)(guild, interaction.channelId, interaction.user.id, reason);
    await interaction.editReply({ content: closed ? "🔒 Closing the ticket…" : "❌ This ticket was already closed, or isn't an active ticket.", components: [] }).catch(() => null);
}
async function claimHere(interaction, guild) {
    const result = await (0, ticketService_1.claimTicket)(guild, interaction.channelId, interaction.user.id);
    if (result.status === "not_ticket")
        return (0, setupKit_1.replyError)(interaction, "❌ This command can only be used inside an active ticket channel.");
    if (result.status === "forbidden")
        return (0, setupKit_1.replyError)(interaction, "❌ Only support staff can claim tickets.");
    if (result.status === "already") {
        return (0, setupKit_1.replyError)(interaction, result.claimedBy === interaction.user.id ? "ℹ️ You've already claimed this ticket." : `ℹ️ This ticket is already claimed by <@${result.claimedBy}>.`);
    }
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0xF1C40F)
        .setTitle("🙋 Ticket Claimed")
        .setDescription(`This ticket is now being handled by <@${interaction.user.id}>.`)
        .setTimestamp();
    await interaction.reply({ embeds: [embed], allowedMentions: { parse: [] } });
}
async function transcriptHere(interaction, guild) {
    const channel = interaction.channel;
    if (!channel || !("name" in channel) || !await (0, ticketService_1.canManageTicket)(guild, channel.id, interaction.user.id)) {
        return (0, setupKit_1.replyError)(interaction, "❌ Run this inside an open ticket channel. Only support staff can export transcripts.");
    }
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const { TicketModel } = await Promise.resolve().then(() => __importStar(require("../../database/mongo")));
    const ticket = await TicketModel.findOne({ guildId: guild.id, channelId: channel.id, status: "open" }).lean();
    const { file, messageCount } = await (0, ticketService_1.buildTicketTranscript)(channel, {
        ticketId: ticket?.id ?? channel.id,
        openerId: ticket?.userId ?? "unknown",
    });
    if (messageCount === 0) {
        await interaction.editReply("❌ No messages found in this ticket to export. Aegis needs **Read Message History** here.");
        return;
    }
    await interaction.editReply({ content: `📄 **Ticket Transcript Generated** (${messageCount} messages)`, files: [file] });
}
exports.command = {
    data: builder_1.ticketData,
    category: "tickets",
    guildOnly: true,
    // Used by subcommands, buttons or background work; requested on the invite, checked where used.
    featurePermissions: [discord_js_1.PermissionFlagsBits.ManageChannels, discord_js_1.PermissionFlagsBits.ManageRoles, discord_js_1.PermissionFlagsBits.AttachFiles],
    async execute(interaction) {
        if (!interaction.guild)
            return;
        const guild = interaction.guild;
        const subcommand = interaction.options.getSubcommand();
        try {
            switch (subcommand) {
                case "setup": return await setupPanel(interaction, guild);
                case "close": return await closeHere(interaction, guild);
                case "add": return await (0, manage_1.addToTicket)(interaction, guild);
                case "remove": return await (0, manage_1.removeFromTicket)(interaction, guild);
                case "rename": return await (0, manage_1.renameTicket)(interaction, guild);
                case "claim": return await claimHere(interaction, guild);
                case "settings": return await (0, manage_1.ticketSettings)(interaction, guild);
                case "transcript": return await transcriptHere(interaction, guild);
            }
        }
        catch (err) {
            logger_1.logger.error(`Failed to handle /ticket ${subcommand} in guild ${guild.id}`, err);
            await (0, setupKit_1.replyError)(interaction, "❌ Something went wrong with that ticket action. Nothing else was changed; try again in a moment.");
        }
    },
};
exports.default = exports.command;
