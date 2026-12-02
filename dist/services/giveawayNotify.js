"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.winnerDmEmbed = winnerDmEmbed;
exports.notifyWinners = notifyWinners;
/**
 * Winner DMs for giveaways. Sent whether or not the giveaway's channel can
 * still be reached: a deleted or hidden channel used to skip the DMs, so
 * winners never heard they had won.
 */
const discord_js_1 = require("discord.js");
const logger_1 = require("../utils/logger");
const safeText_1 = require("../utils/safeText");
function winnerDmEmbed(g, kind, guildName) {
    const where = guildName ? `in **${(0, safeText_1.truncate)(guildName, 100)}**` : "in a server you're in";
    const jump = `https://discord.com/channels/${g.guildId}/${g.channelId}/${g.messageId}`;
    return new discord_js_1.EmbedBuilder()
        .setColor(0xF1C40F)
        .setTitle(kind === "won" ? "🎉 You won a giveaway!" : "🎉 You were drawn in a giveaway reroll!")
        .setDescription(`You were picked as a winner ${where}. [Jump to the giveaway](${jump})`)
        .addFields({ name: "🏆 Prize", value: (0, safeText_1.truncate)(g.prize, 1024) }, ...(g.hostId ? [{ name: "👤 Host", value: `<@${g.hostId}> (contact them to claim your prize)` }] : []))
        .setTimestamp();
}
/** DM every winner. Returns how many DMs were delivered (closed DMs are skipped quietly). */
async function notifyWinners(client, g, winners, kind) {
    const guildName = client.guilds.cache.get(g.guildId)?.name ?? null;
    const embed = winnerDmEmbed(g, kind, guildName);
    let delivered = 0;
    for (const winnerId of winners) {
        const user = client.users.cache.get(winnerId) ?? await client.users.fetch(winnerId).catch(() => null);
        if (!user)
            continue;
        const sent = await user.send({ embeds: [embed] }).then(() => true, () => false);
        if (sent)
            delivered++;
    }
    if (winners.length && delivered < winners.length) {
        logger_1.logger.debug(`Giveaway ${g.messageId}: ${winners.length - delivered} winner DM(s) not delivered (DMs closed or user gone).`);
    }
    return delivered;
}
