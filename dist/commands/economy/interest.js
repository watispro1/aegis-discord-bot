"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.interestRate = interestRate;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyProgress_1 = require("../../services/economyProgress");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
/** "1.5%": the daily rate from basis points. */
function interestRate(cfg) {
    return `${(cfg.bankInterestBps / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}%`;
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("interest")
        .setDescription("Collect today's interest on your bank (once a day, if this server pays interest).")
        .setContexts(discord_js_1.InteractionContextType.Guild)),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const r = await (0, economyService_1.economy)().interest(interaction.guildId, interaction.user.id);
        const rate = interestRate(cfg);
        if (!r.ok) {
            const content = r.reason === "off" ? "💤 This server doesn't pay bank interest. A server manager can turn it on with `/economy config interest_bps`."
                : r.reason === "cooldown" ? `⏳ You already collected interest today. Come back ${(0, ui_1.waitText)(r.retryAt)}.`
                    : r.reason === "empty" ? "🏦 Your bank is empty. `/deposit` some coins first; interest is paid on the bank only."
                        : r.reason === "bank_full" ? "🏦 Your bank is at its limit, so there's no room for interest."
                            : r.reason === "too_small" ? `🏦 At ${rate} a day, your bank is too small to earn a whole coin yet.`
                                : "❌ Your balance changed while that was running. Run it again.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
        }
        const cap = cfg.bankInterestMaxDaily > 0 ? ` (up to ${(0, economyLogic_1.formatCoins)(cfg, cfg.bankInterestMaxDaily)} a day)` : "";
        await interaction.reply({
            embeds: [(0, ui_1.economyEmbed)(cfg, {
                    tone: "ok",
                    title: "💹 Interest collected",
                    description: `You collected **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}** interest at ${rate}${cap}.`,
                    balance: { wallet: r.wallet, bank: r.bank, bankCap: cfg.bankCap },
                    fields: [{ name: "Next collection", value: `<t:${Math.ceil((Date.now() + economyProgress_1.INTEREST_COOLDOWN_MS) / 1000)}:R>`, inline: true }],
                })],
            flags: discord_js_1.MessageFlags.Ephemeral,
            allowedMentions: economyDiscord_1.NO_PINGS,
        });
    },
};
exports.default = exports.command;
