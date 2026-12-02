"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ticketForThread = ticketForThread;
exports.threadOwner = threadOwner;
exports.openTicket = openTicket;
exports.awaitThreadId = awaitThreadId;
exports.handleModmailDM = handleModmailDM;
exports.deliverToGuild = deliverToGuild;
exports.takePending = takePending;
exports.staffReply = staffReply;
exports.closeTicket = closeTicket;
exports.relayPrefixedStaffMessage = relayPrefixedStaffMessage;
exports._resetModmailLimitsForTests = _resetModmailLimitsForTests;
/**
 * ModMail, the Discord side: DMs in, threads out, staff replies back.
 * Rules (rate limits, routing, formatting) live in modmailLogic.ts.
 */
const discord_js_1 = require("discord.js");
const modmailModels_1 = require("../database/modmailModels");
const configuration_1 = require("./configuration");
const logging_1 = require("./logging");
const embedSpec_1 = require("./embedSpec");
const modmailLogic_1 = require("./modmailLogic");
const channels_1 = require("../utils/channels");
const ttlCache_1 = require("../utils/ttlCache");
const links_1 = require("../config/links");
const premium_1 = require("./premium");
const entryPoint_1 = require("./entryPoint");
const entryPointLogic_1 = require("./entryPointLogic");
const logger_1 = require("../utils/logger");
const softFail_1 = require("../utils/softFail");
const mediaSafety_1 = require("./mediaSafety");
/** 5 DMs per 10 s per member, and 3 new tickets per hour. */
const dmLimiter = new modmailLogic_1.SlidingLimiter(5, 10_000);
const openLimiter = new modmailLogic_1.SlidingLimiter(3, 3_600_000);
/** A DM waiting for the member to pick a server, keyed by user (5 minutes). */
const pending = new ttlCache_1.TtlCache(5 * 60_000, 5_000);
/** threadId → ticket owner, so prefix relays don't hit Mongo for every thread message. */
const threadOwners = new ttlCache_1.TtlCache(60_000, 10_000);
function attachmentsOf(message) {
    return [...message.attachments.values()].map(a => {
        const reasons = (0, mediaSafety_1.attachmentFlagReasons)(a);
        return { name: a.name ?? "file", url: a.url, size: a.size, ...(reasons.length ? { reasons } : {}) };
    });
}
async function pushLine(ticketId, line) {
    await modmailModels_1.ModmailThreadModel.updateOne({ _id: ticketId }, { $push: { lines: { $each: [line], $slice: -modmailLogic_1.MODMAIL_MAX_TRANSCRIPT } } });
}
async function ticketForThread(threadId) {
    return (await modmailModels_1.ModmailThreadModel.findOne({ threadId, status: "open" }).select("-lines").lean());
}
/** Cached owner lookup for a thread (null when it is not an open ModMail thread). */
async function threadOwner(threadId) {
    return threadOwners.getOrLoad(threadId, async () => {
        const t = await ticketForThread(threadId);
        return t ? { guildId: t.guildId, userId: t.userId } : null;
    });
}
function staffButtons() {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`${modmailLogic_1.MODMAIL_REPLY_BUTTON}:n`).setLabel("Reply").setStyle(discord_js_1.ButtonStyle.Primary).setEmoji("✉️"), new discord_js_1.ButtonBuilder().setCustomId(`${modmailLogic_1.MODMAIL_REPLY_BUTTON}:a`).setLabel("Reply anonymously").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🕶️"), new discord_js_1.ButtonBuilder().setCustomId(modmailLogic_1.MODMAIL_CLOSE_BUTTON).setLabel("Close").setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("🔒"));
}
function templateValues(guild, user) {
    return { user: `<@${user.id}>`, username: user.username, server: guild.name, memberCount: guild.memberCount };
}
async function eligibleGuilds(client, user) {
    const out = [];
    for (const guild of client.guilds.cache.values()) {
        const cfg = (await (0, configuration_1.getGuildConfig)(guild.id)).modmail;
        if (!cfg || !(0, modmailLogic_1.modmailReady)(cfg) || (0, modmailLogic_1.isBlocked)(cfg, user.id))
            continue;
        const member = guild.members.cache.get(user.id) ?? await guild.members.fetch(user.id).catch(() => null);
        if (member)
            out.push(guild.id);
        if (out.length >= 25)
            break;
    }
    return out;
}
/** Open a ticket. The unique index makes a second concurrent open fail cleanly. */
async function openTicket(client, guild, user, cfg) {
    if (!(0, modmailLogic_1.modmailReady)(cfg))
        return { ok: false, error: "ModMail is not set up in that server." };
    const parent = await guild.channels.fetch(cfg.channelId).catch(() => null);
    if (!parent || (0, channels_1.isObfuscatedChannel)(parent))
        return { ok: false, error: "That server's ModMail channel is missing or hidden from Aegis. Please tell a moderator." };
    if (parent.type !== discord_js_1.ChannelType.GuildText && parent.type !== discord_js_1.ChannelType.GuildForum)
        return { ok: false, error: "That server's ModMail channel is not a text or forum channel." };
    let ticket;
    try {
        ticket = (await modmailModels_1.ModmailThreadModel.create({ guildId: guild.id, userId: user.id, userTag: user.tag.slice(0, 64), threadId: "pending" })).toObject();
    }
    catch (err) {
        if ((0, modmailModels_1.isDuplicateKey)(err))
            return { ok: false, error: "You already have an open conversation with that server.", duplicate: true };
        throw err;
    }
    const member = await guild.members.fetch(user.id).catch(() => null);
    const intro = new discord_js_1.EmbedBuilder()
        .setColor(0x5865f2)
        .setAuthor({ name: `New ModMail · ${user.tag}`, iconURL: user.displayAvatarURL() })
        .setDescription(`<@${user.id}> (\`${user.id}\`)`)
        .addFields({ name: "Account created", value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true }, { name: "Joined", value: member?.joinedTimestamp ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : "Unknown", inline: true })
        .setFooter({ text: `Reply with the buttons, /modmail reply${cfg.relayPrefix ? `, or start a message with ${cfg.relayPrefix}` : ""}` })
        .setTimestamp();
    const content = cfg.pingStaff && cfg.staffRoleId ? `<@&${cfg.staffRoleId}>` : undefined;
    const first = { content, embeds: [intro], components: [staffButtons()], allowedMentions: (0, modmailLogic_1.openingMentions)(cfg) };
    let thread;
    try {
        if (parent.type === discord_js_1.ChannelType.GuildForum) {
            thread = await parent.threads.create({ name: (0, modmailLogic_1.threadName)(user.username, user.id), message: first, reason: `ModMail from ${user.id}` });
        }
        else {
            thread = await parent.threads.create({ name: (0, modmailLogic_1.threadName)(user.username, user.id), type: discord_js_1.ChannelType.PrivateThread, invitable: false, autoArchiveDuration: 10080, reason: `ModMail from ${user.id}` });
            await thread.send(first);
        }
    }
    catch (err) {
        await modmailModels_1.ModmailThreadModel.deleteOne({ _id: ticket._id }).catch(() => null);
        logger_1.logger.warn(`ModMail: could not create a thread in ${guild.id}:`, err);
        return { ok: false, error: "Aegis couldn't open a thread in that server (it may be missing Create Private Threads or Send Messages in Threads). Please tell a moderator." };
    }
    await modmailModels_1.ModmailThreadModel.updateOne({ _id: ticket._id }, { $set: { threadId: thread.id } });
    ticket.threadId = thread.id;
    threadOwners.delete(thread.id);
    const greeting = (0, embedSpec_1.buildEmbedFromSpec)(cfg.greeting ?? modmailLogic_1.DEFAULT_GREETING, templateValues(guild, user));
    await user.send({ embeds: [greeting], allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch((0, softFail_1.softFail)(`Modmail greeting DM to ${user.id}`, "debug"));
    return { ok: true, ticket, thread };
}
/**
 * A ticket's threadId is "pending" until its thread is created. A DM that
 * arrives in that window waits for the thread instead of being dropped.
 */
async function awaitThreadId(current, reload, tries = 20, stepMs = 250) {
    let id = current;
    for (let i = 0; id === "pending" && i < tries; i++) {
        await new Promise(r => setTimeout(r, stepMs));
        id = await reload();
    }
    return id && id !== "pending" ? id : null;
}
async function relayFromMember(client, ticket, user, content, atts) {
    const threadId = await awaitThreadId(ticket.threadId, async () => (await modmailModels_1.ModmailThreadModel.findOne({ _id: ticket._id, status: "open" }).select("threadId").lean())?.threadId ?? null);
    if (!threadId)
        return false;
    const thread = await client.channels.fetch(threadId).catch(() => null);
    if (!thread?.isThread())
        return false;
    // Flagged attachments stay out of the staff thread unless its channel is age-restricted.
    const guard = (0, mediaSafety_1.guardModeFor)((await (0, configuration_1.getGuildConfig)(ticket.guildId)).mediaSafety, (0, mediaSafety_1.channelIsNsfw)(thread));
    const body = (0, modmailLogic_1.relayBody)(content, atts, guard);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0x57f287)
        .setAuthor({ name: user.tag, iconURL: user.displayAvatarURL() })
        .setDescription(body)
        .setFooter({ text: "Member" })
        .setTimestamp();
    await thread.send({ embeds: [embed], allowedMentions: modmailLogic_1.RELAY_MENTIONS });
    await pushLine(ticket._id, { authorId: user.id, authorTag: user.tag.slice(0, 64), fromStaff: false, anonymous: false, content: body, at: new Date() });
    return true;
}
/** Entry point for every DM the bot receives. */
async function handleModmailDM(client, message) {
    const user = message.author;
    if (user.bot || message.guildId)
        return;
    if (!dmLimiter.take(user.id)) {
        await message.react("⏳").catch(() => null);
        return;
    }
    const content = message.content ?? "";
    const attachments = attachmentsOf(message);
    if (!content.trim() && !attachments.length)
        return;
    const open = (await modmailModels_1.ModmailThreadModel.find({ userId: user.id, status: "open" }, null, { limit: 50 }).select("-lines").lean());
    const openHere = open.filter(t => client.guilds.cache.has(t.guildId));
    // "help", "/help", "hi"… get the help card instead of opening a ticket (a greeting mid-conversation is relayed).
    if ((0, entryPointLogic_1.shouldDmHelp)({ content, hasAttachments: attachments.length > 0, hasOpenTicket: openHere.length > 0 })) {
        await (0, entryPoint_1.sendDmHelp)(message, { hasOpenTicket: openHere.length > 0 });
        return;
    }
    const route = (0, modmailLogic_1.routeDm)(openHere.map(t => t.guildId), openHere.length ? [] : await eligibleGuilds(client, user));
    if (route.kind === "none") {
        // First DM from someone with no ModMail server in common: show what Aegis is and where to start.
        if ((0, entryPoint_1.firstDmFrom)(user.id)) {
            await (0, entryPoint_1.sendDmHelp)(message);
            return;
        }
        await message.reply({ content: "Hi! I couldn't find a server we share that takes ModMail. To reach a server's staff, ask them to turn on ModMail. Run `/help` to see what I can do.", allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch(() => null);
        return;
    }
    if (route.kind === "relay") {
        const t = openHere.find(x => x.guildId === route.guildId);
        const ok = await relayFromMember(client, t, user, content, attachments);
        await message.react(ok ? "✅" : "⚠️").catch(() => null);
        return;
    }
    if (route.kind === "pick") {
        pending.set(user.id, { content, attachments });
        const menu = new discord_js_1.StringSelectMenuBuilder().setCustomId(`${modmailLogic_1.MODMAIL_PICK_ID}:${route.reason}`).setPlaceholder("Choose a server")
            .addOptions(route.guildIds.map(id => ({ label: (client.guilds.cache.get(id)?.name ?? id).slice(0, 100), value: id })));
        await message.reply({
            content: route.reason === "open" ? "You have conversations open with several servers. Which one is this for?" : "Which server's staff do you want to message?",
            components: [new discord_js_1.ActionRowBuilder().addComponents(menu)],
            allowedMentions: modmailLogic_1.RELAY_MENTIONS,
        }).catch(() => null);
        return;
    }
    await deliverToGuild(client, route.guildId, user, content, attachments).then(r => message.react(r.ok ? "✅" : "⚠️").catch(() => null)).catch(err => logger_1.logger.warn("ModMail DM failed:", err));
}
/** Relay into the member's open ticket in a guild, opening one if needed. */
async function deliverToGuild(client, guildId, user, content, atts) {
    const guild = client.guilds.cache.get(guildId);
    if (!guild)
        return { ok: false, error: "Aegis is no longer in that server." };
    const cfg = (await (0, configuration_1.getGuildConfig)(guildId)).modmail;
    if (!cfg || !(0, modmailLogic_1.modmailReady)(cfg) || (0, modmailLogic_1.isBlocked)(cfg, user.id))
        return { ok: false, error: "That server isn't taking ModMail from you right now." };
    let ticket = (await modmailModels_1.ModmailThreadModel.findOne({ guildId, userId: user.id, status: "open" }).select("-lines").lean());
    if (!ticket) {
        if (!openLimiter.take(user.id))
            return { ok: false, error: "You've opened several conversations recently. Please wait a while before opening another." };
        const opened = await openTicket(client, guild, user, cfg);
        if (opened.ok)
            ticket = opened.ticket;
        else if (opened.duplicate) {
            // Another DM opened it a moment ago: relay into that conversation.
            ticket = (await modmailModels_1.ModmailThreadModel.findOne({ guildId, userId: user.id, status: "open" }).select("-lines").lean());
            if (!ticket)
                return opened;
        }
        else
            return opened;
    }
    const ok = await relayFromMember(client, ticket, user, content, atts);
    return ok ? { ok } : { ok, error: "The staff thread is gone. A moderator can close the old conversation." };
}
/** The pending DM for a picker, removed once used. */
function takePending(userId) {
    const p = pending.get(userId) ?? null;
    pending.delete(userId);
    return p;
}
/** Staff → member. Only commands, modals and prefixed messages call this, never every thread message. */
async function staffReply(client, o) {
    const ticket = await ticketForThread(o.threadId);
    if (!ticket || ticket.guildId !== o.guild.id)
        return { ok: false, error: "This isn't an open ModMail thread. Run it inside the ticket's thread." };
    const user = await client.users.fetch(ticket.userId).catch(() => null);
    if (!user)
        return { ok: false, error: "Discord couldn't find that member any more." };
    // A DM is never age-restricted, so flagged attachments are always guarded on the way to the member.
    const body = (0, modmailLogic_1.relayBody)(o.content, o.attachments ?? [], (0, mediaSafety_1.guardModeFor)((await (0, configuration_1.getGuildConfig)(o.guild.id)).mediaSafety, false));
    const signature = (0, modmailLogic_1.staffSignature)({ anonymous: o.anonymous, staffTag: o.staff.tag, guildName: o.guild.name });
    const dm = new discord_js_1.EmbedBuilder().setColor(0x5865f2).setAuthor({ name: signature.slice(0, 256) }).setDescription(body).setTimestamp();
    const sent = await user.send({ embeds: [dm], allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch((0, softFail_1.softFail)(`Modmail reply DM to ${user.id}`, "debug"));
    if (!sent)
        return { ok: false, error: "The member's DMs are closed or they blocked Aegis, so the reply wasn't delivered." };
    const thread = await client.channels.fetch(o.threadId).catch(() => null);
    if (thread?.isThread()) {
        const echo = new discord_js_1.EmbedBuilder().setColor(0x5865f2).setAuthor({ name: `${o.staff.tag}${o.anonymous ? " (anonymous)" : ""} → member`, iconURL: o.staff.displayAvatarURL() }).setDescription(body).setTimestamp();
        await thread.send({ embeds: [echo], allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch((0, softFail_1.softFail)(`Modmail reply echo in thread ${o.threadId}`));
    }
    await pushLine(ticket._id, { authorId: o.staff.id, authorTag: o.staff.tag.slice(0, 64), fromStaff: true, anonymous: o.anonymous, content: body, at: new Date() });
    return { ok: true };
}
/** Close a ticket once (atomic status flip), tell the member, archive the thread, log a summary. */
async function closeTicket(client, o) {
    const now = new Date();
    // Fixed at close: a server whose Premium ends later keeps the longer date it was promised.
    const keepDays = await (0, premium_1.premiumLimit)(o.guild.id, "modmailTranscriptDays");
    const doc = (await modmailModels_1.ModmailThreadModel.findOneAndUpdate({ threadId: o.threadId, guildId: o.guild.id, status: "open" }, { $set: { status: "closed", closedAt: now, closedBy: o.staff.id, closeReason: o.reason?.slice(0, 512) ?? null, expiresAt: (0, modmailLogic_1.transcriptExpiry)(now, keepDays) } }, { returnDocument: "after" }).lean());
    if (!doc)
        return { ok: false, error: "This thread has no open ModMail conversation (it may already be closed)." };
    threadOwners.delete(o.threadId);
    const cfg = (await (0, configuration_1.getGuildConfig)(o.guild.id)).modmail;
    const user = await client.users.fetch(doc.userId).catch(() => null);
    if (user) {
        const embed = (0, embedSpec_1.buildEmbedFromSpec)(cfg?.closeMessage ?? modmailLogic_1.DEFAULT_CLOSE, templateValues(o.guild, user));
        if (o.reason)
            embed.addFields({ name: "Reason", value: o.reason.slice(0, 1024) });
        await user.send({ embeds: [embed], allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch((0, softFail_1.softFail)(`Modmail close DM to ${user.id}`, "debug"));
    }
    const thread = await client.channels.fetch(o.threadId).catch(() => null);
    if (thread?.isThread()) {
        await thread.send({ content: `🔒 Closed by ${o.staff.tag}${o.reason ? `: ${o.reason.slice(0, 300)}` : ""}`, allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch((0, softFail_1.softFail)(`Modmail close notice in thread ${o.threadId}`));
        await thread.setLocked(true).catch((0, softFail_1.softFail)(`Locking modmail thread ${o.threadId}`));
        await thread.setArchived(true).catch(() => null);
    }
    const lines = doc.lines ?? [];
    await (0, logging_1.sendGuildLog)(client, o.guild.id, {
        color: 0x99aab5,
        title: "ModMail closed",
        description: [
            `**Member:** <@${doc.userId}> (\`${doc.userId}\`)`,
            `**Closed by:** <@${o.staff.id}>`,
            `**Messages:** ${lines.length}`,
            o.reason ? `**Reason:** ${o.reason.slice(0, 300)}` : null,
            `**Transcript:** ${(0, links_1.siteUrl)(`/dashboard/${o.guild.id}/modmail/${String(doc._id)}`)} (kept ${keepDays} days)`,
        ].filter(Boolean).join("\n"),
    }, "modActions");
    return { ok: true };
}
/**
 * MessageContent is already enabled, so staff may also answer by typing in the
 * thread with the configured prefix (e.g. "=thanks, looking into it"). Only
 * prefixed messages from staff are relayed, never ordinary thread chat.
 */
async function relayPrefixedStaffMessage(client, message) {
    if (!message.guild || !message.member || message.author.bot)
        return;
    const owner = await threadOwner(message.channelId);
    if (!owner || owner.guildId !== message.guild.id)
        return;
    const cfg = (await (0, configuration_1.getGuildConfig)(message.guild.id)).modmail;
    if (!cfg?.enabled)
        return;
    const text = (0, modmailLogic_1.stripRelayPrefix)(cfg, message.content ?? "");
    if (text === null)
        return;
    const staff = (0, modmailLogic_1.isModmailStaff)(cfg, { roleIds: [...message.member.roles.cache.keys()], manageGuild: message.member.permissions.has(discord_js_1.PermissionFlagsBits.ManageGuild) });
    if (!staff)
        return;
    const r = await staffReply(client, { guild: message.guild, threadId: message.channelId, staff: message.author, content: text, anonymous: cfg.anonymousByDefault, attachments: attachmentsOf(message) });
    await message.react(r.ok ? "📨" : "⚠️").catch(() => null);
    if (!r.ok)
        await message.reply({ content: r.error, allowedMentions: modmailLogic_1.RELAY_MENTIONS }).catch(() => null);
}
function _resetModmailLimitsForTests() { pending.clear(); threadOwners.clear(); }
