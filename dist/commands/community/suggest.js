"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.handleSuggestionReviewModal = exports.handleSuggestionReviewButton = exports.applySuggestionReview = exports.suggestionVotesField = exports.buildSuggestionComponents = exports.suggestionChoiceLabel = exports.isSuggestionChannelType = exports.SUGGESTION_CHANNEL_TYPES = void 0;
const discord_js_1 = require("discord.js");
const modal_1 = require("../../utils/modal");
const suggestions_1 = require("../../services/suggestions");
const configuration_1 = require("../../services/configuration");
const logger_1 = require("../../utils/logger");
const suggestionList_1 = require("../shared/suggestionList");
const listPager_1 = require("../../utils/listPager");
const inputChecks_1 = require("../shared/inputChecks");
const embedStyle_1 = require("../../utils/embedStyle");
function jumpRow(guildId, s, label = "Jump to suggestion") {
    if (!s.channelId || !s.messageId)
        return [];
    return [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setLabel(label).setStyle(discord_js_1.ButtonStyle.Link).setURL((0, inputChecks_1.messageLink)(guildId, s.channelId, s.messageId)).setEmoji("🔗"))];
}
const NOT_FOUND = "❌ I couldn't find that suggestion in this server. Pick one from the list as you type, or check the ID on the suggestion's footer.";
const channels_1 = require("../../utils/channels");
const suggestionReview_1 = require("../../services/suggestionReview");
var suggestionReview_2 = require("../../services/suggestionReview");
Object.defineProperty(exports, "SUGGESTION_CHANNEL_TYPES", { enumerable: true, get: function () { return suggestionReview_2.SUGGESTION_CHANNEL_TYPES; } });
Object.defineProperty(exports, "isSuggestionChannelType", { enumerable: true, get: function () { return suggestionReview_2.isSuggestionChannelType; } });
Object.defineProperty(exports, "suggestionChoiceLabel", { enumerable: true, get: function () { return suggestionReview_2.suggestionChoiceLabel; } });
Object.defineProperty(exports, "buildSuggestionComponents", { enumerable: true, get: function () { return suggestionReview_2.buildSuggestionComponents; } });
Object.defineProperty(exports, "suggestionVotesField", { enumerable: true, get: function () { return suggestionReview_2.suggestionVotesField; } });
Object.defineProperty(exports, "applySuggestionReview", { enumerable: true, get: function () { return suggestionReview_2.applySuggestionReview; } });
Object.defineProperty(exports, "handleSuggestionReviewButton", { enumerable: true, get: function () { return suggestionReview_2.handleSuggestionReviewButton; } });
Object.defineProperty(exports, "handleSuggestionReviewModal", { enumerable: true, get: function () { return suggestionReview_2.handleSuggestionReviewModal; } });
exports.command = {
    data: new discord_js_1.SlashCommandBuilder()
        .setName("suggest")
        .setDescription("Submit ideas, browse them, and (staff) approve, deny or consider them.")
        .addSubcommand(sub => sub
        .setName("submit")
        .setDescription("Open a form to submit a new suggestion."))
        .addSubcommand(sub => sub
        .setName("setup")
        .setDescription("Set the channel where suggestions will be posted.")
        .addChannelOption(opt => opt.setName("channel").setDescription("Suggestions channel (text or announcement)").addChannelTypes(...suggestionReview_1.SUGGESTION_CHANNEL_TYPES).setRequired(true)))
        .addSubcommand(sub => sub
        .setName("approve")
        .setDescription("Approve a suggestion.")
        .addStringOption(opt => opt.setName("id").setDescription("Suggestion: pick one, or paste its ID").setRequired(true).setAutocomplete(true).setMaxLength(64))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason or note for the author").setRequired(false).setMaxLength(1000)))
        .addSubcommand(sub => sub
        .setName("deny")
        .setDescription("Deny a suggestion.")
        .addStringOption(opt => opt.setName("id").setDescription("Suggestion: pick one, or paste its ID").setRequired(true).setAutocomplete(true).setMaxLength(64))
        .addStringOption(opt => opt.setName("reason").setDescription("Reason for denial (sent to the author)").setRequired(false).setMaxLength(1000)))
        .addSubcommand(sub => sub
        .setName("consider")
        .setDescription("Mark a suggestion as under consideration.")
        .addStringOption(opt => opt.setName("id").setDescription("Suggestion: pick one, or paste its ID").setRequired(true).setAutocomplete(true).setMaxLength(64))
        .addStringOption(opt => opt.setName("reason").setDescription("Staff note (sent to the author)").setRequired(false).setMaxLength(1000)))
        .addSubcommand(sub => sub
        .setName("info")
        .setDescription("View vote counts, status, and full details for a suggestion.")
        .addStringOption(opt => opt.setName("id").setDescription("Suggestion: pick one, or paste its ID").setRequired(true).setAutocomplete(true).setMaxLength(64)))
        .addSubcommand(sub => sub
        .setName("list")
        .setDescription("Browse this server's suggestions, newest first, with votes and links.")
        .addStringOption(opt => opt.setName("status").setDescription("Which ones (default: open = pending or under consideration)").setRequired(false)
        .addChoices({ name: "Open (pending or under consideration)", value: "open" }, { name: "Pending review", value: "pending" }, { name: "Under consideration", value: "considered" }, { name: "Approved", value: "approved" }, { name: "Denied", value: "rejected" }, { name: "All", value: "all" }))),
    guildOnly: true,
    noAutoDefer: true,
    botPermissions: [discord_js_1.PermissionFlagsBits.SendMessages, discord_js_1.PermissionFlagsBits.EmbedLinks],
    /** `id`: open suggestions for approve/deny/consider, any recent one for info. */
    autocomplete: async (interaction) => {
        const focused = interaction.options.getFocused(true);
        if (focused.name !== "id" || !interaction.guildId)
            return interaction.respond([]);
        const sub = interaction.options.getSubcommand(false);
        const openOnly = sub === "approve" || sub === "deny" || sub === "consider";
        // Review choices only for people who can review; info lists anyone's.
        if (openOnly && !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild))
            return interaction.respond([]);
        const rows = await (0, suggestions_1.listSuggestionsForPicker)(interaction.guildId, openOnly, String(focused.value ?? "")).catch(() => []);
        await interaction.respond(rows.map(r => ({ name: (0, suggestionReview_1.suggestionChoiceLabel)(r), value: r.id })));
    },
    execute: async (interaction) => {
        const sub = interaction.options.getSubcommand();
        const guildId = interaction.guildId;
        // Setup
        if (sub === "setup") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                return interaction.reply({ content: "❌ You need **Manage Server** permission to set up suggestions.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const channel = interaction.options.getChannel("channel", true);
            // Older clients (and API callers) can still send any channel type; the
            // option filter alone is not enforcement.
            if (!(0, suggestionReview_1.isSuggestionChannelType)(channel.type)) {
                return interaction.reply({ content: "❌ Suggestions need a **text** or **announcement** channel. Voice channels, categories, forums and threads can't hold the suggestion posts.", flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const resolved = interaction.guild.channels.cache.get(channel.id) ?? channel;
            if ((0, channels_1.isObfuscatedChannel)(resolved)) {
                return interaction.reply({ content: `❌ ${(0, channels_1.hiddenChannelMessage)(channel.id)}`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
            const me = interaction.guild.members.me;
            const perms = me && "permissionsFor" in resolved && typeof resolved.permissionsFor === "function" ? resolved.permissionsFor(me) : null;
            const missing = perms
                ? [["ViewChannel", "View Channel"], ["SendMessages", "Send Messages"], ["EmbedLinks", "Embed Links"]].filter(([flag]) => !perms.has(discord_js_1.PermissionFlagsBits[flag])).map(([, label]) => label)
                : [];
            if (missing.length) {
                return interaction.reply({ content: `❌ I need **${missing.join("**, **")}** in <#${channel.id}> before suggestions can be posted there.`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
            await (0, configuration_1.updateGuildConfig)(guildId, { suggestionsChannelId: channel.id });
            return interaction.reply({
                embeds: [
                    new discord_js_1.EmbedBuilder()
                        .setColor(0x57F287)
                        .setTitle("✅ Suggestions Configured")
                        .setDescription(`Suggestions will now be posted to <#${channel.id}>.`)
                        .setTimestamp(),
                ],
                flags: discord_js_1.MessageFlags.Ephemeral,
            });
        }
        // Submit (modal)
        if (sub === "submit") {
            const config = await (0, configuration_1.getGuildConfig)(guildId);
            if (!config.suggestionsChannelId) {
                return interaction.reply({
                    content: "❌ Suggestions are not set up in this server. An admin must run `/suggest setup` first.",
                    flags: discord_js_1.MessageFlags.Ephemeral,
                });
            }
            const modal = new discord_js_1.ModalBuilder()
                .setCustomId((0, modal_1.scopedModalId)("suggest_submit_modal", interaction.id))
                .setTitle("Submit a Suggestion");
            const titleInput = new discord_js_1.TextInputBuilder()
                .setCustomId("suggest_title")
                .setLabel("Title (short summary)")
                .setStyle(discord_js_1.TextInputStyle.Short)
                .setMaxLength(100)
                .setRequired(true)
                .setPlaceholder("e.g. Add a #resources channel");
            const detailInput = new discord_js_1.TextInputBuilder()
                .setCustomId("suggest_detail")
                .setLabel("Details (explain your idea)")
                .setStyle(discord_js_1.TextInputStyle.Paragraph)
                .setMaxLength(1000)
                .setRequired(true)
                .setPlaceholder("Describe your suggestion in more detail…");
            modal.addComponents(new discord_js_1.ActionRowBuilder().addComponents(titleInput), new discord_js_1.ActionRowBuilder().addComponents(detailInput));
            await interaction.showModal(modal);
            const modalResponse = await interaction.awaitModalSubmit({
                time: 300_000,
                filter: (m) => m.user.id === interaction.user.id && m.customId === (0, modal_1.scopedModalId)("suggest_submit_modal", interaction.id),
            }).catch(() => null);
            if (!modalResponse)
                return;
            await modalResponse.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            try {
                const channel = await interaction.guild.channels.fetch(config.suggestionsChannelId).catch(() => null);
                if ((0, channels_1.isObfuscatedChannel)(channel) || (0, channels_1.isObfuscatedChannel)(interaction.guild.channels.cache.get(config.suggestionsChannelId))) {
                    await modalResponse.editReply(`❌ The suggestions channel is set, but ${(0, channels_1.hiddenChannelMessage)(config.suggestionsChannelId)}`);
                    return;
                }
                if (!channel || !(0, suggestionReview_1.isSuggestionChannelType)(channel.type) || !(0, channels_1.isSendableChannel)(channel)) {
                    await modalResponse.editReply("❌ The suggestions channel is missing or isn't a text channel any more. Ask an admin to run `/suggest setup` again.");
                    return;
                }
                const title = modalResponse.fields.getTextInputValue("suggest_title").trim();
                const detail = modalResponse.fields.getTextInputValue("suggest_detail").trim();
                if (!title || !detail) {
                    await modalResponse.editReply("❌ Give your suggestion a title and some details (not just spaces), then try `/suggest submit` again.");
                    return;
                }
                const content = `**${title}**\n\n${detail}`;
                const suggestion = await (0, suggestions_1.createSuggestion)(guildId, interaction.user.id, content);
                const embed = new discord_js_1.EmbedBuilder()
                    .setColor(suggestionReview_1.STATUS_COLORS.pending)
                    .setAuthor({ name: `${interaction.user.tag} suggests:`, iconURL: interaction.user.displayAvatarURL() })
                    .setTitle(title)
                    .setDescription(detail)
                    .addFields({ name: "📊 Status", value: suggestionReview_1.STATUS_LABELS.pending, inline: true }, { name: "🗳️ Votes", value: "👍 **0**  ·  👎 **0**", inline: true })
                    .setFooter({ text: `ID: ${suggestion.id} · Submit your vote below!` })
                    .setTimestamp();
                const msg = await channel.send({ embeds: [embed], components: (0, suggestionReview_1.buildSuggestionComponents)(suggestion) }).catch(async (err) => {
                    // Don't leave a suggestion nobody can see or vote on.
                    await (0, suggestions_1.deleteSuggestion)(guildId, suggestion.id).catch(() => null);
                    throw err;
                });
                await (0, suggestions_1.updateSuggestion)(guildId, suggestion.id, { messageId: msg.id, channelId: channel.id });
                await modalResponse.editReply({
                    embeds: [
                        new discord_js_1.EmbedBuilder()
                            .setColor(0x57F287)
                            .setTitle("✅ Suggestion Submitted")
                            .setDescription(`Your suggestion has been posted in <#${channel.id}>.`)
                            .addFields({ name: "🆔 ID", value: `\`${suggestion.id}\``, inline: true })
                            .setTimestamp(),
                    ],
                    components: jumpRow(guildId, { channelId: channel.id, messageId: msg.id }, "Jump to your suggestion"),
                });
            }
            catch (err) {
                logger_1.logger.error(`Failed to submit suggestion for guild ${guildId}`, err);
                await modalResponse.editReply("❌ Failed to post your suggestion. Please try again.");
            }
            return;
        }
        // Approve / deny / consider
        if (sub === "approve" || sub === "deny" || sub === "consider") {
            if (!interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
                return interaction.reply({ content: `❌ You need **Manage Server** to ${sub} suggestions.`, flags: discord_js_1.MessageFlags.Ephemeral });
            }
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const id = interaction.options.getString("id", true);
            const reason = interaction.options.getString("reason")?.trim() || null;
            const result = await (0, suggestionReview_1.applySuggestionReview)(interaction.client, interaction.guild, id, sub, interaction.user, reason);
            if (!result.ok) {
                await interaction.editReply(`❌ ${result.error}`);
                return;
            }
            const label = result.suggestion.status.charAt(0).toUpperCase() + result.suggestion.status.slice(1);
            await interaction.editReply({
                embeds: [
                    new discord_js_1.EmbedBuilder()
                        .setColor(result.color)
                        .setTitle(`Suggestion ${label}`)
                        .addFields({ name: "🆔 ID", value: `\`${id}\``, inline: true }, { name: "📊 New Status", value: result.statusText, inline: true }, { name: "📋 Staff Note", value: reason ?? "No reason provided.", inline: false })
                        .setFooter((0, embedStyle_1.footer)("The author was sent a DM (if their DMs are open)."))
                        .setTimestamp(),
                ],
                components: jumpRow(interaction.guildId, result.suggestion),
            });
            return;
        }
        // Info
        if (sub === "info") {
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const id = interaction.options.getString("id", true);
            const suggestion = await (0, suggestions_1.getSuggestion)(guildId, id);
            if (!suggestion) {
                await interaction.editReply(NOT_FOUND);
                return;
            }
            const totalVotes = suggestion.upvotes.length + suggestion.downvotes.length;
            const approvalPct = totalVotes > 0 ? Math.round((suggestion.upvotes.length / totalVotes) * 100) : 0;
            const barFilled = Math.round(approvalPct / 10);
            const voteBar = `👍 ${"█".repeat(barFilled)}${"░".repeat(10 - barFilled)} 👎`;
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(suggestionReview_1.STATUS_COLORS[suggestion.status] ?? 0x5865F2)
                .setTitle("💡 Suggestion Details")
                .setDescription(suggestion.content)
                .addFields({ name: "🆔 ID", value: `\`${suggestion.id}\``, inline: true }, { name: "📊 Status", value: suggestionReview_1.STATUS_LABELS[suggestion.status] ?? suggestion.status, inline: true }, { name: "👤 Author", value: `<@${suggestion.authorId}>`, inline: true }, { name: "👍 Upvotes", value: `**${suggestion.upvotes.length}**`, inline: true }, { name: "👎 Downvotes", value: `**${suggestion.downvotes.length}**`, inline: true }, { name: "📈 Approval", value: `**${approvalPct}%** (${totalVotes} vote${totalVotes !== 1 ? "s" : ""})`, inline: true }, { name: "🗳️ Vote Bar", value: `\`${voteBar}\` **${approvalPct}%**`, inline: false }, {
                name: "📌 Message",
                value: suggestion.channelId && suggestion.messageId
                    ? `[Jump to suggestion](https://discord.com/channels/${guildId}/${suggestion.channelId}/${suggestion.messageId})`
                    : "Not linked",
                inline: false,
            })
                .setFooter((0, embedStyle_1.footer)(suggestion.reviewReason ? `Staff note: ${suggestion.reviewReason.slice(0, 200)} · Submitted` : "Submitted"))
                .setTimestamp(new Date(suggestion.createdAt));
            await interaction.editReply({ embeds: [embed], components: jumpRow(guildId, suggestion), allowedMentions: { parse: [] } });
            return;
        }
        // List
        if (sub === "list") {
            await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
            const status = interaction.options.getString("status");
            const rows = await (0, suggestionList_1.findSuggestions)(guildId, status);
            await (0, listPager_1.replyPagedList)(interaction, {
                title: `💡 Suggestions (${rows.length}${rows.length >= 100 ? "+" : ""})`,
                lines: rows.map(r => (0, suggestionList_1.suggestionListLine)(r, guildId)),
                empty: "No suggestions match. Submit one with `/suggest submit`.",
                perPage: 6,
                note: "Newest first · /suggest info for the details",
                ephemeral: true,
            });
        }
    },
};
exports.default = exports.command;
