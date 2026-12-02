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
exports.scheduleAutoCloseCheck = scheduleAutoCloseCheck;
exports.ensureAutoCloseChecks = ensureAutoCloseChecks;
exports.closeTicket = closeTicket;
exports.buildTicketTranscript = buildTicketTranscript;
exports.runTicketAutoClose = runTicketAutoClose;
/**
 * Closing tickets: the atomic close, the HTML transcript and its delivery,
 * and the inactivity auto-close checks. Split out of ticketService.ts, which
 * re-exports everything here.
 */
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
const logging_1 = require("./logging");
const scheduler_1 = require("./scheduler");
const ticketTranscript_1 = require("./ticketTranscript");
const ticketSettings_1 = require("./ticketSettings");
const channels_1 = require("../utils/channels");
const configuration_1 = require("./configuration");
const mediaSafety_1 = require("./mediaSafety");
const mediaSafetyRepost_1 = require("./mediaSafetyRepost");
/** Most messages fetched into a transcript (Discord pages are 100 each). */
const TRANSCRIPT_MESSAGE_LIMIT = 1000;
/** Queue one inactivity check for a ticket channel. */
async function scheduleAutoCloseCheck(client, guildId, channelId, ticketId, at) {
    const task = await (0, scheduler_1.createTask)(guildId, channelId, client.user?.id ?? "system", "ticket_autoclose", (0, ticketTranscript_1.encodeTicketTask)({ ticketId }), at);
    const { scheduleTask } = await Promise.resolve().then(() => __importStar(require("./schedulerRunner")));
    scheduleTask(client, task);
}
/**
 * Make sure every open ticket in a guild has an inactivity check queued, e.g. after
 * auto-close is turned on or for tickets opened before it existed. Returns how many were queued.
 */
