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
exports.RENAME_WAIT_MS = void 0;
exports.addToTicket = addToTicket;
exports.removeFromTicket = removeFromTicket;
exports.renameTicket = renameTicket;
exports.ticketSettings = ticketSettings;
/** /ticket add, remove, rename and settings: the staff tools inside a ticket and the module settings. */
const discord_js_1 = require("discord.js");
const ticketService_1 = require("../../../services/ticketService");
const confirmation_1 = require("../../../utils/confirmation");
const setupKit_1 = require("../../config/kit/setupKit");
const builder_1 = require("./builder");
/** How long /ticket rename waits before saying Discord's rename limit is holding it up. */
exports.RENAME_WAIT_MS = 8_000;
const NOT_TICKET = "❌ Run this inside an open ticket channel. Only support staff (the ticket's staff role or Manage Channels) can use it.";
/** The ticket channel this command runs in, when the invoker may manage it; null otherwise. */
async function managedTicketChannel(interaction, guild) {
    const channel = interaction.channel;
    if (!channel || !("permissionOverwrites" in channel))
        return null;
    return (await (0, ticketService_1.canManageTicket)(guild, channel.id, interaction.user.id)) ? channel : null;
}
async function addToTicket(interaction, guild) {
    const channel = await managedTicketChannel(interaction, guild);
    if (!channel)
        return (0, setupKit_1.replyError)(interaction, NOT_TICKET);
    const target = interaction.options.getUser("user", true);
    if (target.id === interaction.client.user?.id)
        return (0, setupKit_1.replyError)(interaction, "ℹ️ Aegis already has access to every ticket.");
    const member = await guild.members.fetch(target.id).catch(() => null);
    if (!member)
        return (0, setupKit_1.replyError)(interaction, `❌ <@${target.id}> isn't in this server, so they can't be added.`);
    if (channel.permissionsFor(member)?.has(discord_js_1.PermissionFlagsBits.ViewChannel)) {
        return (0, setupKit_1.replyError)(interaction, `ℹ️ <@${target.id}> can already see this ticket.`);
    }
    const ok = await (0, ticketService_1.addUserToTicket)(channel, target.id);
    if (!ok) {
        return (0, setupKit_1.replyError)(interaction, "❌ Couldn't add them. Aegis needs **Manage Channels** and **Manage Permissions** in this ticket channel.");
    }
    // Public, so the added member gets a ping that leads them to the ticket.
    await interaction.reply({ content: `✅ <@${target.id}> was added to this ticket by <@${interaction.user.id}>.`, allowedMentions: { users: [target.id] } });
}
async function removeFromTicket(interaction, guild) {
    const channel = await managedTicketChannel(interaction, guild);
    if (!channel)
        return (0, setupKit_1.replyError)(interaction, NOT_TICKET);
    const target = interaction.options.getUser("user", true);
    if (target.id === interaction.client.user?.id)
        return (0, setupKit_1.replyError)(interaction, "❌ Aegis can't be removed from a ticket; it needs access to close it.");
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const { TicketModel } = await Promise.resolve().then(() => __importStar(require("../../../database/mongo")));
    const ticket = await TicketModel.findOne({ guildId: guild.id, channelId: channel.id, status: "open" }).lean();
    if (ticket?.userId === target.id) {
        const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
            content: `⚠️ <@${target.id}> opened this ticket. Remove them anyway? They won't be able to read or reply here.`,
            confirmLabel: "Remove the opener",
        });
        if (answer !== "confirmed")
            return;
    }
    const ok = await (0, ticketService_1.removeUserFromTicket)(channel, target.id);
    if (!ok) {
        await interaction.editReply({ content: "❌ Couldn't remove them. Aegis needs **Manage Channels** and **Manage Permissions** in this ticket channel.", components: [] });
        return;
    }
    const member = await guild.members.fetch(target.id).catch(() => null);
    const stillSees = member ? channel.permissionsFor(member)?.has(discord_js_1.PermissionFlagsBits.ViewChannel) : false;
    await interaction.editReply({
        content: `✅ Removed <@${target.id}> from the ticket.${stillSees ? "\nℹ️ They can still see it through one of their roles (staff role or Manage Channels)." : ""}`,
        components: [],
        allowedMentions: { parse: [] },
    });
}
async function renameTicket(interaction, guild) {
    const channel = await managedTicketChannel(interaction, guild);
    if (!channel)
        return (0, setupKit_1.replyError)(interaction, NOT_TICKET);
    const name = (0, builder_1.cleanTicketName)(interaction.options.getString("name", true));
    if (!name)
        return (0, setupKit_1.replyError)(interaction, "❌ That name has no letters or numbers left once Discord's rules are applied. Try something like `billing-help`.");
    if (name === channel.name)
        return (0, setupKit_1.replyError)(interaction, `ℹ️ This ticket is already called \`${name}\`.`);
    // Discord allows two renames per channel every 10 minutes and queues the rest,
    // which would outlast the interaction: answer first, then wait a bounded time.
    await interaction.deferReply();
    const rename = channel.setName(name, `Ticket renamed by ${interaction.user.tag}`).then(() => "done", () => "failed");
    const outcome = await Promise.race([rename, new Promise(r => setTimeout(() => r("slow"), exports.RENAME_WAIT_MS).unref?.())]);
    if (outcome === "done") {
        await interaction.editReply(`✅ Ticket channel renamed to \`${name}\`.`);
    }
    else if (outcome === "slow") {
        await interaction.editReply(`⏳ Discord allows 2 channel renames every 10 minutes. This ticket will become \`${name}\` as soon as Discord lets it.`);
    }
    else {
        await interaction.editReply("❌ Couldn't rename the ticket channel. Aegis needs **Manage Channels** here.");
    }
}
async function ticketSettings(interaction, guild) {
    const logChannel = interaction.options.getChannel("log_channel");
    const autoCloseHours = interaction.options.getInteger("autoclose_hours");
    const transcripts = interaction.options.getBoolean("transcripts");
    const clearLog = interaction.options.getBoolean("clear_log_channel") ?? false;
    const changing = Boolean(logChannel) || autoCloseHours !== null || transcripts !== null || clearLog;
    if (changing && !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageChannels)) {
        return (0, setupKit_1.replyError)(interaction, "❌ You need `Manage Channels` permission to change ticket settings.");
    }
    if (logChannel && clearLog) {
        return (0, setupKit_1.replyError)(interaction, "❌ Pick a new `log_channel` **or** set `clear_log_channel`, not both.");
    }
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    if (logChannel) {
        // Transcripts are uploaded as files, so Attach Files is needed too.
        const problem = await (0, setupKit_1.botChannelProblem)(guild, logChannel, setupKit_1.POST_FILE_PERMISSIONS);
        if (problem) {
            await interaction.editReply(problem);
            return;
        }
    }
    const patch = {};
    if (logChannel)
        patch.logChannelId = logChannel.id;
    if (clearLog)
        patch.logChannelId = null;
    if (autoCloseHours !== null)
        patch.autoCloseHours = autoCloseHours;
    if (transcripts !== null)
        patch.transcriptLogging = transcripts;
    const settings = changing ? await (0, ticketService_1.updateTicketSettings)(guild.id, patch) : await (0, ticketService_1.getTicketSettings)(guild.id);
    if (changing && settings.autoCloseHours > 0) {
        // Queue checks for tickets opened before auto-close was on; runs after the reply.
        void (0, ticketService_1.ensureAutoCloseChecks)(guild).catch(() => 0);
    }
    const notes = [];
    if (settings.transcriptLogging && !settings.logChannelId)
        notes.push("⚠️ Transcripts are on but there's no log channel, so only the opener's DM copy is sent.");
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x3498DB)
        .setTitle(changing ? "✅ Ticket Settings Updated" : "🎫 Ticket Settings")
        .setDescription(notes.join("\n") || null)
        .addFields({ name: "📄 Transcript log channel", value: settings.logChannelId ? `<#${settings.logChannelId}>` : "Not set", inline: true }, { name: "📨 Post transcripts", value: settings.transcriptLogging ? "On" : "Off", inline: true }, { name: "⏳ Auto-close", value: settings.autoCloseHours > 0 ? `After ${settings.autoCloseHours}h without messages` : "Off", inline: true })
        .setFooter({ text: "The ticket opener always gets a transcript by DM when a ticket closes (if their DMs are open). Auto-close changes apply to the next check of each ticket." })
        .setTimestamp();
    await interaction.editReply({ embeds: [embed], components: [(0, setupKit_1.dashboardRow)(guild.id, "settings/tickets")] });
}
