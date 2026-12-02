"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = void 0;
exports.sendRoomAfter = sendRoomAfter;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const economyRules_1 = require("../../services/economyRules");
const confirmation_1 = require("../../utils/confirmation");
const amounts_1 = require("./lib/amounts");
const memberLock_1 = require("./lib/memberLock");
const ui_1 = require("./lib/ui");
const beta_1 = require("./lib/beta");
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("pay")
        .setDescription("Send coins from your wallet to another member (this server's daily limit and tax may apply).")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Who to pay").setRequired(true))
        .addIntegerOption(o => o.setName("amount").setDescription("How many coins; suggestions show all, half and a quarter of your wallet").setRequired(true).setMinValue(1).setMaxValue(economyLogic_1.MAX_BALANCE).setAutocomplete(true))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const guildId = interaction.guildId;
        const to = interaction.options.getUser("user", true);
        const amount = interaction.options.getInteger("amount", true);
        const refusal = (0, economyLogic_1.payRefusal)({ fromId: interaction.user.id, toId: to.id, toBot: to.bot, amount: Number.isSafeInteger(amount) && amount >= 1 && amount <= economyLogic_1.MAX_BALANCE ? amount : null });
        if (refusal)
            return interaction.reply({ content: `❌ ${refusal}`, flags: discord_js_1.MessageFlags.Ephemeral });
        // getMember() only reads the cache, which is empty for members who have not
        // spoken; fetch so a real member is never told they are not in the server.
        const recipient = await interaction.guild.members.fetch(to.id).catch(() => null);
        if (!recipient) {
            return interaction.reply({ content: "❌ They aren't in this server.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        // New members can't send coins right away, so throwaway accounts can't farm /daily for a main.
        const sender = await interaction.guild.members.fetch(interaction.user.id).catch(() => null);
        const tenure = (0, economyRules_1.payTenureRefusal)(sender?.joinedTimestamp ?? null, Date.now(), cfg.payMinMemberHours);
        if (tenure) {
            return interaction.reply({ content: `❌ New members can send coins ${cfg.payMinMemberHours}h after joining. You can pay ${(0, ui_1.waitText)(tenure.readyAt)}.`, flags: discord_js_1.MessageFlags.Ephemeral });
        }
        const tax = (0, economyRules_1.payTax)(amount, cfg.payTaxPercent);
        const taxNote = tax > 0 ? ` They get ${(0, economyLogic_1.formatCoins)(cfg, amount - tax)} after the ${cfg.payTaxPercent}% tax.` : "";
        let confirmed = false;
        if ((0, economyLogic_1.needsPayConfirmation)(amount, cfg)) {
            const answer = await (0, confirmation_1.requestConfirmation)(interaction, {
                content: `Send **${(0, economyLogic_1.formatCoins)(cfg, amount)}** to ${to}?${taxNote} This can't be undone.`,
                confirmLabel: `Pay ${amount.toLocaleString("en-US")}`,
            });
            if (answer !== "confirmed")
                return;
            confirmed = true;
        }
        const fail = async (content) => {
            await (confirmed
                ? interaction.editReply({ content, embeds: [], components: [] })
                : interaction.reply({ content, flags: discord_js_1.MessageFlags.Ephemeral }));
        };
        const locked = await (0, memberLock_1.withMemberLock)(guildId, interaction.user.id, () => (0, economyService_1.economy)().pay(guildId, interaction.user.id, to.id, amount));
        if (!locked.ok)
            return fail(ui_1.STILL_RUNNING);
        const r = locked.value;
        if (!r.ok) {
            return fail(r.reason === "insufficient"
                ? `❌ You only have ${(0, economyLogic_1.formatCoins)(cfg, r.balance)} in your wallet, not enough to send ${(0, economyLogic_1.formatCoins)(cfg, amount)}.`
                : r.reason === "limit"
                    ? `❌ That's over today's sending limit of ${(0, economyLogic_1.formatCoins)(cfg, cfg.payDailyLimit)}. ${r.room > 0 ? `You can send ${(0, economyLogic_1.formatCoins)(cfg, r.room)} more today.` : "You've used it all today."} It resets ${(0, ui_1.waitText)(r.resetsAt)}.`
                    : r.reason === "busy" ? "❌ Your balance changed while that was running. Run it again."
                        : r.reason === "invalid" ? "❌ You can only send a whole number of coins to someone else."
                            : `❌ ${to.username}'s balance is at the maximum, so nothing was sent.`);
        }
        const taxed = r.tax > 0 ? ` (${(0, economyLogic_1.formatCoins)(cfg, r.tax)} tax, ${(0, economyLogic_1.formatCoins)(cfg, r.sent)} received)` : "";
        const embed = (0, ui_1.economyEmbed)(cfg, {
            tone: "ok",
            title: "💸 Payment sent",
            description: `${interaction.user} paid ${to} **${(0, economyLogic_1.formatCoins)(cfg, amount)}**${taxed}.`,
            balance: { wallet: r.from.balance },
            fields: cfg.payDailyLimit > 0 ? [{ name: "Left to send today", value: (0, economyLogic_1.formatCoins)(cfg, sendRoomAfter(cfg.payDailyLimit, r.from.payDay, r.from.payTotal, Date.now())), inline: true }] : [],
        });
        // Only the recipient is pinged, so they notice the payment.
        const mentions = { parse: [], users: [to.id] };
        const announcement = { content: `${to}`, embeds: [embed], allowedMentions: mentions };
        if (confirmed) {
            await interaction.editReply({ content: `✅ Sent. Your wallet: ${(0, economyLogic_1.formatCoins)(cfg, r.from.balance)}.`, components: [] });
            await interaction.followUp(announcement);
        }
        else {
            await interaction.reply(announcement);
        }
    },
    async autocomplete(interaction) {
        if (!interaction.guildId)
            return interaction.respond([]);
        const [cfg, acct] = await Promise.all([(0, economyService_1.economy)().config(interaction.guildId).catch(() => null), (0, economyService_1.economy)().balance(interaction.guildId, interaction.user.id).catch(() => null)]);
        if (!cfg || !acct)
            return interaction.respond([]).catch(() => undefined);
        const room = sendRoomAfter(cfg.payDailyLimit, acct.payDay, acct.payTotal, Date.now());
        const max = Math.min(economyLogic_1.MAX_BALANCE, Number.isFinite(room) ? room : economyLogic_1.MAX_BALANCE);
        await interaction.respond((0, amounts_1.integerAmountChoices)(cfg, { available: acct.balance, min: 1, max: Math.max(1, max), typed: String(interaction.options.getFocused() ?? ""), noun: cfg.currencyName })).catch(() => undefined);
    },
};
/** How much more a member can send today after a payment (UTC day; Infinity with no limit). */
function sendRoomAfter(limit, payDay, payTotal, now) {
    return (0, economyRules_1.payRoomToday)(limit, payDay, payTotal, (0, economyRules_1.utcDay)(now));
}
exports.default = exports.command;
