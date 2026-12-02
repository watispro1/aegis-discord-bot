"use strict";
/**
 * Persistent /poll engine.
 *
 * Polls and their votes are stored in MongoDB (`PollModel`), the buttons are
 * routed by customId in src/bot/interactions/community.ts (so they keep working
 * after the command finishes or the bot restarts), and timed polls are closed
 * by a `poll_close` task in the existing Mongo-backed scheduler.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.NUMBER_EMOJIS = void 0;
exports.renderPollEmbed = renderPollEmbed;
exports.renderPollComponents = renderPollComponents;
exports.registerPoll = registerPoll;
exports.closePoll = closePoll;
exports.closePollFromTask = closePollFromTask;
exports.handlePollButton = handlePollButton;
exports.pollEditKey = pollEditKey;
exports.refreshPollMessage = refreshPollMessage;
const discord_js_1 = require("discord.js");
const mongo_1 = require("../database/mongo");
const scheduler_1 = require("./scheduler");
const schedulerRunner_1 = require("./schedulerRunner");
const logging_1 = require("./logging");
const channels_1 = require("../utils/channels");
const logger_1 = require("../utils/logger");
const latestOnly_1 = require("../utils/latestOnly");
const communityLogic_1 = require("./communityLogic");
/** Compare-and-set attempts before a vote gives up (only reachable under heavy click spam). */
const VOTE_ATTEMPTS = 5;
exports.NUMBER_EMOJIS = ["1️⃣", "2️⃣", "3️⃣", "4️⃣", "5️⃣", "6️⃣", "7️⃣", "8️⃣", "9️⃣", "🔟"];
// Rendering
function renderPollEmbed(poll, ended = poll.ended) {
    const { counts, totalVotes, voters } = (0, communityLogic_1.tallyPoll)(poll.votes ?? {}, poll.options.length);
    const endsTs = poll.endsAt ? Math.floor(new Date(poll.endsAt).getTime() / 1000) : null;
    const modes = [
        poll.multiselect ? "☑️ Pick as many as you like" : "🔘 Pick one",
        poll.anonymous ? "🕶️ Anonymous" : null,
    ].filter(Boolean).join(" · ");
    const timing = ended
        ? "🔒 **This poll is closed.**"
        : endsTs ? `⏰ Closes <t:${endsTs}:R> (<t:${endsTs}:f>)` : "⏰ No time limit — a moderator or the creator can end it.";
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(ended ? 0x99AAB5 : 0x5865F2)
        .setTitle(`${ended ? "🔒" : "📊"} ${poll.question}`.slice(0, 256))
        .setDescription(`${modes}\n${timing}`)
        .addFields(poll.options.map((opt, i) => ({
        name: `${exports.NUMBER_EMOJIS[i]} ${opt}`.slice(0, 256),
        value: `\`${(0, communityLogic_1.buildResultBar)(counts[i], totalVotes)}\` — **${counts[i]}** vote${counts[i] !== 1 ? "s" : ""}`,
        inline: false,
    })))
        .setFooter({
        text: `${voters} voter${voters !== 1 ? "s" : ""} · ${totalVotes} vote${totalVotes !== 1 ? "s" : ""}${poll.creatorTag ? ` · Poll by ${poll.creatorTag}` : ""}`,
    })
        .setTimestamp(ended ? new Date() : null);
    if (poll.imageUrl)
        embed.setImage(poll.imageUrl);
    return embed;
}
function renderPollComponents(optionCount, options, disabled = false) {
    const rows = [];
    for (let start = 0; start < optionCount; start += 5) {
        const row = new discord_js_1.ActionRowBuilder();
        for (let i = start; i < Math.min(start + 5, optionCount); i++) {
            row.addComponents(new discord_js_1.ButtonBuilder()
                .setCustomId(`poll_vote_${i}`)
                .setLabel(options[i].slice(0, 80))
                .setStyle(discord_js_1.ButtonStyle.Primary)
                .setEmoji(exports.NUMBER_EMOJIS[i])
                .setDisabled(disabled));
        }
        rows.push(row);
    }
    rows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId("poll_end").setLabel("End Poll").setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("🔒").setDisabled(disabled), new discord_js_1.ButtonBuilder().setCustomId("poll_results").setLabel("My Votes").setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("📋")));
    return rows;
}
function renderResultsEmbed(poll, closedBy) {
    const votes = poll.votes ?? {};
    const { counts, totalVotes, voters } = (0, communityLogic_1.tallyPoll)(votes, poll.options.length);
    const leaders = (0, communityLogic_1.pollLeaders)(counts);
    const verdict = leaders.length === 0
        ? "No votes were cast."
        : leaders.length === 1
            ? `🏆 **${poll.options[leaders[0]]}** wins with ${counts[leaders[0]]} vote${counts[leaders[0]] !== 1 ? "s" : ""}.`
            : `🤝 Tie between ${leaders.map(i => `**${poll.options[i]}**`).join(", ")} (${counts[leaders[0]]} each).`;
    return new discord_js_1.EmbedBuilder()
        .setColor(0x57F287)
        .setTitle(`📊 Results: ${poll.question}`.slice(0, 256))
        .setDescription((0, communityLogic_1.renderPollResultsText)({ ...poll, votes }, counts, totalVotes, verdict, exports.NUMBER_EMOJIS))
        .setFooter({ text: `${voters} voter${voters !== 1 ? "s" : ""}${closedBy ? ` · Closed by ${closedBy}` : " · Closed automatically"}` })
        .setTimestamp();
}
// Lifecycle
/** Store a freshly posted poll and arm its auto-close task. */
async function registerPoll(client, poll) {
    await mongo_1.PollModel.create({
        guildId: poll.guildId,
        channelId: poll.channelId,
        messageId: poll.messageId,
        creatorId: poll.creatorId,
        creatorTag: poll.creatorTag ?? "",
        question: poll.question,
        options: poll.options,
        multiselect: poll.multiselect,
        anonymous: poll.anonymous,
        imageUrl: poll.imageUrl ?? null,
        endsAt: poll.endsAt ?? null,
        votes: {},
        ended: false,
    });
    if (!poll.endsAt)
        return;
    const task = await (0, scheduler_1.createTask)(poll.guildId, poll.channelId, poll.creatorId, "poll_close", JSON.stringify({ messageId: poll.messageId }), poll.endsAt);
    await mongo_1.PollModel.updateOne({ messageId: poll.messageId }, { $set: { closeTaskId: task.id } });
    (0, schedulerRunner_1.scheduleTask)(client, task);
}
/**
 * Close a poll: lock it, freeze the poll message and post the results.
 * Idempotent; returns false when the poll was already closed or is unknown.
 */
