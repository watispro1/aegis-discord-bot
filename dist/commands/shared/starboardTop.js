"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runStarboardTop = runStarboardTop;
/** /starboard top: the most-starred posts in the server, with links, excerpts and top authors. */
const discord_js_1 = require("discord.js");
const starboard_1 = require("../../services/starboard");
const starboardExcerpt_1 = require("../../services/starboardExcerpt");
const starboardTop_1 = require("../../services/starboardTop");
const embedStyle_1 = require("../../utils/embedStyle");
const starboardTopQuery_1 = require("../../services/starboardTopQuery");
async function runStarboardTop(interaction, guildId) {
    const raw = interaction.options.getString("period");
    const period = (0, starboardTop_1.isStarboardTopPeriod)(raw) ? raw : "all";
    const user = interaction.options.getUser("user");
    const share = interaction.options.getBoolean("share") ?? false;
    await interaction.deferReply(share ? {} : { flags: discord_js_1.MessageFlags.Ephemeral });
    const query = { period, authorId: user?.id ?? null, limit: starboardTop_1.STARBOARD_TOP_LIMIT };
    const [config, entries, authors] = await Promise.all([
        (0, starboard_1.getStarboardConfig)(guildId),
        (0, starboardTopQuery_1.findTopStarboardEntries)(guildId, query),
        (0, starboardTopQuery_1.findTopStarboardAuthors)(guildId, query, user ? 1 : undefined),
    ]);
    if (!entries.length) {
        const who = user ? ` by <@${user.id}>` : "";
        await interaction.editReply({
            content: period === "all"
                ? `${config.emoji} No starred posts${who} yet.`
                : `${config.emoji} No starred posts${who} in the ${starboardTop_1.PERIOD_LABELS[period]}. Try \`period: All time\`.`,
            allowedMentions: { parse: [] },
        });
        return;
    }
    if (interaction.guild)
        await (0, starboardTopQuery_1.fillMissingExcerpts)(guildId, entries, (0, starboardExcerpt_1.discordExcerptFetcher)(interaction.guild));
    const lines = entries.map((e, i) => (0, starboardTop_1.formatTopLine)(e, i + 1, { guildId, emoji: config.emoji, starboardChannelId: config.channelId }));
    const authorsLine = user
        ? (authors[0] ? `**Total:** ${authors[0].stars} ${config.emoji} across ${authors[0].posts} post${authors[0].posts === 1 ? "" : "s"}` : null)
        : (0, starboardTop_1.formatTopAuthors)(authors, config.emoji);
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(0xffd700)
        .setTitle(`${config.emoji} ${(0, starboardTop_1.topTitle)(period, Boolean(user))}`)
        .setDescription((0, starboardTop_1.formatTopDescription)(lines, authorsLine))
        .setFooter((0, embedStyle_1.footer)(`${user ? `${user.username} · top ${entries.length}` : `Top ${entries.length} by star count`} · ${starboardTop_1.PERIOD_LABELS[period]}`));
    await interaction.editReply({ embeds: [embed], allowedMentions: { parse: [] } });
}
