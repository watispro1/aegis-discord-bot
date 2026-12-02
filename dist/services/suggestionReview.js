"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.STATUS_LABELS = exports.STATUS_COLORS = exports.SUGGESTION_CHANNEL_TYPES = void 0;
exports.isSuggestionChannelType = isSuggestionChannelType;
exports.suggestionChoiceLabel = suggestionChoiceLabel;
exports.buildSuggestionComponents = buildSuggestionComponents;
exports.suggestionVotesField = suggestionVotesField;
exports.applySuggestionReview = applySuggestionReview;
exports.handleSuggestionReviewButton = handleSuggestionReviewButton;
exports.handleSuggestionReviewModal = handleSuggestionReviewModal;
/** Suggestion posts: buttons, vote field and the approve/deny/consider review flow shared by /suggest and its buttons. */
const discord_js_1 = require("discord.js");
const suggestions_1 = require("./suggestions");
const communityLogic_1 = require("./communityLogic");
const channels_1 = require("../utils/channels");
const safeText_1 = require("../utils/safeText");
const softFail_1 = require("../utils/softFail");
/** Channel types that can hold suggestion posts. */
exports.SUGGESTION_CHANNEL_TYPES = [discord_js_1.ChannelType.GuildText, discord_js_1.ChannelType.GuildAnnouncement];
function isSuggestionChannelType(type) {
    return exports.SUGGESTION_CHANNEL_TYPES.includes(type);
}
/** Autocomplete label for a suggestion: its title line, status and short ID. */
function suggestionChoiceLabel(s) {
    const title = s.content.split("\n")[0].replace(/\*\*/g, "").trim() || "Untitled";
    return (0, safeText_1.truncate)(`${title} · ${s.status} · ${s.id.slice(0, 8)}`, 100);
}
exports.STATUS_COLORS = {
    pending: 0x5865F2,
    approved: 0x2ECC71,
    rejected: 0xE74C3C,
    considered: 0xF1C40F,
};
exports.STATUS_LABELS = {
    pending: "⏳ Pending Review",
    approved: "✅ Approved",
    rejected: "❌ Rejected",
    considered: "🟡 Under Consideration",
};
// Shared rendering and review logic
const REVIEW_ACTIONS = ["approve", "deny", "consider"];
function isReviewAction(value) {
    return REVIEW_ACTIONS.includes(value);
}
/** Vote row plus the moderator review row for a suggestion post. */
function buildSuggestionComponents(s) {
    const open = (0, communityLogic_1.isSuggestionOpen)(s.status);
    const votes = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`suggest_up_${s.id}`).setLabel(`Upvote (${s.upvotes.length})`)
        .setStyle(discord_js_1.ButtonStyle.Success).setEmoji("👍").setDisabled(!open), new discord_js_1.ButtonBuilder().setCustomId(`suggest_down_${s.id}`).setLabel(`Downvote (${s.downvotes.length})`)
        .setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("👎").setDisabled(!open), new discord_js_1.ButtonBuilder().setCustomId(`suggest_info_${s.id}`).setLabel("Details")
        .setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("ℹ️"));
    const review = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`suggest_approve_${s.id}`).setLabel("Approve")
        .setStyle(discord_js_1.ButtonStyle.Success).setEmoji("✅").setDisabled(!open), new discord_js_1.ButtonBuilder().setCustomId(`suggest_deny_${s.id}`).setLabel("Deny")
        .setStyle(discord_js_1.ButtonStyle.Danger).setEmoji("❌").setDisabled(!open), new discord_js_1.ButtonBuilder().setCustomId(`suggest_consider_${s.id}`).setLabel("Consider")
        .setStyle(discord_js_1.ButtonStyle.Secondary).setEmoji("🟡").setDisabled(!open || s.status === "considered"));
    return [votes, review];
}
function suggestionVotesField(s) {
    return { name: "🗳️ Votes", value: `👍 **${s.upvotes.length}**  ·  👎 **${s.downvotes.length}**`, inline: true };
}
/**
 * Apply an approve / deny / consider review: update the record, restyle the
 * suggestion post, and DM the author (DM failures are ignored).
 */
