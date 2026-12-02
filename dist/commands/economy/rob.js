"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.robRefusalText = robRefusalText;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyRules_1 = require("../../services/economyRules");
const memberLock_1 = require("./lib/memberLock");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
function robRefusalText(cfg, refusal) {
    switch (refusal.reason) {
        case "off": return "💤 /rob is turned off in this server. A server manager can turn it on with `/economy risk rob:true`.";
        case "self": return "❌ You can't rob yourself.";
        case "bot": return "❌ Bots don't carry coins.";
        case "poor": return `❌ You need at least ${(0, economyLogic_1.formatCoins)(cfg, cfg.robMinWallet)} in your wallet to try a rob (that's what you'd risk if you're caught).`;
        case "target_poor": return `❌ They have less than ${(0, economyLogic_1.formatCoins)(cfg, cfg.robMinTargetWallet)} in their wallet. Not worth it.`;
        case "shielded": return "🛡️ They have a rob shield up.";
        case "cooldown": return `⏳ Lie low for a while. You can rob again ${(0, ui_1.waitText)(refusal.retryAt)}.`;
        case "protected": return `🚓 They were robbed recently and are on guard ${(0, ui_1.waitText)(refusal.retryAt)}.`;
    }
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("rob")
        .setDescription("Take coins from a member's wallet (if this server allows it). Get caught and pay a fine.")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Who to rob (their bank is safe; only their wallet is at risk)").setRequired(true))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guild = interaction.guild;
        const target = interaction.options.getUser("user", true);
        if (!cfg.robEnabled)
            return interaction.reply({ content: robRefusalText(cfg, { reason: "off" }), flags: discord_js_1.MessageFlags.Ephemeral });
        if (target.id === interaction.user.id)
            return interaction.reply({ content: robRefusalText(cfg, { reason: "self" }), flags: discord_js_1.MessageFlags.Ephemeral });
        if (target.bot)
            return interaction.reply({ content: robRefusalText(cfg, { reason: "bot" }), flags: discord_js_1.MessageFlags.Ephemeral });
        const victim = await guild.members.fetch(target.id).catch(() => null);
        if (!victim)
            return interaction.reply({ content: "❌ They aren't in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
        // Same tenure rule as /pay, so fresh alt accounts can't be used to farm or feed robberies.
        const robber = await guild.members.fetch(interaction.user.id).catch(() => null);
        const now = Date.now();
        const mine = (0, economyRules_1.payTenureRefusal)(robber?.joinedTimestamp ?? null, now, cfg.payMinMemberHours);
        if (mine)
            return interaction.reply({ content: `❌ New members can rob ${cfg.payMinMemberHours}h after joining. You can ${(0, ui_1.waitText)(mine.readyAt)}.`, flags: discord_js_1.MessageFlags.Ephemeral });
        if ((0, economyRules_1.payTenureRefusal)(victim.joinedTimestamp ?? null, now, cfg.payMinMemberHours)) {
            return interaction.reply({ content: "❌ They joined too recently to be robbed.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const locked = await (0, memberLock_1.withMemberLock)(guild.id, interaction.user.id, () => (0, economyService_1.economy)().rob(guild.id, interaction.user.id, target.id, target.bot));
        if (!locked.ok)
            return interaction.reply({ content: ui_1.STILL_RUNNING, flags: discord_js_1.MessageFlags.Ephemeral });
        const r = locked.value;
        if (!r.ok) {
            const content = "refusal" in r ? robRefusalText(cfg, r.refusal)
                : r.reason === "cap" ? "❌ Your wallet is at the maximum, so nothing was taken. `/deposit` some coins first."
                    : "❌ Your balance changed while that was running. Run it again.";
            return interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
        }
        const again = { name: "Rob again", value: (0, economyLogic_1.relativeTimestamp)(Date.now() + cfg.robCooldownMinutes * 60_000), inline: true };
        if (r.success) {
            // Only the target is pinged, so they know to bank their coins.
            return interaction.reply({
                content: `${target}`,
                embeds: [(0, ui_1.economyEmbed)(cfg, {
                        tone: "ok", title: "🦹 Robbery", balance: { wallet: r.balance }, fields: [again],
                        description: `${interaction.user} robbed ${target} and got away with **${(0, economyLogic_1.formatCoins)(cfg, r.amount)}**!`,
                        footer: "Coins in the bank can't be robbed. Use /deposit.",
                    })],
                allowedMentions: { parse: [], users: [target.id] },
            });
        }
        const description = "escaped" in r
            ? `💨 ${target.username} slipped away before you could take anything.`
            : `🚓 You got caught trying to rob ${target.username}${r.fine > 0 ? ` and paid a **${(0, economyLogic_1.formatCoins)(cfg, r.fine)}** fine` : ""}.`;
        return interaction.reply({
            embeds: [(0, ui_1.economyEmbed)(cfg, { tone: "escaped" in r ? "muted" : "danger", title: "escaped" in r ? "💨 Got away" : "🚨 Caught", description, balance: { wallet: r.balance }, fields: [again] })],
            allowedMentions: economyDiscord_1.NO_PINGS,
        });
    },
};
exports.default = exports.command;
