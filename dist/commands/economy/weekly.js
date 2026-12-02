"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyRules_1 = require("../../services/economyRules");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("weekly")
        .setDescription("Claim your weekly coins, once every 7 days (if this server pays a weekly reward).")
        .setContexts(discord_js_1.InteractionContextType.Guild)),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const r = await (0, economyService_1.economy)().weekly(interaction.guildId, interaction.user.id);
        if (!r.ok) {
            const content = r.reason === "off" ? "💤 Weekly rewards are turned off in this server. A server manager can set an amount with `/economy config weekly_amount`."
                : r.reason === "cooldown" ? `⏳ You already claimed this week's coins. Try again ${(0, ui_1.waitText)(r.retryAt)}.`
                    : "❌ Your wallet is at the maximum, so nothing was added. `/deposit` some coins first.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const embed = (0, ui_1.economyEmbed)(cfg, {
            tone: "ok",
            title: "🗓️ Weekly claimed",
            description: `You got **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**.`,
            balance: { wallet: r.balance },
            fields: [{ name: "Next claim", value: (0, economyLogic_1.relativeTimestamp)(Date.now() + economyRules_1.WEEKLY_COOLDOWN_MS), inline: true }],
        });
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
    },
};
exports.default = exports.command;
