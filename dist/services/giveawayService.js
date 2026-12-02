"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fmtDuration = void 0;
exports.parseMessageRef = parseMessageRef;
exports.giveawayTitle = giveawayTitle;
exports.scheduleGiveawayEnd = scheduleGiveawayEnd;
exports.cancelGiveawayTimer = cancelGiveawayTimer;
exports.shutdownGiveawayTimers = shutdownGiveawayTimers;
exports.initGiveawayScheduler = initGiveawayScheduler;
exports.handleGiveawayButton = handleGiveawayButton;
exports.endGiveaway = endGiveaway;
exports.rerollGiveaway = rerollGiveaway;
exports.cancelGiveaway = cancelGiveaway;
const logger_1 = require("../utils/logger");
const latestOnly_1 = require("../utils/latestOnly");
const discord_js_1 = require("discord.js");
const channels_1 = require("../utils/channels");
const logging_1 = require("../services/logging");
const mongo_1 = require("../database/mongo");
const timedActions_1 = require("../services/timedActions");
const duration_1 = require("../utils/duration");
const safeText_1 = require("../utils/safeText");
const communityLogic_1 = require("../services/communityLogic");
const giveawayEntry_1 = require("../services/giveawayEntry");
const giveawayNotify_1 = require("./giveawayNotify");
const giveawayTransitions_1 = require("../services/giveawayTransitions");
const giveawayTimers = new Map();
exports.fmtDuration = duration_1.formatDurationLong;
/** Accept a bare message ID or a pasted message link (…/channels/<guild>/<channel>/<message>). */
function parseMessageRef(raw) {
    const text = String(raw ?? "").trim();
    const link = /^https?:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/\d{17,20}\/\d{17,20}\/(\d{17,20})\/?$/.exec(text);
    if (link)
        return link[1];
    return /^\d{17,20}$/.test(text) ? text : null;
}
/** Giveaway embed title, cut to Discord's 256-character limit. */
function giveawayTitle(prefix, prize) {
    return (0, safeText_1.truncate)(`${prefix} — ${prize}`, safeText_1.DISCORD_LIMITS.embedTitle);
}
/** Draw winners, giving boosters their bonus tickets. `excludePast` is used on reroll. */
function drawWinners(giveaway, count, excludePast = false) {
    return (0, communityLogic_1.pickWeightedWinners)(giveaway.entrants ?? [], count, {
        boosterIds: giveaway.boosterEntrants ?? [],
        multiplier: giveaway.boosterMultiplier ?? 1,
        bonusIds: giveaway.bonusEntrants ?? [],
        bonusEntries: giveaway.bonusEntries ?? 1,
        exclude: excludePast ? [...(giveaway.winners ?? []), ...(giveaway.previousWinners ?? [])] : [],
    });
}
function rerollRow(disabled = false) {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder()
        .setCustomId("giveaway_reroll")
        .setLabel("Reroll")
        .setStyle(discord_js_1.ButtonStyle.Secondary)
        .setEmoji("🔄")
        .setDisabled(disabled));
}
function scheduleGiveawayEnd(client, guildId, messageId, endsAt) {
    if (giveawayTimers.has(messageId))
        return;
    const delay = Math.max(0, endsAt.getTime() - Date.now());
    const handle = setTimeout(async () => {
        giveawayTimers.delete(messageId);
        if (delay > timedActions_1.MAX_TIMEOUT_MS) {
            scheduleGiveawayEnd(client, guildId, messageId, endsAt);
            return;
        }
        try {
            await endGiveaway(client, guildId, messageId);
        }
        catch (error) {
            logger_1.logger.error(`Auto-end giveaway ${messageId} failed`, error);
            // Retry in 60s so a transient DB error doesn't leave the giveaway open until restart.
            scheduleGiveawayEnd(client, guildId, messageId, new Date(Date.now() + 60_000));
        }
    }, Math.min(delay, timedActions_1.MAX_TIMEOUT_MS));
    giveawayTimers.set(messageId, handle);
}
/** Stops the end timer for one giveaway, if this process has one armed. */
function cancelGiveawayTimer(messageId) {
    const handle = giveawayTimers.get(messageId);
    if (handle === undefined)
        return false;
    clearTimeout(handle);
    return giveawayTimers.delete(messageId);
}
/**
 * Cancel every pending auto-end timer (on shutdown). The giveaways stay in the
 * database and initGiveawayScheduler re-arms them, or ends overdue ones, on the
 * next start, so a giveaway never ends against a database that is closing.
 */
