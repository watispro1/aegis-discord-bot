"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runBankCommand = runBankCommand;
/** Shared body of /deposit and /withdraw. */
const discord_js_1 = require("discord.js");
const economyService_1 = require("./economyService");
const economyDiscord_1 = require("./economyDiscord");
const economyLogic_1 = require("./economyLogic");
const economyRules_1 = require("./economyRules");
async function runBankCommand(interaction, direction) {
    const cfg = await (0, economyDiscord_1.economyGate)(interaction);
    if (!cfg)
        return;
    const request = (0, economyRules_1.parseAmountOrAll)(interaction.options.getString("amount", true));
    const svc = (0, economyService_1.economy)();
    const r = direction === "deposit"
        ? await svc.deposit(interaction.guildId, interaction.user.id, request)
        : await svc.withdraw(interaction.guildId, interaction.user.id, request);
    if (!r.ok) {
        const where = direction === "deposit" ? "wallet" : "bank";
        const msg = r.reason === "busy" ? "Your balance changed while that was running. Run it again."
            : r.reason === "invalid" ? "Amount must be a whole number, `all` or `half`."
                : r.reason === "empty" ? `Your ${where} is empty.`
                    : r.reason === "insufficient" ? `You only have ${(0, economyLogic_1.formatCoins)(cfg, direction === "deposit" ? r.wallet : r.bank)} in your ${where}.`
                        : r.reason === "bank_full" ? `Your bank is full (limit ${(0, economyLogic_1.formatCoins)(cfg, cfg.bankCap)}).`
                            : "Your wallet is at the maximum.";
        await interaction.reply({ content: `❌ ${msg}`, flags: discord_js_1.MessageFlags.Ephemeral });
        return;
    }
    const verb = direction === "deposit" ? "🏦 Deposited" : "👛 Withdrew";
    await interaction.reply({
        content: `${verb} **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**. Wallet: ${(0, economyLogic_1.formatCoins)(cfg, r.wallet)} · Bank: ${(0, economyLogic_1.formatCoins)(cfg, r.bank)}${cfg.bankCap > 0 ? ` / ${(0, economyLogic_1.formatCoins)(cfg, cfg.bankCap)}` : ""}.`,
        flags: discord_js_1.MessageFlags.Ephemeral,
        allowedMentions: economyDiscord_1.NO_PINGS,
    });
}