async function applySuggestionReview(client, guild, id, action, moderator, reason) {
    const existing = await (0, suggestions_1.getSuggestion)(guild.id, id);
    if (!existing)
        return { ok: false, error: "Suggestion not found. Double-check the ID." };
    const check = (0, communityLogic_1.reviewTransition)(existing.status, action);
    if (!check.ok) {
        return {
            ok: false,
            error: check.reason === "final"
                ? `This suggestion is already **${existing.status}** and has been finalized.`
                : "This suggestion is already marked as **under consideration**.",
        };
    }
    const suggestion = await (0, suggestions_1.reviewSuggestion)(guild.id, id, check.next, moderator.id, reason);
    if (!suggestion)
        return { ok: false, error: "Another moderator reviewed this suggestion first." };
    const color = exports.STATUS_COLORS[check.next];
    const statusText = check.next === "approved"
        ? `✅ Approved by ${moderator.tag}`
        : check.next === "considered"
            ? `🟡 Under Consideration — ${moderator.tag}`
            : `❌ Denied by ${moderator.tag}`;
    if (suggestion.channelId && suggestion.messageId) {
        const channel = await guild.channels.fetch(suggestion.channelId).catch(() => null);
        if (channel?.isTextBased() && !(0, channels_1.isObfuscatedChannel)(channel)) {
            const msg = await channel.messages.fetch(suggestion.messageId).catch(() => null);
            if (msg && msg.embeds.length > 0) {
                const embed = discord_js_1.EmbedBuilder.from(msg.embeds[0]).setColor(color);
                const fields = (embed.data.fields ?? []).filter(f => f.name !== "📋 Staff Note");
                embed.setFields(fields);
                embed.spliceFields(0, 1, { name: "📊 Status", value: statusText, inline: true });
                embed.spliceFields(1, 1, suggestionVotesField(suggestion));
                if (reason)
                    embed.addFields({ name: "📋 Staff Note", value: reason.slice(0, 1024), inline: false });
                await msg.edit({ embeds: [embed], components: buildSuggestionComponents(suggestion) }).catch(() => null);
            }
        }
    }
    // Let the author know. Closed DMs are common and not an error.
    const author = await client.users.fetch(suggestion.authorId).catch(() => null);
    if (author) {
        const title = suggestion.content.split("\n")[0].replace(/\*\*/g, "").slice(0, 200);
        const dm = new discord_js_1.EmbedBuilder()
            .setColor(color)
            .setTitle(`Your suggestion in ${guild.name} was updated`)
            .setDescription(`**${title}**`)
            .addFields({ name: "📊 Status", value: exports.STATUS_LABELS[check.next], inline: true })
            .setTimestamp();
        if (reason)
            dm.addFields({ name: "📋 Staff Note", value: reason.slice(0, 1024), inline: false });
        if (suggestion.channelId && suggestion.messageId) {
            dm.addFields({ name: "📌 Message", value: `[Jump to suggestion](https://discord.com/channels/${guild.id}/${suggestion.channelId}/${suggestion.messageId})`, inline: false });
        }
        await author.send({ embeds: [dm] }).catch((0, softFail_1.softFail)(`Suggestion review DM to ${author.id}`, "debug"));
    }
    return { ok: true, suggestion, statusText, color };
}
function canReview(interaction) {
    return Boolean(interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild));
}
/** Approve / Deny / Consider buttons: permission check, then an optional-reason modal. */
async function handleSuggestionReviewButton(interaction, action, id) {
    if (!isReviewAction(action) || !interaction.guild)
        return;
    if (!canReview(interaction)) {
        await interaction.reply({ content: "❌ You need **Manage Server** to review suggestions.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    const verb = action === "approve" ? "Approve" : action === "deny" ? "Deny" : "Consider";
    const modal = new discord_js_1.ModalBuilder()
        .setCustomId(`suggestreview_${action}_${id}`)
        .setTitle(`${verb} suggestion`)
        .addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder()
        .setCustomId("reason")
        .setLabel("Reason or note for the author (optional)")
        .setStyle(discord_js_1.TextInputStyle.Paragraph)
        .setMaxLength(1000)
        .setRequired(false)));
    await interaction.showModal(modal);
}
/** Submit handler for the review modal opened by the buttons above. */
async function handleSuggestionReviewModal(interaction) {
    const parts = interaction.customId.split("_");
    const action = parts[1];
    const id = parts.slice(2).join("_");
    if (!action || !id || !isReviewAction(action) || !interaction.guild)
        return;
    if (!canReview(interaction)) {
        await interaction.reply({ content: "❌ You need **Manage Server** to review suggestions.", flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    await interaction.deferReply({ flags: discord_js_1.MessageFlags.Ephemeral });
    const reason = interaction.fields.getTextInputValue("reason").trim() || null;
    const result = await applySuggestionReview(interaction.client, interaction.guild, id, action, interaction.user, reason);
    await interaction.editReply(result.ok ? `Done: ${result.statusText}.` : `❌ ${result.error}`);
}
