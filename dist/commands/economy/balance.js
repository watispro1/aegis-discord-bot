"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.bankTip = bankTip;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyRules_1 = require("../../services/economyRules");
const economyProgress_1 = require("../../services/economyProgress");
const work_1 = require("./work");
const economyStatus_1 = require("../../services/economyStatus");
const embedStyle_1 = require("../../utils/embedStyle");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
const economyBeta_1 = require("../../services/economyBeta");
/** The footer tip on your own balance: what the bank protects in this server. */
function bankTip(cfg) {
    const safe = [cfg.robEnabled ? "/rob" : null, cfg.crimeEnabled ? "/crime fines" : null].filter(Boolean).join(" and ");
    return `${safe ? `Coins in the bank are safe from ${safe}. ` : ""}Move them with /deposit and /withdraw.`;
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("balance")
        .setDescription("Show your wallet, bank, rank and cooldowns (or another member's coins).")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Whose balance to show (default: you)"))),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const user = interaction.options.getUser("user") ?? interaction.user;
        if (user.bot)
            return interaction.reply({ content: "🤖 Bots don't have balances.", flags: discord_js_1.MessageFlags.Ephemeral });
        const [acct, items, rank] = await Promise.all([
            (0, economyService_1.economy)().balance(interaction.guildId, user.id),
            (0, economyService_1.economy)().inventory(interaction.guildId, user.id),
            (0, economyService_1.economy)().rank(interaction.guildId, user.id).catch(() => null),
        ]);
        const now = Date.now();
        const self = user.id === interaction.user.id;
        const level = (0, economyProgress_1.workLevel)(acct.workXp);
        const badges = (0, economyProgress_1.earnedBadges)({ total: acct.balance + acct.bank, bank: acct.bank, streak: acct.dailyStreak, workLevel: level, distinctItems: items.length });
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(embedStyle_1.COLORS.brand)
            .setAuthor({ name: user.displayName ?? user.username, iconURL: user.displayAvatarURL() })
            .setDescription([
            `**Wallet:** ${(0, economyLogic_1.formatCoins)(cfg, acct.balance)}`,
            `**Bank:** ${(0, economyLogic_1.formatCoins)(cfg, acct.bank)}${cfg.bankCap > 0 ? ` / ${(0, economyLogic_1.formatCoins)(cfg, cfg.bankCap)}` : ""}`,
            `**Total:** ${(0, economyLogic_1.formatCoins)(cfg, acct.balance + acct.bank)}${(0, economyStatus_1.rankLine)(rank) ? ` · 🏆 ${(0, economyStatus_1.rankLine)(rank)}` : ""}`,
            `**Streak:** ${(0, economyStatus_1.streakLine)(acct.lastDaily, acct.dailyStreak, now, cfg)}`,
            `**Work:** ${(0, work_1.levelLine)(level, acct.workXp)}`,
            badges.length ? `**Badges:** ${badges.map(b => `${b.emoji} ${b.name}`).join(" · ")}` : null,
        ].filter(Boolean).join("\n"))
            .setFooter((0, embedStyle_1.footer)(self ? `${bankTip(cfg)}\n${(0, economyBeta_1.betaFooterNote)()}` : (0, economyBeta_1.betaFooterNote)()));
        let effects = [];
        if (self) {
            const d = (0, economyLogic_1.dailyClaim)(acct.lastDaily, acct.dailyStreak, now, cfg);
            const w = (0, economyLogic_1.workClaim)(acct.lastWork, now, cfg, () => 0);
            const ready = (cmd, at) => (0, ui_1.readyText)(at, cmd, now);
            embed.addFields({ name: "Daily", value: `${ready("daily", d.ok ? null : d.retryAt)}\nPays ${(0, economyLogic_1.formatCoins)(cfg, (0, economyStatus_1.nextDailyAmount)(acct.lastDaily, acct.dailyStreak, now, cfg))}`, inline: true }, { name: "Work", value: ready("work", w.ok ? null : w.retryAt), inline: true });
            if (cfg.weeklyAmount > 0)
                embed.addFields({ name: "Weekly", value: ready("weekly", (0, economyRules_1.cooldownLeft)(acct.lastWeekly, economyRules_1.WEEKLY_COOLDOWN_MS, now)), inline: true });
            if (cfg.crimeEnabled)
                embed.addFields({ name: "Crime", value: ready("crime", (0, economyRules_1.cooldownLeft)(acct.lastCrime, cfg.crimeCooldownMinutes * 60_000, now)), inline: true });
            if (cfg.robEnabled)
                embed.addFields({ name: "Rob", value: ready("rob", (0, economyRules_1.cooldownLeft)(acct.lastRob, cfg.robCooldownMinutes * 60_000, now)), inline: true });
            if (cfg.bankInterestBps > 0)
                embed.addFields({ name: "Interest", value: ready("interest", (0, economyRules_1.cooldownLeft)(acct.lastInterest, economyProgress_1.INTEREST_COOLDOWN_MS, now)), inline: true });
            // Shields and boosts are only shown to their owner (in a private follow-up), so robbers can't read them off a public reply.
            effects = [
                acct.shieldUntil && acct.shieldUntil.getTime() > now ? `🛡️ Rob shield until ${(0, economyLogic_1.relativeTimestamp)(acct.shieldUntil.getTime())}` : null,
                (0, economyProgress_1.activeBoost)(acct.workBoostUntil, acct.workBoostPercent, now) > 0 ? `⚡ +${acct.workBoostPercent}% work pay until ${(0, economyLogic_1.relativeTimestamp)(acct.workBoostUntil.getTime())}` : null,
            ].filter((x) => Boolean(x));
        }
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
        if (effects.length)
            await interaction.followUp({ content: `**Active effects** (only you can see this)\n${effects.join("\n")}`, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
    },
};
exports.default = exports.command;
