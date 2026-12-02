"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.LEADERBOARD_PAGE_SIZE = void 0;
exports.leaderboardLines = leaderboardLines;
exports.pageOfRank = pageOfRank;
exports.viewerRankText = viewerRankText;
exports.sortValue = sortValue;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyPager_1 = require("../../services/economyPager");
const embedStyle_1 = require("../../utils/embedStyle");
const beta_1 = require("./lib/beta");
const economyProfile_1 = require("../../services/economyProfile");
const economyBeta_1 = require("../../services/economyBeta");
exports.LEADERBOARD_PAGE_SIZE = 10;
const MEDALS = ["🥇", "🥈", "🥉"];
/** Leaderboard lines. Mentions render as names but never ping (allowedMentions is empty). */
function leaderboardLines(rows, offset, cfg, viewerId, sort = "total") {
    return rows.map((r, i) => {
        const rank = offset + i + 1;
        const badge = MEDALS[rank - 1] ?? `**${rank}.**`;
        const value = sortValue(r, sort);
        return `${badge} <@${r.userId}> · ${(0, economyLogic_1.formatCoins)(cfg, value)}${r.userId === viewerId ? " ← you" : ""}`;
    });
}
/** The zero-based page a rank falls on. */
function pageOfRank(rank, pageSize = exports.LEADERBOARD_PAGE_SIZE) {
    return Math.max(0, Math.floor((Math.max(1, rank) - 1) / Math.max(1, pageSize)));
}
/** Footer text for the viewer: their rank and the value ranked by, or how to get on the board. */
function viewerRankText(cfg, mine) {
    if (!mine)
        return "You're not ranked yet. Earn coins with /daily or /work";
    const pct = mine.total > 1 ? ` · top ${Math.max(1, Math.ceil((mine.rank / mine.total) * 100))}%` : "";
    return `You: #${mine.rank.toLocaleString("en-US")} of ${mine.total.toLocaleString("en-US")} · ${(0, economyLogic_1.formatCoins)(cfg, mine.value)}${pct}`;
}
/** "1,200 behind #3" for the viewer's footer; null when the row above can't be read. */
async function placeAbove(guildId, mine, sort) {
    const above = await (0, economyService_1.economy)().store.leaderboard(guildId, mine.rank - 2, 1, sort).then(r => r.rows[0] ?? null).catch(() => null);
    return (0, economyProfile_1.gapToNext)(mine.rank, mine.value, above ? sortValue(above, sort) : null);
}
function sortValue(row, sort) {
    return sort === "wallet" ? row.balance : sort === "bank" ? row.bank : row.total;
}
const SORT_LABEL = { total: "wallet + bank", wallet: "wallet", bank: "bank" };
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("leaderboard")
        .setDescription("The richest members in this server's economy, by wallet + bank, wallet or bank.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addIntegerOption(o => o.setName("page").setDescription("Page to open (default 1)").setMinValue(1).setMaxValue(1000))
        .addStringOption(o => o.setName("sort").setDescription("Rank by (default: wallet + bank)")
        .addChoices({ name: "Wallet + bank", value: "total" }, { name: "Wallet", value: "wallet" }, { name: "Bank", value: "bank" }))),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guildId = interaction.guildId;
        const viewerId = interaction.user.id;
        const sortRaw = interaction.options.getString("sort");
        const sort = sortRaw === "wallet" || sortRaw === "bank" ? sortRaw : "total";
        let total = 0;
        // Rank is read once per render (it can change while the board is open).
        let mine = null;
        let gap = null;
        await (0, economyPager_1.runPager)(interaction, {
            prefix: "lb",
            commandName: "leaderboard",
            pageSize: exports.LEADERBOARD_PAGE_SIZE,
            startPage: (interaction.options.getInteger("page") ?? 1) - 1,
            total: async () => {
                const [board, rank] = await Promise.all([(0, economyService_1.economy)().leaderboard(guildId, 1, 1, sort), (0, economyService_1.economy)().rank(guildId, viewerId, sort)]);
                total = board.total;
                mine = rank;
                gap = rank && rank.rank > 1 ? await placeAbove(guildId, rank, sort) : null;
                return total;
            },
            myPage: async () => (mine ? pageOfRank(mine.rank) : null),
            render: async (info) => {
                const { rows } = await (0, economyService_1.economy)().leaderboard(guildId, info.page + 1, exports.LEADERBOARD_PAGE_SIZE, sort);
                const embed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.brand)
                    .setTitle(`🏆 ${interaction.guild?.name ?? "Server"} leaderboard`)
                    .setDescription(rows.length ? leaderboardLines(rows, info.start, cfg, viewerId, sort).join("\n") : "Nobody has any coins yet. Start with `/daily`.")
                    .setFooter((0, embedStyle_1.footer)(`${viewerRankText(cfg, mine)}${gap ? ` · ${gap}` : ""}\nBy ${SORT_LABEL[sort]} · Page ${info.page + 1} of ${info.totalPages} · ${total.toLocaleString("en-US")} member${total === 1 ? "" : "s"}\n${(0, economyBeta_1.betaFooterNote)()}`));
                return { embed };
            },
        });
    },
};
exports.default = exports.command;
