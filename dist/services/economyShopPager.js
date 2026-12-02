"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.runShopView = runShopView;
/**
 * The interactive /shop view: paged item list, sort and "show" menus, and a
 * Buy menu for the items on the page. A purchase from the menu asks the
 * member to confirm privately, then runs the same guarded buy as /shop buy.
 */
const discord_js_1 = require("discord.js");
const economyService_1 = require("./economyService");
const economyDiscord_1 = require("./economyDiscord");
const economyPager_1 = require("./economyPager");
const economyItemActions_1 = require("./economyItemActions");
const economyShopView_1 = require("./economyShopView");
const embedStyle_1 = require("../utils/embedStyle");
async function runShopView(interaction, cfg, start) {
    const guild = interaction.guild;
    const userId = interaction.user.id;
    let { sort, show } = start;
    let all = [];
    let list = [];
    let balance = 0;
    const base = `shop_${interaction.id}`;
    const ids = { buy: `${base}_xbuy`, sort: `${base}_xsort`, show: `${base}_xshow` };
    const load = async () => {
        const [items, acct] = await Promise.all([(0, economyService_1.economy)().items(guild.id), (0, economyService_1.economy)().balance(guild.id, userId)]);
        all = items;
        balance = acct.balance;
        list = (0, economyShopView_1.arrangeShop)(all, { sort, show, balance });
        return list.length;
    };
    await (0, economyPager_1.runPager)(interaction, {
        prefix: "shop",
        commandName: "shop view",
        pageSize: economyShopView_1.SHOP_PAGE_SIZE,
        total: load,
        render: (info) => {
            const page = list.slice(info.start, info.end);
            const empty = all.length === 0
                ? "The shop is empty. Staff can add items with `/shop add` or on the dashboard."
                : show === "affordable" ? "Nothing here fits your wallet yet. Earn more with `/work` or `/daily`, or show all items."
                    : "Everything is sold out right now.";
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.brand)
                .setTitle(`🛒 ${guild.name} shop`)
                .setDescription(page.length ? page.map(i => (0, economyShopView_1.shopItemLine)(cfg, i, balance)).join("\n\n") : empty)
                .setFooter((0, embedStyle_1.footer)(`${(0, economyShopView_1.shopFooter)(cfg, list.length, all.length, balance, show)}\nPage ${info.page + 1} of ${info.totalPages} · ✅ you can afford · 🔒 not yet`));
            const extraRows = [];
            const choices = (0, economyShopView_1.buyChoices)(cfg, page, balance);
            if (choices.length) {
                extraRows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder().setCustomId(ids.buy).setPlaceholder("🛍️ Buy an item from this page…").addOptions(choices)));
            }
            if (all.length > 1) {
                extraRows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder().setCustomId(ids.sort).setPlaceholder("Sort").addOptions(Object.keys(economyShopView_1.SHOP_SORT_LABEL).map(v => ({ label: economyShopView_1.SHOP_SORT_LABEL[v], value: v, default: v === sort })))));
                extraRows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder().setCustomId(ids.show).setPlaceholder("Show").addOptions(Object.keys(economyShopView_1.SHOP_SHOW_LABEL).map(v => ({ label: economyShopView_1.SHOP_SHOW_LABEL[v], value: v, default: v === show })))));
            }
            return { embed, extraRows };
        },
        onExtra: async (i, _page, refresh) => {
            if (!i.isStringSelectMenu())
                return "keep";
            const value = i.values[0];
            if (i.customId === ids.sort && (0, economyShopView_1.isShopSort)(value)) {
                sort = value;
                return 0;
            }
            if (i.customId === ids.show && (0, economyShopView_1.isShopShow)(value)) {
                show = value;
                return 0;
            }
            if (i.customId !== ids.buy)
                return "keep";
            const item = all.find(x => x.id === value);
            if (!item) {
                await i.reply({ content: "❌ That item isn't in the shop any more.", flags: discord_js_1.MessageFlags.Ephemeral });
                return "handled";
            }
            const wallet = (await (0, economyService_1.economy)().balance(guild.id, userId)).balance;
            if (wallet < item.price) {
                await i.reply({ content: `❌ ${(0, economyItemActions_1.buyPrompt)(cfg, item, wallet)}`, flags: discord_js_1.MessageFlags.Ephemeral, allowedMentions: economyDiscord_1.NO_PINGS });
                return "handled";
            }
            const result = await (0, economyItemActions_1.confirmShortcut)(i, (0, economyItemActions_1.buyPrompt)(cfg, item, wallet), `Buy for ${item.price.toLocaleString("en-US")}`, () => (0, economyItemActions_1.whileEnabled)(guild.id, () => (0, economyItemActions_1.buyAction)(guild, userId, interaction.channelId, item.id, cfg)));
            // A role grant is worth announcing like /shop buy does; everything else stays private.
            if (result?.ok && !result.ephemeral && item.roleId && !item.useToGrant) {
                await i.followUp({ content: result.content, allowedMentions: economyDiscord_1.NO_PINGS }).catch(() => null);
            }
            if (result)
                await refresh();
            return "handled";
        },
    });
}