async function closePoll(client, guildId, messageId, closedBy) {
    const poll = await mongo_1.PollModel.findOneAndUpdate({ guildId, messageId, ended: false }, { $set: { ended: true, endedAt: new Date() } }, { returnDocument: "after" }).lean();
    if (!poll)
        return false;
    // Closed early by hand: drop the pending auto-close task.
    if (poll.closeTaskId && closedBy) {
        (0, schedulerRunner_1.cancelTask)(poll.closeTaskId);
        await (0, scheduler_1.deleteTask)(guildId, poll.closeTaskId).catch(() => null);
    }
    const channel = await client.channels.fetch(poll.channelId).catch(() => null);
    if (channel && !(0, channels_1.isObfuscatedChannel)(channel) && channel.isTextBased() && "messages" in channel) {
        const msg = await channel.messages.fetch(messageId).catch(() => null);
        if (msg) {
            // Queued with vote refreshes so a slower vote edit can never land after this and re-open the embed.
            await (0, latestOnly_1.runLatest)(pollEditKey(messageId), async () => {
                await msg.edit({
                    embeds: [renderPollEmbed(poll, true)],
                    components: renderPollComponents(poll.options.length, poll.options, true),
                }).catch(err => logger_1.logger.warn(`Poll ${messageId}: could not freeze poll message`, err));
            }, { coalesce: false });
        }
        if ((0, channels_1.isSendableChannel)(channel)) {
            await channel.send({
                embeds: [renderResultsEmbed(poll, closedBy)],
                reply: { messageReference: messageId, failIfNotExists: false },
                allowedMentions: { parse: [] },
            }).catch(err => logger_1.logger.warn(`Poll ${messageId}: could not post results`, err));
        }
    }
    else {
        logger_1.logger.warn(`Poll ${messageId}: channel ${poll.channelId} is gone; marked closed without posting results.`);
    }
    const { counts, voters } = (0, communityLogic_1.tallyPoll)(poll.votes ?? {}, poll.options.length);
    const leaders = (0, communityLogic_1.pollLeaders)(counts);
    await (0, logging_1.sendGuildLog)(client, guildId, {
        title: "📊 Poll Ended",
        color: 0x99AAB5,
        description: `**Question:** ${poll.question}\n**Voters:** ${voters}\n${leaders.length ? `**Leading:** ${leaders.map(i => poll.options[i]).join(", ")}` : "**No votes cast.**"}\n**Closed by:** ${closedBy ?? "timer"}`,
    }).catch(() => null);
    return true;
}
/** Scheduler entry point for `poll_close` tasks. */
async function closePollFromTask(client, task) {
    let messageId;
    try {
        messageId = JSON.parse(task.payload).messageId;
    }
    catch {
        messageId = undefined;
    }
    if (!messageId) {
        logger_1.logger.warn(`Task ${task.id}: unreadable poll_close payload — removing task.`);
        return;
    }
    await closePoll(client, task.guildId, messageId, null);
}
// Buttons
async function handlePollButton(interaction) {
    if (!interaction.guildId)
        return;
    const messageId = interaction.message.id;
    const poll = await mongo_1.PollModel.findOne({ guildId: interaction.guildId, messageId }).lean();
    if (!poll) {
        await interaction.reply({ content: "❌ This poll is no longer active.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    const id = interaction.customId;
    if (id === "poll_results") {
        const mine = (poll.votes ?? {})[interaction.user.id] ?? [];
        await interaction.reply({
            content: mine.length === 0
                ? "📋 You haven't voted yet."
                : `📋 **Your vote${mine.length !== 1 ? "s" : ""}:** ${mine.map(i => `${exports.NUMBER_EMOJIS[i]} ${poll.options[i]}`).join(", ")}`,
            flags: discord_js_1.MessageFlags.Ephemeral,
        });
        return;
    }
    if (poll.ended) {
        await interaction.reply({ content: "🔒 This poll is closed.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    if (id === "poll_end") {
        const allowed = interaction.user.id === poll.creatorId
            || interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageMessages);
        if (!allowed) {
            await interaction.reply({ content: "❌ Only the poll creator or a moderator can end this poll.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        const closed = await closePoll(interaction.client, interaction.guildId, messageId, interaction.user.tag);
        await interaction.editReply(closed ? "🔒 Poll closed and results posted." : "ℹ️ This poll was already closed.");
        return;
    }
    const match = /^poll_vote_(\d+)$/.exec(id);
    if (!match)
        return;
    const optionIndex = Number(match[1]);
    if (optionIndex >= poll.options.length)
        return;
    // Compare-and-set on this user's picks: two quick clicks on a multi-select
    // poll must both count, so each update only applies if the picks it was
    // computed from are still the stored ones; otherwise re-read and retry.
    // Up to three database round trips follow; acknowledge first so a slow
    // database never shows the member "This interaction failed".
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    let picks = (poll.votes ?? {})[interaction.user.id] ?? [];
    let added = false;
    let updated = null;
    for (let attempt = 0; attempt < VOTE_ATTEMPTS && !updated; attempt++) {
        const next = (0, communityLogic_1.applyPollVote)(picks, optionIndex, poll.multiselect);
        added = next.added;
        const voteKey = `votes.${interaction.user.id}`;
        updated = await mongo_1.PollModel.findOneAndUpdate({ guildId: interaction.guildId, messageId, ended: false, ...(0, communityLogic_1.pollVoteGuard)(interaction.user.id, picks) }, next.choices.length ? { $set: { [voteKey]: next.choices } } : { $unset: { [voteKey]: "" } }, { returnDocument: "after" }).lean();
        if (updated)
            break;
        const fresh = await mongo_1.PollModel.findOne({ guildId: interaction.guildId, messageId }).select("votes ended").lean();
        if (!fresh || fresh.ended)
            break;
        picks = (fresh.votes ?? {})[interaction.user.id] ?? [];
    }
    if (!updated) {
        const stillOpen = await mongo_1.PollModel.exists({ guildId: interaction.guildId, messageId, ended: false });
        await interaction.editReply({
            content: stillOpen ? "⏳ Too many clicks at once. Please try that vote again." : "🔒 This poll just closed.",
        });
        return;
    }
    const label = `${exports.NUMBER_EMOJIS[optionIndex]} ${poll.options[optionIndex]}`;
    await interaction.editReply({
        content: added
            ? (poll.anonymous ? "✅ Vote recorded. Nobody can see who you voted for." : `✅ Voted for **${label}**.`)
            : `↩️ Removed your vote for **${label}**.`,
    });
    await refreshPollMessage(interaction.guildId, messageId, interaction.message);
}
/** Per-message key shared by vote refreshes and the closing edit. */
function pollEditKey(messageId) {
    return `poll:${messageId}`;
}
/**
 * Re-render the poll message from the latest stored votes. Concurrent votes
 * share one queued refresh, and a closed poll is left to closePoll's final render.
 */
function refreshPollMessage(guildId, messageId, message, load = () => mongo_1.PollModel.findOne({ guildId, messageId }).lean()) {
    return (0, latestOnly_1.runLatest)(pollEditKey(messageId), async () => {
        const latest = await load().catch(() => null);
        if (!latest || latest.ended)
            return;
        await message.edit({ embeds: [renderPollEmbed(latest)] }).catch(() => null);
    });
}
