"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const ui_1 = require("./lib/ui");
const economyStatus_1 = require("../../services/economyStatus");
const beta_1 = require("./lib/beta");
/** " Your 🔥 4-day streak is safe until <t:…:R>; next claim pays 🪙 150 coins." */
function streakHint(acct, cfg) {
    const now = Date.now();
    const deadline = (0, economyStatus_1.streakDeadline)(acct.lastDaily, acct.dailyStreak, now, cfg);
    const pays = ` Next claim pays ${(0, economyLogic_1.formatCoins)(cfg, (0, economyStatus_1.nextDailyAmount)(acct.lastDaily, acct.dailyStreak, now, cfg))}.`;
    return deadline === null ? pays : ` Your 🔥 ${acct.dailyStreak}-day streak is safe until ${(0, economyLogic_1.relativeTimestamp)(deadline)}.${pays}`;
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("daily")
        .setDescription("Claim your daily coins. Claim again before the streak runs out for a growing bonus.")
        .setContexts(discord_js_1.InteractionContextType.Guild)),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const r = await (0, economyService_1.economy)().daily(interaction.guildId, interaction.user.id);
        if (!r.ok) {
            const content = r.reason === "cooldown"
                ? `⏳ You already claimed your daily. Try again ${(0, ui_1.waitText)(r.retryAt)}.${streakHint(await (0, economyService_1.economy)().balance(interaction.guildId, interaction.user.id), cfg)}`
                : "❌ Your wallet is at the maximum, so nothing was added. `/deposit` some coins first.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const bonus = r.amount - cfg.dailyAmount;
        // One clock for every time in the reply, so "next claim" and "keep the streak" agree.
        const now = Date.now();
        const cooldown = cfg.dailyCooldownHours * 3_600_000;
        const embed = (0, ui_1.economyEmbed)(cfg, {
            tone: "ok",
            title: "📅 Daily claimed",
            description: `You got **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**${bonus > 0 ? ` (includes a ${(0, economyLogic_1.formatCoins)(cfg, bonus)} streak bonus)` : ""}.`,
            balance: { wallet: r.balance },
            fields: [
                { name: "Streak", value: `🔥 ${r.streak} day${r.streak === 1 ? "" : "s"}`, inline: true },
                { name: "Next claim", value: `${(0, economyLogic_1.relativeTimestamp)(now + cooldown)}\npays ${(0, economyLogic_1.formatCoins)(cfg, (0, economyStatus_1.nextDailyAmount)(new Date(now), r.streak, now, cfg))}`, inline: true },
                { name: "Keep the streak", value: `Claim before ${(0, economyLogic_1.relativeTimestamp)(now + cooldown * 2)}`, inline: true },
            ],
            footer: cfg.dailyStreakBonus > 0 && cfg.dailyStreakCapDays > 0
                ? `Streak bonus grows for ${cfg.dailyStreakCapDays} day${cfg.dailyStreakCapDays === 1 ? "" : "s"}. Miss a day and it starts over.`
                : null,
        });
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
    },
};
exports.default = exports.command;
