"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.levelLine = levelLine;
const discord_js_1 = require("discord.js");
const node_crypto_1 = require("node:crypto");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyProgress_1 = require("../../services/economyProgress");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
/** "Level 3 · Regular · 18/30 XP" (or "max level"). */
function levelLine(level, xp) {
    if (level >= economyProgress_1.WORK_MAX_LEVEL)
        return `Level ${level} · ${(0, economyProgress_1.workTitle)(level)} · max level`;
    return `Level ${level} · ${(0, economyProgress_1.workTitle)(level)} · ${xp}/${(0, economyProgress_1.xpForLevel)(level + 1)} XP`;
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("work")
        .setDescription("Do a quick job for coins. Each job earns XP, and higher work levels pay more.")
        .setContexts(discord_js_1.InteractionContextType.Guild)),
    category: "economy",
    guildOnly: true,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const r = await (0, economyService_1.economy)().work(interaction.guildId, interaction.user.id);
        if (!r.ok) {
            const content = r.reason === "cooldown"
                ? `⏳ You're still tired from your last job. Try again ${(0, ui_1.waitText)(r.retryAt)}.`
                : "❌ Your wallet is at the maximum, so nothing was added. `/deposit` some coins first.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const job = (0, economyProgress_1.pickJob)(r.level, max => (0, node_crypto_1.randomInt)(max));
        const extras = [
            r.levelBonus > 0 ? `+${r.levelBonus}% level bonus` : null,
            r.boost > 0 ? `+${r.boost}% boost` : null,
        ].filter(Boolean).join(", ");
        const embed = (0, ui_1.economyEmbed)(cfg, {
            tone: "ok",
            title: r.leveledUp ? `🎉 Level up! You're now a ${(0, economyProgress_1.workTitle)(r.level)}` : "💼 Work done",
            description: `You ${job} and earned **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**${extras ? ` (${extras})` : ""}.`,
            balance: { wallet: r.balance },
            fields: [
                { name: "Work again", value: (0, economyLogic_1.relativeTimestamp)(Date.now() + cfg.workCooldownMinutes * 60_000), inline: true },
                { name: "Career", value: levelLine(r.level, r.xp), inline: false },
            ],
            footer: cfg.workLevelBonusPercent > 0 && r.level < economyProgress_1.WORK_MAX_LEVEL
                ? `Each level adds ${cfg.workLevelBonusPercent}% to your pay, up to level ${economyProgress_1.WORK_MAX_LEVEL}.`
                : undefined,
        });
        await interaction.reply({ embeds: [embed], allowedMentions: economyDiscord_1.NO_PINGS });
    },
};
exports.default = exports.command;