function shutdownGiveawayTimers() {
    const count = giveawayTimers.size;
    for (const handle of giveawayTimers.values())
        clearTimeout(handle);
    giveawayTimers.clear();
    return count;
}
/** Restore active giveaway timers after a bot restart. */
async function initGiveawayScheduler(client) {
    const active = await mongo_1.GiveawayModel.find({ ended: false }).limit(5000).lean();
    for (const giveaway of active) {
        scheduleGiveawayEnd(client, giveaway.guildId, giveaway.messageId, new Date(giveaway.endsAt));
    }
    // A restart between claiming an end and storing its winners leaves the
    // giveaway "ending"; finish those so they can be rerolled.
    const halfEnded = await mongo_1.GiveawayModel.find({ ended: true, winnersDrawn: false }).limit(500).lean();
    for (const giveaway of halfEnded) {
        try {
            const result = await (0, giveawayTransitions_1.finalizeEnd)(giveawayTransitionStore, giveaway, drawWinners);
            if (result.ok)
                await announceEnd(client, result.giveaway, result.winners);
        }
        catch (error) {
            logger_1.logger.error(`Finishing half-ended giveaway ${giveaway.messageId} failed`, error);
        }
    }
    logger_1.logger.info(`Giveaway scheduler initialised: ${active.length} active giveaway(s)${halfEnded.length ? `, ${halfEnded.length} finished after restart` : ""}.`);
}
/** Process persistent giveaway controls after the originating command has finished. */
async function handleGiveawayButton(interaction) {
    if (!interaction.guildId || !interaction.guild)
        return;
    if (interaction.customId === "giveaway_reroll") {
        const ended = await mongo_1.GiveawayModel.findOne({
            guildId: interaction.guildId,
            messageId: interaction.message.id,
            ended: true,
        }).lean();
        if (!ended) {
            await interaction.reply({ content: "❌ This giveaway is still running or no longer exists.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const canReroll = interaction.user.id === ended.hostId
            || interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild);
        if (!canReroll) {
            await interaction.reply({ content: "❌ Only the host or a moderator with **Manage Server** can reroll.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const result = await rerollGiveaway(interaction.client, interaction.guildId, interaction.message.id, null, interaction.user.tag);
        await interaction.editReply(result.ok
            ? `✅ Rerolled! New winners: ${result.winners.map(w => `<@${w}>`).join(", ") || "No eligible entrants left."}`
            : `❌ ${result.error}`);
        return;
    }
    const giveaway = await mongo_1.GiveawayModel.findOne({
        guildId: interaction.guildId,
        messageId: interaction.message.id,
        ended: false,
    }).lean();
    if (!giveaway) {
        await interaction.reply({ content: "❌ This giveaway has ended or is no longer available.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    if (interaction.customId === "giveaway_entrants") {
        await interaction.reply({
            content: `👥 **${giveaway.entrants?.length ?? 0}** member(s) have entered this giveaway.`,
            flags: discord_js_1.MessageFlags.Ephemeral,
        });
        return;
    }
    if (interaction.customId !== "giveaway_enter")
        return;
    // Acknowledge first: the member lookup and the update can take longer than
    // Discord's 3-second window on a busy shard.
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const multiplier = giveaway.boosterMultiplier ?? 1;
    const member = (0, giveawayEntry_1.needsMemberLookup)(giveaway, multiplier)
        ? await interaction.guild.members.fetch(interaction.user.id).catch(() => null)
        : null;
    const blocked = (0, giveawayEntry_1.giveawayEntryBlock)(giveaway, {
        hasRequiredRole: Boolean(giveaway.requiredRoleId && member?.roles.cache.has(giveaway.requiredRoleId)),
        accountCreatedAt: interaction.user.createdAt,
        joinedAt: member?.joinedAt ?? null,
    });
    if (blocked) {
        await interaction.editReply({ content: blocked, allowedMentions: { parse: [] } });
        return;
    }
    const isBooster = multiplier > 1 && Boolean(member?.premiumSince);
    const bonusEntries = giveaway.bonusEntries ?? 1;
    const hasBonusRole = Boolean(giveaway.bonusRoleId && bonusEntries > 1 && member?.roles.cache.has(giveaway.bonusRoleId));
    const { outcome, entrantCount } = await (0, giveawayEntry_1.enterGiveaway)(giveawayEntryStore, {
        guildId: interaction.guildId,
        messageId: interaction.message.id,
        userId: interaction.user.id,
    }, isBooster, hasBonusRole);
    if (outcome === "closed") {
        await interaction.editReply({ content: "❌ This giveaway just ended. Better luck next time!" });
        return;
    }
    await interaction.editReply({
        content: outcome === "already"
            ? "ℹ️ You are already entered in this giveaway."
            : (0, giveawayEntry_1.entryConfirmation)(1 + (isBooster ? multiplier - 1 : 0) + (hasBonusRole ? bonusEntries - 1 : 0), [...(isBooster ? [`${multiplier}× as a server booster`] : []), ...(hasBonusRole ? [`${bonusEntries}× from your bonus role`] : [])]),
    });
    if (outcome !== "entered" || entrantCount === null)
        return;
    // Entry edits run one at a time per message with the highest count seen, and
    // skip once the giveaway ended: a late entry edit used to put the running
    // embed back over the "GIVEAWAY ENDED" one (or show a lower, stale count).
    const message = interaction.message;
    shownEntrants.set(message.id, Math.max(shownEntrants.get(message.id) ?? 0, entrantCount));
    await (0, latestOnly_1.runLatest)(giveawayEditKey(message.id), async () => {
        const count = shownEntrants.get(message.id) ?? entrantCount;
        shownEntrants.delete(message.id);
        const embed = message.embeds[0];
        const open = await mongo_1.GiveawayModel.exists({ guildId: giveaway.guildId, messageId: message.id, ended: false }).catch(() => null);
        if (!embed || !open)
            return;
        const index = (embed.fields ?? []).findIndex(f => f.name === "📊 Entries");
        const refreshed = discord_js_1.EmbedBuilder.from(embed).spliceFields(index >= 0 ? index : 3, 1, { name: "📊 Entries", value: `**${count}** entered`, inline: true });
        await message.edit({ embeds: [refreshed] }).catch(() => null);
    });
}
/** Highest entrant count not yet shown, per giveaway message (read by the queued edit). */
const shownEntrants = new Map();
/** Per-message queue shared by entry-count edits and the end/cancel edits. */
const giveawayEditKey = (messageId) => `giveaway:${messageId}`;
/** Mongo-backed store for the end/reroll transitions. */
const giveawayTransitionStore = {
    update: (filter, update) => mongo_1.GiveawayModel.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean(),
    find: (filter) => mongo_1.GiveawayModel.findOne(filter).lean(),
};
/** Mongo-backed store for enterGiveaway. */
const giveawayEntryStore = {
    enter: (filter, update) => mongo_1.GiveawayModel.findOneAndUpdate(filter, update, { returnDocument: "after" }).lean(),
    exists: async (filter) => (await mongo_1.GiveawayModel.exists(filter)) !== null,
};
async function endGiveaway(client, guildId, messageId) {
    const result = await (0, giveawayTransitions_1.endTransition)(giveawayTransitionStore, { guildId, messageId }, drawWinners);
    // Only a successful end stops the auto-end timer: a refused request (another
    // server's message ID, an already-ended giveaway, a database error) leaves it armed.
    if (!result.ok)
        return { ok: false, error: result.error };
    const timer = giveawayTimers.get(messageId);
    if (timer)
        clearTimeout(timer);
    giveawayTimers.delete(messageId);
    await announceEnd(client, result.giveaway, result.winners);
    return { ok: true, winners: result.winners };
}
/** Post the ended embed, the winners message and the winner DMs. */
async function announceEnd(client, doc, winners) {
    const giveaway = doc;
    const messageId = giveaway.messageId;
    const channel = (client.channels.cache.get(giveaway.channelId)
        ?? await client.channels.fetch(giveaway.channelId).catch(() => null));
    if (channel && !(0, channels_1.isObfuscatedChannel)(channel)) {
        const winnerMentions = winners.length > 0
            ? winners.map((w) => `<@${w}>`).join(", ")
            : "No eligible entrants.";
        const endedEmbed = new discord_js_1.EmbedBuilder()
            .setColor(0xBDC3C7)
            .setTitle(giveawayTitle("🎉 GIVEAWAY ENDED", giveaway.prize))
            .setDescription(`**Winner${winners.length !== 1 ? "s" : ""}:** ${winnerMentions}\n\n` +
            `**Total Entries:** ${giveaway.entrants?.length ?? 0}`)
            .addFields({ name: "🏆 Prize", value: giveaway.prize, inline: true }, { name: "👤 Host", value: `<@${giveaway.hostId}>`, inline: true })
            .setFooter({ text: "The host or a moderator can press Reroll to pick new winners" })
            .setTimestamp();
        try {
            const msg = await channel.messages.fetch(messageId).catch(() => null);
            if (msg)
                await (0, latestOnly_1.runLatest)(giveawayEditKey(messageId), async () => { await msg.edit({ embeds: [endedEmbed], components: [rerollRow()] }); }, { coalesce: false });
            await channel.send({
                content: `🎉 **Giveaway Ended!** Congratulations to ${winnerMentions}!\n\nPrize: **${giveaway.prize}**`,
            });
        }
        catch (e) {
            logger_1.logger.warn("Could not edit or send giveaway end message", e);
        }
    }
    await (0, giveawayNotify_1.notifyWinners)(client, giveaway, winners, "won");
}
/**
 * Pick new winners for an ended giveaway, skipping everyone who already won it.
 * Used by `/giveaway reroll` and the Reroll button.
 */
async function rerollGiveaway(client, guildId, messageId, count, rerolledBy) {
    // Compare-and-set on `rerollSeq`, so two rerolls pressed at once (or a
    // reroll racing an end) cannot both draw and both announce.
    const result = await (0, giveawayTransitions_1.rerollTransition)(giveawayTransitionStore, { guildId, messageId }, count, drawWinners);
    if (!result.ok)
        return { ok: false, error: result.error };
    const giveaway = result.giveaway;
    const winners = result.winners;
    const channel = (client.channels.cache.get(giveaway.channelId)
        ?? await client.channels.fetch(giveaway.channelId).catch(() => null));
    if (channel && !(0, channels_1.isObfuscatedChannel)(channel)) {
        const winnerMentions = winners.map(w => `<@${w}>`).join(", ");
        await channel.send({
            content: `🎉 **Giveaway Rerolled!**\n\n🏆 New winner${winners.length !== 1 ? "s" : ""}: ${winnerMentions}\n\nPrize: **${giveaway.prize}**`,
        }).catch(err => logger_1.logger.warn("Could not post giveaway reroll message", err));
    }
    await (0, giveawayNotify_1.notifyWinners)(client, giveaway, winners, "rerolled");
    await (0, logging_1.sendGuildLog)(client, guildId, {
        title: "🔄 Giveaway Rerolled",
        color: 0xF1C40F,
        description: `**Prize:** ${giveaway.prize}\n**New Winners:** ${winners.map(w => `<@${w}>`).join(", ")}\n**Rerolled by:** ${rerolledBy}`,
    });
    return { ok: true, winners };
}
/** End a running giveaway with no winners (`/giveaway cancel`, dashboard Cancel). */
async function cancelGiveaway(client, guildId, messageId, cancelledBy) {
    const result = await (0, giveawayTransitions_1.cancelTransition)(giveawayTransitionStore, { guildId, messageId });
    if (!result.ok)
        return { ok: false, error: result.error };
    const timer = giveawayTimers.get(messageId);
    if (timer)
        clearTimeout(timer);
    giveawayTimers.delete(messageId);
    const giveaway = result.giveaway;
    const channel = (client.channels.cache.get(giveaway.channelId)
        ?? await client.channels.fetch(giveaway.channelId).catch(() => null));
    if (channel && !(0, channels_1.isObfuscatedChannel)(channel)) {
        const msg = await channel.messages.fetch(messageId).catch(() => null);
        const cancelled = new discord_js_1.EmbedBuilder()
            .setColor(0x95A5A6)
            .setTitle(giveawayTitle("🚫 GIVEAWAY CANCELLED", giveaway.prize))
            .setDescription(`This giveaway was cancelled. No winners were drawn.\n\n**Entries:** ${giveaway.entrants?.length ?? 0}`)
            .setTimestamp();
        await (0, latestOnly_1.runLatest)(giveawayEditKey(messageId), async () => {
            await msg?.edit({ embeds: [cancelled], components: [] })
                .catch(err => logger_1.logger.warn(`Could not edit cancelled giveaway ${messageId}`, err));
        }, { coalesce: false });
    }
    await (0, logging_1.sendGuildLog)(client, guildId, {
        title: "🚫 Giveaway Cancelled",
        color: 0x95A5A6,
        description: `**Prize:** ${giveaway.prize}\n**Entries:** ${giveaway.entrants?.length ?? 0}\n**Cancelled by:** ${cancelledBy}`,
    });
    return { ok: true };
}
