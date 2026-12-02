"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.crimeOffText = crimeOffText;
exports.crimeFields = crimeFields;
const discord_js_1 = require("discord.js");
const node_crypto_1 = require("node:crypto");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
const HEISTS = [
    "swiped the last slice of the mods' pizza", "sold fake Nitro to a bot", "pickpocketed a lurker", "smuggled emojis into the server",
    "ran an off-the-books raffle", "hacked the vending machine",
];
const BUSTS = [
    "tripped over a role panel and got caught", "got spotted by a moderator", "left fingerprints on the pins",
    "bragged about it in #general", "set off the automod",
];
const pick = (list) => list[(0, node_crypto_1.randomInt)(list.length)];
function crimeOffText() {
    return "💤 /crime is turned off in this server. A server manager can turn it on with `/economy risk crime:true`.";
}
/** "Try again" and "Odds" fields for a /crime result. */
function crimeFields(cfg, now) {
    return [
        { name: "Try again", value: (0, economyLogic_1.relativeTimestamp)(now + cfg.crimeCooldownMinutes * 60_000), inline: true },
        { name: "Odds", value: `${cfg.crimeSuccessPercent}% success · fine up to ${(0, economyLogic_1.formatCoins)(cfg, cfg.crimeFine)}`, inline: true },
    ];
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("crime")
        .setDescription("Risk it for more coins than /work. Get caught and you pay a fine from your wallet.")
        .setContexts(discord_js_1.InteractionContextType.Guild)),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const r = await (0, economyService_1.economy)().crime(interaction.guildId, interaction.user.id);
        if (!r.ok) {
            const content = r.reason === "off" ? crimeOffText()
                : r.reason === "cooldown" ? `🚓 Lie low for a while. Try again ${(0, ui_1.waitText)(r.retryAt)}.`
                    : r.reason === "busy" ? "❌ Your balance changed while that was running. Run it again."
                        : "❌ Your wallet is at the maximum, so nothing was added. `/deposit` some coins first.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const embed = (0, ui_1.economyEmbed)(cfg, {
            tone: r.success ? "ok" : "danger",
            title: r.success ? "🦹 Got away with it" : "🚨 Busted",
            description: r.success
                ? `You ${pick(HEISTS)} and made **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**.`
                : `You ${pick(BUSTS)}${r.fine > 0 ? ` and paid a **${(0, economyLogic_1.formatCoins)(cfg, r.fine)}** fine` : ", but your wallet was empty so there was nothing to fine"}.`,
            balance: { wallet: r.balance },
            fields: crimeFields(cfg, Date.now()),
        });
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
    },
};
exports.default = exports.command;
