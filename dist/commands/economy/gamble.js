"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.gambleInfoLines = gambleInfoLines;
exports.betRefusalText = betRefusalText;
exports.betChoices = betChoices;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyRules_1 = require("../../services/economyRules");
const economyProgress_1 = require("../../services/economyProgress");
const embedStyle_1 = require("../../utils/embedStyle");
const economyStatus_1 = require("../../services/economyStatus");
const confirmation_1 = require("../../utils/confirmation");
const amounts_1 = require("./lib/amounts");
const memberLock_1 = require("./lib/memberLock");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
const BET_MAX = 10_000_000;
const x = (tenths) => `${(tenths / 10).toLocaleString("en-US")}×`;
/** The paytable and limits, shown by /gamble info. */
function gambleInfoLines(cfg) {
    return [
        `**Coinflip:** call it right and get ${economyRules_1.COINFLIP_RETURN_PERCENT / 100}× your bet back (2% house edge).`,
        `**Dice:** pick a face from 1 to 6; the right face pays ${economyProgress_1.DICE_RETURN_PERCENT / 100}× your bet (2% house edge).`,
        `**Slots:** three of a kind ${economyRules_1.SLOT_SYMBOLS.map(s => `${s} ${x(economyRules_1.SLOT_TRIPLE_TENTHS[s])}`).join(" · ")}`,
        `any two matching ${economyRules_1.SLOT_SYMBOLS.map(s => `${s} ${x(economyRules_1.SLOT_PAIR_TENTHS[s])}`).join(" · ")} (about 3.6% house edge).`,
        `**Bets:** ${(0, economyLogic_1.formatCoins)(cfg, cfg.gambleMinBet)} to ${(0, economyLogic_1.formatCoins)(cfg, cfg.gambleMaxBet)}, one every ${cfg.gambleCooldownSeconds}s.`,
        cfg.gambleDailyLossCap > 0 ? `**Daily loss limit:** ${(0, economyLogic_1.formatCoins)(cfg, cfg.gambleDailyLossCap)} (resets at 00:00 UTC).` : "**Daily loss limit:** none.",
    ];
}
function betRefusalText(cfg, refusal, resetsAt) {
    switch (refusal.reason) {
        case "off": return "💤 Gambling is turned off in this server. A server manager can turn it on with `/economy risk`.";
        case "min": return `❌ The minimum bet is ${(0, economyLogic_1.formatCoins)(cfg, refusal.limit ?? cfg.gambleMinBet)}.`;
        case "max": return `❌ The maximum bet is ${(0, economyLogic_1.formatCoins)(cfg, refusal.limit ?? cfg.gambleMaxBet)}.`;
        case "insufficient": return "❌ You don't have that much in your wallet. Pick a suggestion from the list, or `/withdraw` from your bank.";
        case "cap": return "❌ A win could push your wallet past the maximum. Deposit some coins first.";
        case "invalid": return "❌ That bet isn't valid. Bets are whole coins, and dice faces are 1 to 6.";
        case "loss_cap": return refusal.limit
            ? `🛑 That would pass today's loss limit. You can bet up to ${(0, economyLogic_1.formatCoins)(cfg, refusal.limit)} until it resets ${(0, ui_1.waitText)(resetsAt)}.`
            : `🛑 You've hit today's loss limit. It resets ${(0, ui_1.waitText)(resetsAt)}.`;
    }
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("gamble")
        .setDescription("Bet coins on a coinflip, dice or the slots (if this server allows it).")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addSubcommand(s => s.setName("coinflip").setDescription(`Call heads or tails. A right call pays ${economyRules_1.COINFLIP_RETURN_PERCENT / 100}× your bet.`)
        .addIntegerOption(o => o.setName("bet").setDescription("Coins to bet from your wallet; suggestions show all, half and the limits").setRequired(true).setMinValue(1).setMaxValue(BET_MAX).setAutocomplete(true))
        .addStringOption(o => o.setName("call").setDescription("Heads or tails").setRequired(true)
        .addChoices({ name: "Heads", value: "heads" }, { name: "Tails", value: "tails" })))
        .addSubcommand(s => s.setName("slots").setDescription("Spin three reels. Matching symbols pay out.")
        .addIntegerOption(o => o.setName("bet").setDescription("Coins to bet from your wallet; suggestions show all, half and the limits").setRequired(true).setMinValue(1).setMaxValue(BET_MAX).setAutocomplete(true)))
        .addSubcommand(s => s.setName("dice").setDescription(`Pick a face from 1 to 6. The right face pays ${economyProgress_1.DICE_RETURN_PERCENT / 100}× your bet.`)
        .addIntegerOption(o => o.setName("bet").setDescription("Coins to bet from your wallet; suggestions show all, half and the limits").setRequired(true).setMinValue(1).setMaxValue(BET_MAX).setAutocomplete(true))
        .addIntegerOption(o => o.setName("face").setDescription("The face you think it lands on").setRequired(true).setMinValue(1).setMaxValue(6)))
        .addSubcommand(s => s.setName("info").setDescription("Payouts, bet limits and how much you can still lose today."))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 2000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guildId = interaction.guildId;
        const sub = interaction.options.getSubcommand();
        if (sub === "info") {
            const acct = await (0, economyService_1.economy)().balance(guildId, interaction.user.id);
            const loss = acct.gambleDay === (0, economyRules_1.utcDay)(Date.now()) ? acct.gambleLoss : 0;
            const embed = new discord_js_1.EmbedBuilder().setColor(embedStyle_1.COLORS.brand).setTitle("🎰 Gambling")
                .setDescription(gambleInfoLines(cfg).join("\n"))
                .addFields({ name: "Today", value: loss > 0 ? `Down ${(0, economyLogic_1.formatCoins)(cfg, loss)}` : loss < 0 ? `Up ${(0, economyLogic_1.formatCoins)(cfg, -loss)}` : "Even", inline: true })
                .setFooter((0, embedStyle_1.footer)(cfg.gamblingEnabled ? "Only bet what you're happy to lose." : "Gambling is off in this server."));
            return interaction.reply({ embeds: [embed], flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
        }
        const bet = interaction.options.getInteger("bet", true);
        const game = sub === "coinflip"
            ? { game: "coinflip", call: interaction.options.getString("call", true) === "tails" ? "tails" : "heads" }
            : sub === "dice" ? { game: "dice", guess: interaction.options.getInteger("face", true) }
                : { game: "slots" };
        // A big share of the wallet on one bet asks first (the bet itself is still checked atomically below).
        let confirmed = false;
        if (cfg.gamblingEnabled) {
            const wallet = (await (0, economyService_1.economy)().balance(guildId, interaction.user.id)).balance;
            if (bet <= wallet && (0, economyStatus_1.needsBetConfirmation)(bet, wallet, cfg)) {
                const answer = await (0, confirmation_1.requestConfirmation)(interaction, { content: (0, economyStatus_1.betPrompt)(cfg, bet, wallet), confirmLabel: `Bet ${bet.toLocaleString("en-US")}` });
                if (answer !== "confirmed")
                    return;
                confirmed = true;
            }
        }
        const locked = await (0, memberLock_1.withMemberLock)(guildId, interaction.user.id, () => (0, economyService_1.economy)().gamble(guildId, interaction.user.id, bet, game));
        if (!locked.ok) {
            if (confirmed)
                return void await interaction.editReply({ content: ui_1.STILL_RUNNING, components: [] });
            return interaction.reply({ content: ui_1.STILL_RUNNING, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const r = locked.value;
        if (!r.ok) {
            const content = r.reason === "refused" ? betRefusalText(cfg, r.refusal, r.resetsAt)
                : r.reason === "cooldown" ? `⏳ Slow down. You can bet again ${(0, ui_1.waitText)(r.retryAt)}.`
                    : "❌ Your balance changed while that was running. Run it again.";
            if (confirmed)
                return void await interaction.editReply({ content, components: [], allowedMentions: economyDiscord_1.NO_PINGS });
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
        }
        const net = r.result.payout - r.bet;
        const headline = game.game === "coinflip" ? `🪙 It landed on **${r.result.detail}**.`
            : game.game === "dice" ? `🎲 You picked **${game.guess}** and it rolled **${r.result.detail}**.`
                : `🎰 **[ ${r.result.detail} ]**`;
        const outcome = net > 0 ? `You won **${(0, economyLogic_1.formatCoins)(cfg, net)}**.`
            : r.result.payout > 0 ? `You got ${(0, economyLogic_1.formatCoins)(cfg, r.result.payout)} back (down ${(0, economyLogic_1.formatCoins)(cfg, -net)}).`
                : `You lost **${(0, economyLogic_1.formatCoins)(cfg, r.bet)}**.`;
        const embed = new discord_js_1.EmbedBuilder()
            .setColor(net > 0 ? embedStyle_1.COLORS.ok : net === 0 ? embedStyle_1.COLORS.muted : embedStyle_1.COLORS.danger)
            .setTitle(net > 0 ? "🎉 You won" : net === 0 ? "🤝 Even" : "💸 You lost")
            .setDescription(`${headline}\n${outcome}`)
            .addFields((0, ui_1.balanceFields)(cfg, { wallet: r.balance }));
        if (cfg.gambleDailyLossCap > 0) {
            embed.addFields({ name: "Loss limit left today", value: (0, economyLogic_1.formatCoins)(cfg, Math.max(0, cfg.gambleDailyLossCap - Math.max(0, r.lossToday))), inline: true });
        }
        embed.setFooter((0, embedStyle_1.footer)("Loss limit resets at 00:00 UTC · /gamble info for odds"));
        if (confirmed) {
            await interaction.editReply({ content: `✅ Bet placed. Balance: ${(0, economyLogic_1.formatCoins)(cfg, r.balance)}.`, components: [] });
            await interaction.followUp({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
            return;
        }
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
    },
    async autocomplete(interaction) {
        if (!interaction.guildId)
            return interaction.respond([]);
        const [cfg, acct] = await Promise.all([(0, economyService_1.economy)().config(interaction.guildId).catch(() => null), (0, economyService_1.economy)().balance(interaction.guildId, interaction.user.id).catch(() => null)]);
        if (!cfg || !acct)
            return interaction.respond([]).catch(() => undefined);
        await interaction.respond(betChoices(cfg, acct, String(interaction.options.getFocused() ?? ""), Date.now())).catch(() => undefined);
    },
};
/** Bet suggestions inside the server's min/max bet, the wallet and what's left of today's loss limit. Pure, for tests. */
function betChoices(cfg, acct, typed, now) {
    const lossToday = acct.gambleDay === (0, economyRules_1.utcDay)(now) ? Math.max(0, acct.gambleLoss) : 0;
    const lossRoom = cfg.gambleDailyLossCap > 0 ? Math.max(0, cfg.gambleDailyLossCap - lossToday) : BET_MAX;
    const max = Math.min(BET_MAX, cfg.gambleMaxBet, lossRoom);
    return (0, amounts_1.integerAmountChoices)(cfg, { available: acct.balance, min: cfg.gambleMinBet, max: Math.max(cfg.gambleMinBet, max), typed, noun: cfg.currencyName });
}
exports.default = exports.command;
