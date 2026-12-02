"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.INVENTORY_PAGE_SIZE = void 0;
exports.inventoryEntries = inventoryEntries;
exports.inventoryLine = inventoryLine;
exports.inventoryWorth = inventoryWorth;
exports.runInventory = runInventory;
/**
 * The interactive /inventory: paged items with what each sells back for,
 * the total sell value, and (on your own inventory) Use and Sell menus that
 * confirm privately and then run the same guarded actions as /use and
 * /shop sell.
 */
const discord_js_1 = require("discord.js");
const economyService_1 = require("./economyService");
const economyDiscord_1 = require("./economyDiscord");
const economyLogic_1 = require("./economyLogic");
const economyPager_1 = require("./economyPager");
const economyItemActions_1 = require("./economyItemActions");
const economyShopView_1 = require("./economyShopView");
const embedStyle_1 = require("../utils/embedStyle");
exports.INVENTORY_PAGE_SIZE = 8;
/** Pair inventory rows with the shop items they came from. Pure, for tests. */
function inventoryEntries(rows, items, sellPercent) {
    const byId = new Map(items.map(i => [i.id, i]));
    return rows.map(row => {
        const item = byId.get(row.itemId);
        return { row, item, sellEach: (0, economyShopView_1.inventorySellValue)(item, sellPercent), usable: Boolean(item && (item.effect || (item.roleId && item.useToGrant))) };
    });
}
function inventoryLine(cfg, e) {
    const role = e.row.roleId ? ` · <@&${e.row.roleId}>` : "";
    const sell = e.sellEach === null ? "" : ` · sells for ${(0, economyLogic_1.formatCoins)(cfg, e.sellEach)}${e.row.quantity > 1 ? " each" : ""}`;
    return `• **${e.row.name}** ×${e.row.quantity.toLocaleString("en-US")}${role}${e.usable ? " · usable" : ""}${sell}`;
}
/** Everything sellable, sold back right now. */
function inventoryWorth(entries) {
    return entries.reduce((n, e) => n + (e.sellEach ?? 0) * e.row.quantity, 0);
}
async function runInventory(interaction, cfg, user) {
    const guild = interaction.guild;
    const self = user.id === interaction.user.id;
    const ids = { use: `inv_${interaction.id}_xuse`, sell: `inv_${interaction.id}_xsell` };
    let entries = [];
    await (0, economyPager_1.runPager)(interaction, {
        prefix: "inv",
        commandName: "inventory",
        pageSize: exports.INVENTORY_PAGE_SIZE,
        total: async () => {
            const [rows, items] = await Promise.all([(0, economyService_1.economy)().inventory(guild.id, user.id), (0, economyService_1.economy)().items(guild.id)]);
            entries = inventoryEntries(rows, items, cfg.shopSellPercent);
            return entries.length;
        },
        render: (info) => {
            const page = entries.slice(info.start, info.end);
            const count = entries.reduce((n, e) => n + e.row.quantity, 0);
            const worth = inventoryWorth(entries);
            const embed = new discord_js_1.EmbedBuilder()
                .setColor(embedStyle_1.COLORS.brand)
                .setAuthor({ name: `${user.displayName ?? user.username}'s inventory`, iconURL: user.displayAvatarURL() })
                .setDescription(page.length ? page.map(e => inventoryLine(cfg, e)).join("\n") : "Nothing here yet. Browse the shop with `/shop view`.")
                .setFooter((0, embedStyle_1.footer)(`${count.toLocaleString("en-US")} item(s)${worth > 0 ? ` · sells for ${(0, economyLogic_1.formatCoins)(cfg, worth)} in total` : ""}${info.totalPages > 1 ? ` · Page ${info.page + 1} of ${info.totalPages}` : ""}`));
            if (page.length && self) {
                embed.addFields({ name: "Use or sell", value: `Pick from the menus below, or run \`/use\` and \`/shop sell\`. Selling returns ${cfg.shopSellPercent}% of the price${cfg.shopSellPercent > 0 ? "" : " (selling is off)"}.` });
            }
            const extraRows = [];
            if (self) {
                const usable = page.filter(e => e.usable).slice(0, 25);
                const sellable = page.filter(e => e.sellEach !== null).slice(0, 25);
                if (usable.length)
                    extraRows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder().setCustomId(ids.use).setPlaceholder("✨ Use an item…")
                        .addOptions(usable.map(e => ({ label: e.row.name.slice(0, 100), value: e.row.itemId, description: `You have ${e.row.quantity}` })))));
                if (sellable.length)
                    extraRows.push(new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.StringSelectMenuBuilder().setCustomId(ids.sell).setPlaceholder("💱 Sell one…")
                        .addOptions(sellable.map(e => ({ label: e.row.name.slice(0, 100), value: e.row.itemId, description: `Sells for ${(0, economyLogic_1.formatCoins)(cfg, e.sellEach)}`.slice(0, 100) })))));
            }
            return { embed, extraRows };
        },
        onExtra: async (i, _page, refresh) => {
            if (!i.isStringSelectMenu() || !self)
                return "keep";
            const entry = entries.find(e => e.row.itemId === i.values[0]);
            if (!entry)
                return "keep";
            const selling = i.customId === ids.sell;
            const prompt = selling
                ? `Sell one **${entry.row.name}** for ${(0, economyLogic_1.formatCoins)(cfg, entry.sellEach ?? 0)}?`
                : `Use one **${entry.row.name}** now?`;
            const result = await (0, economyItemActions_1.confirmShortcut)(i, prompt, selling ? "Sell" : "Use", () => (0, economyItemActions_1.whileEnabled)(guild.id, () => selling ? (0, economyItemActions_1.sellAction)(guild.id, user.id, entry.row.itemId, cfg) : (0, economyItemActions_1.useAction)(guild, user.id, interaction.channelId, entry.row.itemId)));
            // A role from /use is announced like /use does; effects and sales stay private.
            if (result?.ok && !result.ephemeral)
                await i.followUp({ content: result.content, allowedMentions: economyDiscord_1.NO_PINGS }).catch(() => null);
            if (result)
                await refresh();
            return "handled";
        },
    });
}