async function ensureAutoCloseChecks(guild) {
    const settings = await (0, ticketSettings_1.getTicketSettings)(guild.id);
    if (settings.autoCloseHours <= 0)
        return 0;
    const open = await mongo_1.TicketModel.find({ guildId: guild.id, status: "open" }).limit(1000).lean();
    let queued = 0;
    for (const t of open) {
        const pending = await (0, scheduler_1.getTasksForChannel)(guild.id, t.channelId, "ticket_autoclose").catch(() => []);
        if (pending.length)
            continue;
        const last = new Date(t.lastActivityAt ?? t.createdAt ?? Date.now()).getTime();
        const decision = (0, ticketTranscript_1.autoCloseDecision)(last, settings.autoCloseHours, Date.now());
        const at = decision.action === "recheck" ? new Date(decision.at) : new Date();
        await scheduleAutoCloseCheck(guild.client, guild.id, t.channelId, t.id, at)
            .then(() => queued++)
            .catch(err => logger_1.logger.warn(`Ticket ${t.id}: failed to queue auto-close check`, err));
    }
    return queued;
}
/** Drop pending inactivity checks for a ticket channel (after it closes). */
async function clearAutoCloseChecks(guildId, channelId) {
    const tasks = await (0, scheduler_1.getTasksForChannel)(guildId, channelId, "ticket_autoclose").catch(() => []);
    if (!tasks.length)
        return;
    const { cancelTask } = await Promise.resolve().then(() => __importStar(require("./schedulerRunner")));
    for (const t of tasks) {
        cancelTask(t.id);
        await (0, scheduler_1.deleteTask)(guildId, t.id).catch(() => null);
    }
}
async function closeTicket(guild, channelId, closedByUserId, reason = "Resolved") {
    try {
        const ticket = await mongo_1.TicketModel.findOne({ guildId: guild.id, channelId, status: "open" });
        if (!ticket)
            return false;
        let channel = guild.channels.cache.get(channelId);
        if (!channel) {
            channel = (await guild.channels.fetch(channelId).catch(() => null)) ?? undefined;
        }
        // Leave a ticket Aegis cannot see open: it could not post the notice,
        // build the transcript or delete the channel, and members may still use it.
        if (channel && (0, channels_1.isObfuscatedChannel)(channel)) {
            logger_1.logger.warn(`Ticket ${ticket.id}: not closing, channel ${channelId} is hidden from Aegis.`);
            return false;
        }
        // Claim the close atomically: the Close button, /ticket close and the
        // auto-close check can race, and only one of them may post the notice,
        // send the transcript and delete the channel.
        const claimed = await mongo_1.TicketModel.updateOne({ _id: ticket._id, status: "open" }, { $set: { status: "closed", closedBy: closedByUserId, closedAt: new Date(), reason } });
        if (claimed.modifiedCount === 0)
            return false;
        await clearAutoCloseChecks(guild.id, channelId);
        if (channel) {
            await deliverCloseTranscript(guild, channel, {
                ticketId: ticket.id,
                openerId: ticket.userId,
                closedById: closedByUserId,
                reason,
            }).catch(err => logger_1.logger.warn(`Ticket ${ticket.id}: transcript delivery failed`, err));
            await channel.send({
                embeds: [
                    new discord_js_1.EmbedBuilder()
                        .setTitle("🔒 Ticket Closed")
                        .setColor(0xE74C3C)
                        .setDescription(`This ticket has been closed by <@${closedByUserId}>.\n**Reason:** ${reason}\n\n*Channel will be deleted in 5 seconds...*`)
                        .setTimestamp(),
                ],
            }).catch(() => null);
            setTimeout(() => {
                channel.delete(`Ticket closed by ${closedByUserId}`).catch(err => logger_1.logger.warn("Failed to delete closed ticket channel:", err));
            }, 5000);
        }
        await (0, logging_1.sendGuildLog)(guild.client, guild.id, {
            title: "🔒 Ticket Closed",
            color: 0xE74C3C,
            description: `Ticket \`${ticket.id}\` closed by <@${closedByUserId}>.\n**Reason:** ${reason}`,
        }, "modActions");
        return true;
    }
    catch (err) {
        logger_1.logger.error("Failed to close ticket:", err);
        return false;
    }
}
/** Fetch up to `limit` messages from a channel, oldest first. */
async function fetchChannelHistory(channel, limit = TRANSCRIPT_MESSAGE_LIMIT) {
    const out = [];
    let before;
    while (out.length < limit) {
        const batch = await channel.messages.fetch({ limit: Math.min(100, limit - out.length), before }).catch(() => null);
        if (!batch || batch.size === 0)
            break;
        out.push(...batch.values());
        before = batch.last()?.id;
        if (batch.size < 100)
            break;
    }
    return out.sort((a, b) => a.createdTimestamp - b.createdTimestamp);
}
/** Build an HTML transcript attachment for a ticket channel. */
async function buildTicketTranscript(channel, meta) {
    const history = await fetchChannelHistory(channel);
    // The same file goes to the opener by DM, which is never age-restricted, so the guard always applies.
    const guard = (0, mediaSafety_1.guardModeFor)((await (0, configuration_1.getGuildConfig)(channel.guild.id)).mediaSafety, false);
    const messages = history.map(m => ({
        authorTag: m.author.tag ?? m.author.username,
        authorId: m.author.id,
        bot: m.author.bot,
        timestamp: m.createdTimestamp,
        content: m.content ?? "",
        attachments: [...m.attachments.values()].map(a => (0, mediaSafetyRepost_1.guardTranscriptAttachment)({ name: a.name ?? "attachment", url: a.url, reasons: (0, mediaSafety_1.attachmentFlagReasons)(a) }, guard)),
        embedCount: m.embeds.length,
    }));
    const html = (0, ticketTranscript_1.renderTranscriptHtml)({
        guildName: channel.guild.name,
        channelName: channel.name,
        ticketId: meta.ticketId,
        openerId: meta.openerId,
        closedById: meta.closedById ?? null,
        reason: meta.reason ?? null,
        generatedAt: Date.now(),
    }, messages);
    const file = new discord_js_1.AttachmentBuilder(Buffer.from(html, "utf-8"), { name: `transcript-${channel.name}.html` });
    return { file, messageCount: messages.length };
}
/** Post the transcript to the ticket log channel (if set) and DM the opener (failures ignored). */
async function deliverCloseTranscript(guild, channel, meta) {
    const settings = await (0, ticketSettings_1.getTicketSettings)(guild.id);
    const { file, messageCount } = await buildTicketTranscript(channel, meta);
    const summary = new discord_js_1.EmbedBuilder()
        .setColor(0xE74C3C)
        .setTitle("📄 Ticket Transcript")
        .addFields({ name: "Ticket", value: `\`${meta.ticketId}\``, inline: false }, { name: "Opened by", value: `<@${meta.openerId}>`, inline: true }, { name: "Closed by", value: `<@${meta.closedById}>`, inline: true }, { name: "Messages", value: String(messageCount), inline: true }, { name: "Reason", value: meta.reason.slice(0, 1024), inline: false })
        .setTimestamp();
    if (settings.transcriptLogging && settings.logChannelId) {
        const logChannel = await guild.channels.fetch(settings.logChannelId).catch(() => null);
        if (logChannel && !(0, channels_1.isObfuscatedChannel)(logChannel) && logChannel.isTextBased() && "send" in logChannel) {
            await logChannel.send({ embeds: [summary], files: [file] }).catch(err => logger_1.logger.warn(`Ticket ${meta.ticketId}: could not post transcript to log channel`, err));
        }
    }
    const opener = await guild.client.users.fetch(meta.openerId).catch(() => null);
    if (opener) {
        await opener
            .send({
            content: `Your ticket in **${guild.name}** was closed. Here is a copy of the conversation.`,
            embeds: [summary],
            files: [file],
        })
            .catch(() => null);
    }
}
/** Scheduler handler for `ticket_autoclose`: close quiet tickets, otherwise re-arm the check. */
async function runTicketAutoClose(client, task) {
    const payload = (0, ticketTranscript_1.decodeTicketTask)(task.payload);
    if (!payload)
        return;
    const ticket = await mongo_1.TicketModel.findOne({ id: payload.ticketId, guildId: task.guildId, status: "open" }).lean();
    if (!ticket)
        return;
    const guild = client.guilds.cache.get(task.guildId) ?? await client.guilds.fetch(task.guildId).catch(() => null);
    if (!guild)
        return;
    const settings = await (0, ticketSettings_1.getTicketSettings)(task.guildId);
    const lastActivity = new Date(ticket.lastActivityAt ?? ticket.createdAt ?? Date.now()).getTime();
    // A ticket channel hidden from Aegis gets no activity writes, so its stored
    // time is stale. Check visibility before touching ticket state.
    const channel = guild.channels.cache.get(ticket.channelId)
        ?? await guild.channels.fetch(ticket.channelId).catch(() => null);
    const now = Date.now();
    const decision = (0, ticketTranscript_1.autoCloseDecision)(lastActivity, settings.autoCloseHours, now, {
        channelHidden: (0, channels_1.isObfuscatedChannel)(channel),
    });
    if (decision.action === "disabled")
        return;
    if (decision.action === "defer") {
        await mongo_1.TicketModel.updateOne({ id: ticket.id, guildId: task.guildId, status: "open" }, { $set: { lastActivityAt: new Date(now) } }).catch(err => logger_1.logger.warn(`Ticket ${ticket.id}: could not refresh activity while hidden`, err));
        logger_1.logger.info(`Ticket ${ticket.id}: channel hidden from Aegis, auto-close deferred.`);
        await scheduleAutoCloseCheck(client, task.guildId, ticket.channelId, ticket.id, new Date(decision.at));
        return;
    }
    if (decision.action === "recheck") {
        await scheduleAutoCloseCheck(client, task.guildId, ticket.channelId, ticket.id, new Date(decision.at));
        return;
    }
    const closerId = client.user?.id ?? "system";
    await closeTicket(guild, ticket.channelId, closerId, `Closed automatically after ${settings.autoCloseHours}h without activity`);
}
