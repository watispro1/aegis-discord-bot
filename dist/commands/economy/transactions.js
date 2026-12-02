"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.command = exports.TX_NAMES = void 0;
exports.summaryText = summaryText;
exports.transactionLine = transactionLine;
const discord_js_1 = require("discord.js");
const economyService_1 = require("../../services/economyService");
const economyDiscord_1 = require("../../services/economyDiscord");
const economyLogic_1 = require("../../services/economyLogic");
const embedStyle_1 = require("../../utils/embedStyle");
const safeText_1 = require("../../utils/safeText");
const economyPager_1 = require("../../services/economyPager");
const economyHistory_1 = require("../../services/economyHistory");
const economyService_2 = require("../../services/economyService");
const beta_1 = require("./lib/beta");
/** "Earned +1,200 · Spent −300 · Net +900": the summary line for the loaded period. */
function summaryText(cfg, s) {
    const net = s.net === 0 ? (0, economyLogic_1.formatCoins)(cfg, 0) : `${s.net > 0 ? "+" : "−"}${(0, economyLogic_1.formatCoins)(cfg, Math.abs(s.net))}`;
    return `📥 Earned **+${(0, economyLogic_1.formatCoins)(cfg, s.earned)}** · 📤 Spent **−${(0, economyLogic_1.formatCoins)(cfg, s.spent)}** · Net **${net}**`;
}
exports.TX_NAMES = {
    daily: "📅 Daily", weekly: "🗓️ Weekly", work: "💼 Work", crime: "🦹 Crime", crime_fine: "🚓 Crime fine", deposit: "🏦 Deposit",
    withdraw: "👛 Withdrawal", gamble: "🎰 Gamble", pay_in: "📥 Received", pay_out: "📤 Sent", buy: "🛍️ Bought", sell: "💱 Sold",
    use: "✨ Used", refund: "↩️ Refund", admin_give: "➕ Staff gave", admin_take: "➖ Staff took", admin_reset: "♻️ Staff reset",
    rob: "🦹 Robbed someone", robbed: "💸 Was robbed", rob_fine: "🚓 Rob fine", interest: "💹 Interest",
};
/** One history line. Other members are shown as mentions, which never ping (allowedMentions is empty). */
function transactionLine(cfg, t) {
    const sign = t.amount > 0 ? "+" : t.amount < 0 ? "−" : "";
    const amount = t.amount === 0 ? "" : ` **${sign}${(0, economyLogic_1.formatCoins)(cfg, Math.abs(t.amount))}**`;
    const other = t.otherUserId ? ` · <@${t.otherUserId}>` : "";
    const note = t.note && (t.type === "buy" || t.type === "sell" || t.type === "use" || t.type.startsWith("admin_")) ? ` · ${(0, safeText_1.truncate)(t.note, 60)}` : "";
    return `<t:${Math.floor(t.createdAt.getTime() / 1000)}:R> ${exports.TX_NAMES[t.type] ?? t.type}${amount}${other}${note}`;
}
exports.command = {
    data: (0, beta_1.markBeta)(new discord_js_1.SlashCommandBuilder()
        .setName("transactions")
        .setDescription("Your recent coin history in this server (staff can check a member's).")
        .setContexts(discord_js_1.InteractionContextType.Guild)
        .addUserOption(o => o.setName("user").setDescription("Staff (Manage Server): whose history to show"))
        .addStringOption(o => o.setName("type").setDescription("Only one kind of transaction (default: everything)")
        .addChoices(...Object.keys(economyHistory_1.HISTORY_GROUPS).map(v => ({ name: economyHistory_1.HISTORY_GROUPS[v].label, value: v }))))
        .addStringOption(o => o.setName("period").setDescription("How far back (default: everything kept, 90 days)")
        .addChoices(...Object.keys(economyHistory_1.HISTORY_PERIODS).map(v => ({ name: economyHistory_1.HISTORY_PERIODS[v].label, value: v }))))),
    category: "economy",
    guildOnly: true,
    cooldownMs: 3000,
    async execute(interaction) {
        const cfg = await (0, economyDiscord_1.economyGate)(interaction);
        if (!cfg)
            return;
        const user = interaction.options.getUser("user") ?? interaction.user;
        const self = user.id === interaction.user.id;
        // A member's history is private: only they, or staff, can see it.
        if (!self && !interaction.memberPermissions?.has(discord_js_1.PermissionFlagsBits.ManageGuild)) {
            return interaction.reply({ content: "❌ You can only see your own history. Staff with **Manage Server** can check other members.", flags: discord_js_1.MessageFlags.Ephemeral });
        }
        if (user.bot)
            return interaction.reply({ content: "🤖 Bots don't have balances.", flags: discord_js_1.MessageFlags.Ephemeral });
        const typeRaw = interaction.options.getString("type");
        const periodRaw = interaction.options.getString("period");
        const group = (0, economyHistory_1.isHistoryGroup)(typeRaw) ? typeRaw : "all";
        const period = (0, economyHistory_1.isHistoryPeriod)(periodRaw) ? periodRaw : "all";
        const types = economyHistory_1.HISTORY_GROUPS[group].types;
        const rows = await (0, economyService_1.economy)().browseHistory(interaction.guildId, user.id, { types: types ?? undefined, since: (0, economyHistory_1.periodSince)(period, Date.now()) });
        const summary = (0, economyHistory_1.summarizeHistory)(rows);
        const capped = rows.length >= economyService_2.HISTORY_BROWSE_MAX;
        const scope = [group === "all" ? null : economyHistory_1.HISTORY_GROUPS[group].label, economyHistory_1.HISTORY_PERIODS[period].label].filter(Boolean).join(" · ");
        await (0, economyPager_1.runPager)(interaction, {
            prefix: "tx",
            commandName: "transactions",
            pageSize: economyHistory_1.HISTORY_PAGE_SIZE,
            ephemeral: true,
            total: () => rows.length,
            render: (info) => {
                const page = rows.slice(info.start, info.end);
                const embed = new discord_js_1.EmbedBuilder()
                    .setColor(embedStyle_1.COLORS.brand)
                    .setAuthor({ name: `${user.displayName ?? user.username}'s transactions`, iconURL: user.displayAvatarURL() })
                    .setDescription(page.length
                    ? (0, safeText_1.truncate)(`${summaryText(cfg, summary)}\n\n${page.map(t => transactionLine(cfg, t)).join("\n")}`, 4000)
                    : group === "all" && period === "all" ? "No transactions yet." : "No transactions match that filter. Try a longer period or another type.")
                    .setFooter((0, embedStyle_1.footer)(`${scope} · ${rows.length.toLocaleString("en-US")}${capped ? "+" : ""} transaction${rows.length === 1 ? "" : "s"}${capped ? ` (summary covers the newest ${economyService_2.HISTORY_BROWSE_MAX})` : ""}\nPage ${info.page + 1} of ${info.totalPages} · Newest first · bank moves aren't counted as earned or spent`));
                return { embed };
            },
        });
    },
};
exports.default = exports.command;
