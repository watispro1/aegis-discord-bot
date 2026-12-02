"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CONFIRMATION_TIMEOUT_MS = void 0;
exports.confirmationIds = confirmationIds;
exports.confirmationRow = confirmationRow;
exports.isConfirmationClick = isConfirmationClick;
exports.requestConfirmation = requestConfirmation;
const discord_js_1 = require("discord.js");
/** How long a destructive-action prompt waits before giving up. */
exports.CONFIRMATION_TIMEOUT_MS = 30_000;
/** Button custom IDs scoped to one interaction so two prompts never cross. */
function confirmationIds(interactionId) {
    return { yes: `confirm_yes_${interactionId}`, no: `confirm_no_${interactionId}` };
}
/** The Confirm / Cancel row. The confirm button is red because the action cannot be undone. */
function confirmationRow(ids, confirmLabel = "Confirm") {
    return new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(ids.yes).setLabel(confirmLabel.slice(0, 80)).setStyle(discord_js_1.ButtonStyle.Danger), new discord_js_1.ButtonBuilder().setCustomId(ids.no).setLabel("Cancel").setStyle(discord_js_1.ButtonStyle.Secondary));
}
/** True when a button press belongs to this prompt and comes from the person who ran the command. */
function isConfirmationClick(ids, invokerId, click) {
    return (click.customId === ids.yes || click.customId === ids.no) && click.user.id === invokerId;
}
/**
 * Ask the invoker to confirm a destructive action with Confirm / Cancel buttons.
 *
 * Works whether or not the interaction was already deferred: a fresh
 * interaction gets an ephemeral prompt, a deferred one has its reply edited.
 * Listens on the prompt message itself, so it does not depend on the channel
 * being cached or visible to Aegis. On Cancel or timeout the prompt is
 * replaced with a short note and nothing is changed; on Confirm the buttons
 * are removed and the caller edits the reply with the outcome.
 */
async function requestConfirmation(interaction, prompt) {
    const p = typeof prompt === "string" ? { content: prompt } : prompt;
    const ids = confirmationIds(interaction.id);
    const payload = {
        content: p.content ?? "",
        embeds: p.embeds ?? [],
        components: [confirmationRow(ids, p.confirmLabel)],
    };
    let message;
    if (interaction.deferred || interaction.replied) {
        message = await interaction.editReply(payload).catch(() => null);
    }
    else {
        const response = await interaction
            .reply({ ...payload, flags: discord_js_1.MessageFlags.Ephemeral, withResponse: true })
            .catch(() => null);
        message = response?.resource?.message;
    }
    if (!message)
        return "cancelled";
    let click;
    try {
        click = await message.awaitMessageComponent({
            componentType: discord_js_1.ComponentType.Button,
            time: p.timeoutMs ?? exports.CONFIRMATION_TIMEOUT_MS,
            filter: (i) => isConfirmationClick(ids, interaction.user.id, i),
        });
    }
    catch {
        await interaction
            .editReply({ content: "⏱️ No answer, so nothing was changed.", embeds: [], components: [] })
            .catch(() => null);
        return "timeout";
    }
    await click.deferUpdate().catch(() => null);
    if (click.customId !== ids.yes) {
        await interaction.editReply({ content: "Cancelled. Nothing was changed.", embeds: [], components: [] }).catch(() => null);
        return "cancelled";
    }
    await interaction.editReply({ components: [] }).catch(() => null);
    return "confirmed";
}
