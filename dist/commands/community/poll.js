"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.POLL_CUSTOM_MAX_SECONDS = exports.POLL_CUSTOM_MIN_SECONDS = void 0;
exports.pollDuration = pollDuration;
exports.pollOptionsProblem = pollOptionsProblem;
const deletedMessages_1 = require("../../services/deletedMessages");
const discord_js_1 = require("discord.js");
const channels_1 = require("../../utils/channels");
const polls_1 = require("../../services/polls");
const logger_1 = require("../../utils/logger");
const inputChecks_1 = require("../shared/inputChecks");
const duration_1 = require("../../utils/duration");
exports.POLL_CUSTOM_MIN_SECONDS = 60;
exports.POLL_CUSTOM_MAX_SECONDS = 30 * 86_400;
/**
 * How long the poll runs, in seconds (0 = until ended by hand). A custom
 * length ("90m", "2d 12h") wins over the preset; the preset defaults to 1 hour.
 */
function pollDuration(preset, custom) {
    const typed = custom?.trim();
    if (typed) {
        const seconds = (0, duration_1.parseFriendlyDuration)(typed);
        if (seconds === null)
            return { ok: false, error: `\`${typed.slice(0, 40)}\` isn't a length I understand. Try 90m, 6h or 2d 12h.` };
        if (seconds < exports.POLL_CUSTOM_MIN_SECONDS || seconds > exports.POLL_CUSTOM_MAX_SECONDS) {
            return { ok: false, error: `A poll can run from 1 minute to 30 days; ${(0, duration_1.formatDurationLong)(seconds)} is outside that.` };
        }
        return { ok: true, seconds };
    }
    const n = Number.parseInt(preset ?? "3600", 10);
    return { ok: true, seconds: Number.isSafeInteger(n) && n >= 0 ? n : 3600 };
}
/** Options as typed (option1…option10) → the poll's options, or why they can't make a poll. Pure. */
function pollOptionsProblem(raw) {
    const options = raw.map(o => (o ?? "").trim()).filter(Boolean);
    if (options.length < 2)
        return { ok: false, error: "A poll needs at least two options with some text in them." };
    const seen = new Set();
    for (const o of options) {
        const key = o.toLowerCase();
        if (seen.has(key))
            return { ok: false, error: `Poll options must be distinct: \`${o.slice(0, 80)}\` is listed twice.` };
        seen.add(key);
    }
    return { ok: true, options };
}
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("poll")
        .setDescription("Post a poll with 2–10 options and live results; timed polls close on their own and post results.")
        .addStringOption(opt => opt.setName("question").setDescription("The poll question").setRequired(true).setMaxLength(300))
        .addStringOption(opt => opt.setName("option1").setDescription("Option 1").setRequired(true).setMaxLength(80))
        .addStringOption(opt => opt.setName("option2").setDescription("Option 2").setRequired(true).setMaxLength(80))
        .addStringOption(opt => opt
        .setName("duration")
        .setDescription("Poll duration")
        .setRequired(false)
        .addChoices({ name: "10 Minutes", value: "600" }, { name: "30 Minutes", value: "1800" }, { name: "1 Hour", value: "3600" }, { name: "4 Hours", value: "14400" }, { name: "8 Hours", value: "28800" }, { name: "24 Hours (1 Day)", value: "86400" }, { name: "3 Days", value: "259200" }, { name: "7 Days (1 Week)", value: "604800" }, { name: "No Limit", value: "0" }))
        .addStringOption(opt => opt.setName("option3").setDescription("Option 3").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option4").setDescription("Option 4").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option5").setDescription("Option 5").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option6").setDescription("Option 6").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option7").setDescription("Option 7").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option8").setDescription("Option 8").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option9").setDescription("Option 9").setRequired(false).setMaxLength(80))
        .addStringOption(opt => opt.setName("option10").setDescription("Option 10").setRequired(false).setMaxLength(80))
        .addBooleanOption(opt => opt.setName("anonymous").setDescription("Hide who voted for what, including in the results (default: false)").setRequired(false))
        .addBooleanOption(opt => opt.setName("multiselect").setDescription("Allow users to vote for multiple options (default: false)").setRequired(false))
        .addStringOption(opt => opt.setName("image_url").setDescription("Optional image link (https://…) shown on the poll").setMaxLength(512).setRequired(false))
        .addStringOption(opt => opt.setName("custom_duration").setDescription("Any length instead of a preset, e.g. 90m or 2d 12h (1 minute to 30 days)").setMaxLength(64).setRequired(false)),
    guildOnly: true,
    botPermissions: [discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks],
    execute: async (interaction) => {
        const question = interaction.options.getString("question", true).trim();
        const length = pollDuration(interaction.options.getString("duration"), interaction.options.getString("custom_duration"));
        if (!length.ok)
            return interaction.reply({ content: `❌ ${length.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const durationSec = length.seconds;
        const multiselect = interaction.options.getBoolean("multiselect") ?? false;
        const anonymous = interaction.options.getBoolean("anonymous") ?? false;
        if (!question) {
            return interaction.reply({ content: "❌ The poll question can't be empty.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // Options that are only spaces used to slip through, leaving a one-option poll.
        const picked = pollOptionsProblem(Array.from({ length: 10 }, (_, i) => interaction.options.getString(`option${i + 1}`)));
        if (!picked.ok)
            return interaction.reply({ content: `❌ ${picked.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const options = picked.options;
        const image = (0, inputChecks_1.checkLink)(interaction.options.getString("image_url"), "image link");
        if (!image.ok)
            return interaction.reply({ content: `❌ ${image.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
        const imageUrl = image.value;
        const channel = interaction.channel;
        if (!channel || !(0, channels_1.isSendableChannel)(channel)) {
            return interaction.reply({ content: "❌ I can't post a poll in this channel.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
        // Fixed once at creation, so the published deadline never drifts.
        const endsAt = durationSec > 0 ? new Date(Date.now() + durationSec * 1000) : null;
        const draft = {
            guildId: interaction.guildId,
            creatorId: interaction.user.id,
            creatorTag: interaction.user.tag,
            question,
            options,
            multiselect,
            anonymous,
            imageUrl,
            endsAt,
            votes: {},
            ended: false,
        };
        let message = null;
        try {
            message = await channel.send({
                embeds: [(0, polls_1.renderPollEmbed)(draft)],
                components: (0, polls_1.renderPollComponents)(options.length, options),
            });
            await (0, polls_1.registerPoll)(interaction.client, { ...draft, channelId: message.channelId, messageId: message.id });
            await interaction.editReply({
                content: endsAt
                    ? `✅ Poll posted. It closes <t:${Math.floor(endsAt.getTime() / 1000)}:R> and the results will be posted automatically.`
                    : "✅ Poll posted. Press **End Poll** when you want to close it and post the results.",
                components: [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel("Jump to poll").setStyle(discord_js_1.ButtonStyle.Link).setURL(message.url).setEmoji("🔗"))],
            });
        }
        catch (err) {
            logger_1.logger.error(`Failed to create poll in guild ${interaction.guildId}`, err);
            // Don't leave a poll with dead buttons behind if it couldn't be saved.
            if (message)
                (0, deletedMessages_1.markMessageDeletedByBot)(message.id);
            await message?.delete().catch(() => null);
            await interaction.editReply("❌ Failed to post the poll. Check that I can send messages and embeds here.");
        }
    },
};
exports.default = exports.command;
