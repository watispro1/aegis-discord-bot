"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.communityRoutes = void 0;
/**
 * Giveaway, poll and suggestion buttons, and the suggestion review modal.
 *
 * customIds (unchanged, old messages depend on them):
 *   giveaway_enter | giveaway_entrants | giveaway_reroll
 *   poll_vote_<n> | poll_end | poll_results
 *   suggest_<up|down|info|approve|deny|consider>_<suggestionId>
 *   suggestreview_<approve|deny|consider>_<suggestionId>   (modal)
 */
const discord_js_1 = require("discord.js");
const giveaway_1 = require("../../commands/community/giveaway");
const latestOnly_1 = require("../../utils/latestOnly");
const suggest_1 = require("../../commands/community/suggest");
const polls_1 = require("../../services/polls");
const suggestions_1 = require("../../services/suggestions");
async function handleSuggestionButton(interaction) {
    const parts = interaction.customId.split("_");
    const action = parts[1];
    const id = parts.slice(2).join("_");
    if (!id || !interaction.guildId)
        return;
    if (action === "approve" || action === "deny" || action === "consider") {
        await (0, suggest_1.handleSuggestionReviewButton)(interaction, action, id);
        return;
    }
    if (action === "info") {
        const suggestion = await (0, suggestions_1.getSuggestion)(interaction.guildId, id);
        if (!suggestion) {
            await interaction.reply({ content: "❌ This suggestion no longer exists.", flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
            return;
        }
        await interaction.reply({
            content: `**Suggestion details**\nStatus: **${suggestion.status}**\n👍 ${suggestion.upvotes.length} · 👎 ${suggestion.downvotes.length}${suggestion.reviewReason ? `\nStaff note: ${suggestion.reviewReason}` : ""}\n\n${suggestion.content}`.slice(0, 2000),
            flags: discord_js_1.MessageFlags.Ephemeral,
        }).catch(() => null);
        return;
    }
    if (action !== "up" && action !== "down")
        return;
    await interaction.deferUpdate().catch(() => null);
    const guildId = interaction.guildId;
    const suggestion = await (0, suggestions_1.voteOnSuggestion)(guildId, id, interaction.user.id, action);
    if (!suggestion)
        return;
    // Re-read inside a per-message queue so the last edit always shows the
    // newest counts, and a vote edit never brings back the vote buttons on a
    // suggestion a moderator reviewed meanwhile.
    const msg = interaction.message;
    await (0, latestOnly_1.runLatest)(`suggestion:${msg.id}`, async () => {
        const latest = await (0, suggestions_1.getSuggestion)(guildId, id).catch(() => null);
        if (!latest || !OPEN_STATUSES.has(latest.status))
            return;
        // The clicked message's embed may predate a "considered" review; start from the current one.
        const current = await msg.fetch().catch(() => msg);
        const oldEmbed = current.embeds[0];
        if (!oldEmbed)
            return;
        const newEmbed = discord_js_1.EmbedBuilder.from(oldEmbed).spliceFields(1, 1, (0, suggest_1.suggestionVotesField)(latest));
        await current.edit({ embeds: [newEmbed], components: (0, suggest_1.buildSuggestionComponents)(latest) }).catch(() => null);
    });
}
/** Statuses that still take votes (matches voteOnSuggestion's filter). */
const OPEN_STATUSES = new Set(["pending", "considered"]);
exports.communityRoutes = [
    {
        name: "giveaway",
        match: /^giveaway_(?:enter|entrants|reroll)$/,
        async handle(interaction) {
            if (!interaction.isButton())
                return;
            await (0, giveaway_1.handleGiveawayButton)(interaction);
        },
    },
    {
        name: "poll",
        match: /^poll_(?:vote_\d+|end|results)$/,
        async handle(interaction) {
            if (!interaction.isButton())
                return;
            await (0, polls_1.handlePollButton)(interaction);
        },
    },
    {
        name: "suggestion",
        match: /^suggest_/,
        async handle(interaction) {
            if (!interaction.isButton())
                return;
            await handleSuggestionButton(interaction);
        },
    },
    {
        // Optional-reason modal opened by the Approve / Deny / Consider buttons.
        name: "suggestion-review",
        match: /^suggestreview_(?:approve|deny|consider)_/,
        async handle(interaction) {
            if (!interaction.isModalSubmit())
                return;
            await (0, suggest_1.handleSuggestionReviewModal)(interaction);
        },
    },
];
