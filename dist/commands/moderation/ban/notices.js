"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.banNoticeEmbed = banNoticeEmbed;
exports.sendBanNotice = sendBanNotice;
exports.issueAppealCode = issueAppealCode;
exports.appealFieldText = appealFieldText;
/**
 * The DMs /ban sends: the ban notice (now with the length and end time for a
 * temporary ban, which the member was never told) and the appeal code.
 * Split from ban.ts to keep it under the 400-line limit.
 */
const embedStyle_1 = require("../../../utils/embedStyle");
const discord_js_1 = require("discord.js");
const mongo_1 = require("../../../database/mongo");
const logger_1 = require("../../../utils/logger");
const softFail_1 = require("../../../utils/softFail");
const appeal_1 = require("../appeal");
/** The ban notice embed. `endsAtMs` is set for a temporary ban. Pure. */
function banNoticeEmbed(guildName, reason, temp) {
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(embedStyle_1.COLORS.danger)
        .setTitle(`🔨 You have been banned from **${guildName}**`)
        .addFields({ name: "📝 Reason", value: reason })
        .setFooter((0, embedStyle_1.noticeFooter)())
        .setTimestamp();
    if (temp) {
        embed.addFields({ name: "⏳ Length", value: temp.label, inline: true }, { name: "🔓 Ends", value: `<t:${Math.floor(temp.endsAtMs / 1000)}:F> (<t:${Math.floor(temp.endsAtMs / 1000)}:R>)`, inline: true });
    }
    return embed;
}
/** DM the ban notice; the sent message (so it can be withdrawn if the ban fails), or null when DMs are closed. */
async function sendBanNotice(target, embed) {
    return target.send({ embeds: [embed] }).catch((0, softFail_1.softFail)(`Ban notice DM to ${target.id}`, "debug"));
}
/**
 * Create the appeal record and, unless silent, DM the code with instructions.
 * Never throws: returns an empty code when the record could not be saved.
 */
async function issueAppealCode(input) {
    const { guild, target, reason } = input;
    try {
        const appealCode = (0, appeal_1.generateAppealCode)();
        await mongo_1.BanAppealModel.create({ appealCode, guildId: guild.id, userId: target.id, moderatorId: input.moderatorId, banReason: reason });
        if (input.silent)
            return { appealCode, appealDelivered: false };
        const appealEmbed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.warn)
            .setTitle("📋 You Have Been Banned — Appeal Information")
            .setDescription(`You were banned from **${guild.name}**.\n\n` +
            `If you believe this was a mistake, you may submit a ban appeal.\n` +
            `**Your appeal code is: \`${appealCode}\`**\n\n` +
            `To submit your appeal:\n` +
            `1. Join a server where **Aegis** is present\n` +
            `2. Use the command: \`/appeal submit code:${appealCode}\`\n` +
            `3. Staff will review your appeal and DM you the decision.`)
            .addFields({ name: "📝 Ban Reason", value: reason, inline: false }, { name: "🆔 Appeal Code", value: `\`${appealCode}\``, inline: true }, { name: "📅 Banned On", value: `<t:${Math.floor(Date.now() / 1000)}:F>`, inline: true })
            .setFooter({ text: `Aegis Ban Appeal System • ${guild.name}` })
            .setTimestamp();
        const appealDelivered = (await target.send({ embeds: [appealEmbed] }).catch((0, softFail_1.softFail)(`Appeal code DM to ${target.id}`, "debug"))) !== null;
        return { appealCode, appealDelivered };
    }
    catch (err) {
        logger_1.logger.warn(`Failed to create/send appeal for ban of ${target.id} in ${guild.id}:`, err);
        return { appealCode: "", appealDelivered: false };
    }
}
/** The Appeal Code field on the moderator's result embed. Pure. */
function appealFieldText(appealCode, silent, delivered) {
    if (silent)
        return `\`${appealCode}\` — not sent (silent); share it if you want them to appeal`;
    return delivered
        ? `\`${appealCode}\` — DM sent with instructions`
        : `\`${appealCode}\` — the DM didn't go through; share it if you want them to appeal`;
}
