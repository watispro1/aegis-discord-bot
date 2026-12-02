"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.REMIND_MODAL_WAIT_MS = void 0;
exports.remindAboutMessage = remindAboutMessage;
/**
 * "Remind Me About This" (right-click a message → Apps): asks when, with an
 * optional note, then sets a /remindme reminder whose DM links back to the
 * message. Same limits and storage as /remindme set.
 */
const discord_js_1 = require("discord.js");
const personalReminders_1 = require("../../../services/personalReminders");
const duration_1 = require("../../../utils/duration");
const modal_1 = require("../../../utils/modal");
const logger_1 = require("../../../utils/logger");
exports.REMIND_MODAL_WAIT_MS = 300_000;
async function remindAboutMessage(interaction) {
    const message = interaction.targetMessage;
    const modalId = (0, modal_1.scopedModalId)("remindmsg", interaction.id);
    const modal = new discord_js_1.ModalBuilder()
        .setCustomId(modalId)
        .setTitle("Remind me about this message")
        .addComponents(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("when").setLabel("When? (e.g. 30m, 2h, 1d 12h, 1 week)").setStyle(discord_js_1.TextInputStyle.Short)
        .setRequired(true).setMaxLength(40).setValue("1h")), new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.TextInputBuilder().setCustomId("note").setLabel("Note (optional)").setStyle(discord_js_1.TextInputStyle.Paragraph)
        .setRequired(false).setMaxLength(400).setPlaceholder("Leave empty to use the message's first line")));
    await interaction.showModal(modal);
    const submit = await interaction.awaitModalSubmit({
        time: exports.REMIND_MODAL_WAIT_MS,
        filter: (m) => m.user.id === interaction.user.id && m.customId === modalId,
    }).catch(() => null);
    if (!submit)
        return;
    const whenRaw = submit.fields.getTextInputValue("when");
    const durationSec = (0, duration_1.parseFriendlyDuration)(whenRaw) ?? 0;
    const text = (0, personalReminders_1.messageReminderText)(submit.fields.getTextInputValue("note"), {
        content: message.content ?? "",
        authorTag: message.author.tag,
        attachments: message.attachments.size,
    });
    try {
        const result = await (0, personalReminders_1.createPersonalReminder)(interaction.client, {
            userId: interaction.user.id,
            guildId: interaction.guildId,
            guildName: interaction.guild?.name ?? null,
            channelId: interaction.channelId,
            text,
            durationSec,
            inChannel: false,
            jumpUrl: message.url,
        });
        if (!result.ok) {
            await submit.reply({ content: `❌ ${result.error}`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const ts = Math.floor(result.fireAt.getTime() / 1000);
        await submit.reply({
            content: `⏰ I'll DM you about [this message](${message.url}) <t:${ts}:R> (in ${(0, duration_1.formatDurationLong)(durationSec)}).\n-# ${text.replace(/\n/g, " ").slice(0, 200)} · ID \`${result.task.id}\` · see /remindme list`,
            flags: discord_js_1.MessageFlags.Ephemeral,
            allowedMentions: { parse: [] },
        });
    }
    catch (err) {
        logger_1.logger.error(`Failed to save message reminder for user ${interaction.user.id}`, err);
        await submit.reply({ content: "❌ Couldn't save your reminder. Please try again in a moment.", flags: discord_js_1.MessageFlags.Ephemeral }).catch(() => null);
    }
}
