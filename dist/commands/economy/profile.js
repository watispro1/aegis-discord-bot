"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.weekField = weekField;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyProgress_1 = require("../../services/economyProgress");
const economyProfile_1 = require("../../services/economyProfile");
const economyStatus_1 = require("../../services/economyStatus");
const economyBeta_1 = require("../../services/economyBeta");
const embedStyle_1 = require("../../utils/embedStyle");
const transactions_1 = require("./transactions");
const beta_1 = require("./lib/beta");
const WEEK_MS = 7 * 86_400_000;
/** The "Last 7 days" field: earned, spent, net, top sources and the gambling record. */
function weekField(cfg, s) {
    if (!s.earned && !s.spent)
        return "No coins in or out this week.";
    const lines = [`Earned **${(0, economyProfile_1.signed)(s.earned)}** · Spent **${(0, economyProfile_1.signed)(-s.spent)}** · Net **${(0, economyProfile_1.signed)(s.net)}** ${cfg.currencyName}`];
    if (s.sources.length)
        lines.push(`Top: ${s.sources.map(x => `${transactions_1.TX_NAMES[x.type] ?? x.type} ${x.total.toLocaleString("en-US")}`).join(" · ")}`);
    if (s.gamble.bets)
        lines.push(`Gambling: ${s.gamble.bets} bet${s.gamble.bets === 1 ? "" : "s"}, ${(0, economyProfile_1.signed)(s.gamble.net)}`);
    return lines.join("\n");
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("profile")
        .setDescription("An economy profile: net worth, rank, work level, streak, badges and your last 7 days.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Whose profile to show (default: you)"))
        .addBooleanOption(o => o.setName("private").setDescription("Only you see the reply (default: no)"))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guildId = interaction.guildId;
        const user = interaction.options.getUser("user") ?? interaction.user;
        if (user.bot)
            return interaction.reply({ content: "🤖 Bots don't have economy profiles.", flags: discord_js_1.MessageFlags.Ephemeral });
        const self = user.id === interaction.user.id;
        const now = Date.now();
        const [acct, items, rank, week] = await Promise.all([
            (0, economyService_1.economy)().balance(guildId, user.id),
            (0, economyService_1.economy)().inventory(guildId, user.id),
            (0, economyService_1.economy)().rank(guildId, user.id).catch(() => null),
            // A member's history is theirs: others see the profile without the weekly breakdown, as with /transactions.
            self ? (0, economyService_1.economy)().browseHistory(guildId, user.id, { since: new Date(now - WEEK_MS) }).catch(() => []) : Promise.resolve([]),
        ]);
        const level = (0, economyProgress_1.workLevel)(acct.workXp);
        const stats = { total: acct.balance + acct.bank, bank: acct.bank, streak: acct.dailyStreak, workLevel: level, distinctItems: items.length };
        const earned = (0, economyProgress_1.earnedBadges)(stats);
        const next = (0, economyProfile_1.badgesLeft)(stats)[0];
        const toNext = (0, economyProfile_1.xpToNextLevel)(level, acct.workXp);
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.brand)
            .setAuthor({ name: `${user.displayName ?? user.username} · economy profile`, iconURL: user.displayAvatarURL() })
            .addFields({ name: "Net worth", value: `${(0, economyLogic_1.formatCoins)(cfg, stats.total)}${(0, economyStatus_1.rankLine)(rank) ? `\n🏆 ${(0, economyStatus_1.rankLine)(rank)}` : ""}`, inline: true }, { name: "Wallet / bank", value: `${(0, economyLogic_1.formatCoins)(cfg, acct.balance)}\n${(0, economyLogic_1.formatCoins)(cfg, acct.bank)}`, inline: true }, { name: "Work", value: `Level ${level} · ${(0, economyProgress_1.workTitle)(level)}\n${toNext ? `${toNext.needed} XP to level ${toNext.next}` : "Top level"}`, inline: true }, { name: "Daily streak", value: (0, economyStatus_1.streakLine)(acct.lastDaily, acct.dailyStreak, now, cfg), inline: false }, { name: `Badges (${earned.length} of ${economyProgress_1.BADGES.length})`, value: [
                earned.length ? earned.map(b => `${b.emoji} ${b.name}`).join(" · ") : "None yet.",
                next ? `Next: ${next.emoji} ${next.name}: ${next.hint}` : "All badges earned.",
            ].join("\n"), inline: false }, { name: "Items", value: items.length ? `${items.reduce((t, r) => t + r.quantity, 0)} owned (${items.length} different)` : "None. Browse `/shop view`.", inline: true })
            .setFooter((0, embedStyle_1.footer)((0, economyBeta_1.betaFooterNote)()));
        if (self) {
            const capped = week.length >= economyService_1.HISTORY_BROWSE_MAX ? `\n-# From your latest ${economyService_1.HISTORY_BROWSE_MAX} entries.` : "";
            embed.addFields({ name: "Last 7 days", value: `${weekField(cfg, (0, economyProfile_1.activitySummary)(week))}${capped}`, inline: false });
        }
        const hidden = interaction.options.getBoolean("private") === true;
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS, ...(hidden ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}) });
    },
};
exports.default = exports.command;
