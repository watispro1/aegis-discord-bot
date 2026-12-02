"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isShopShow = exports.isShopSort = exports.SHOP_SHOW_LABEL = exports.SHOP_SORT_LABEL = exports.SHOP_PAGE_SIZE = void 0;
exports.roleSummary = roleSummary;
exports.stockText = stockText;
exports.shopItemLine = shopItemLine;
exports.arrangeShop = arrangeShop;
exports.buyChoices = buyChoices;
exports.shopFooter = shopFooter;
exports.inventorySellValue = inventorySellValue;
/**
 * Pure helpers for /shop view: item lines, sorting and filtering, and the
 * shortcut-menu choices. Kept free of Discord calls so they are tested directly.
 */
const economyLogic_1 = require("./economyLogic");
const economyProgress_1 = require("./economyProgress");
const economyRules_1 = require("./economyRules");
exports.SHOP_PAGE_SIZE = 6;
exports.SHOP_SORT_LABEL = { price_asc: "Price: low to high", price_desc: "Price: high to low", name: "Name: A to Z" };
exports.SHOP_SHOW_LABEL = { all: "All items", affordable: "Only what I can afford", in_stock: "In stock only" };
const isShopSort = (v) => v === "price_asc" || v === "price_desc" || v === "name";
exports.isShopSort = isShopSort;
const isShopShow = (v) => v === "all" || v === "affordable" || v === "in_stock";
exports.isShopShow = isShopShow;
/** " · gives @Role for 24h on /use": what a role or effect item does. */
function roleSummary(i) {
    if (i.effect)
        return ` · ${(0, economyProgress_1.effectSummary)(i.effect, i.effectHours ?? 0, i.effectPercent ?? null)} on \`/use\``;
    if (!i.roleId)
        return "";
    return ` · gives <@&${i.roleId}>${i.roleDurationHours ? ` for ${i.roleDurationHours}h` : ""}${i.useToGrant ? " on `/use`" : ""}`;
}
function stockText(stock) {
    return stock === null ? "" : stock === 0 ? " · **sold out**" : ` · ${stock.toLocaleString("en-US")} left`;
}
/** One item in the shop list; with a balance, unaffordable items are marked. */
function shopItemLine(cfg, i, balance) {
    const limit = i.perUserLimit === null ? "" : ` · max ${i.perUserLimit} each`;
    const mark = balance === undefined || i.stock === 0 ? "" : balance >= i.price ? "✅ " : "🔒 ";
    return `${mark}**${i.name}** · ${(0, economyLogic_1.formatCoins)(cfg, i.price)}${roleSummary(i)}${stockText(i.stock)}${limit}${i.description ? `\n> ${i.description}` : ""}`;
}
/** Sort and filter the shop for one viewer. Sold-out items sink to the bottom unless sorting by name. */
function arrangeShop(items, opts = {}) {
    const sort = opts.sort ?? "price_asc";
    const show = opts.show ?? "all";
    const balance = opts.balance ?? 0;
    const kept = items.filter(i => show === "all" ? true : show === "in_stock" ? i.stock !== 0 : i.stock !== 0 && i.price <= balance);
    const byName = (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" });
    return kept.slice().sort((a, b) => {
        if (sort === "name")
            return byName(a, b);
        const soldOut = Number(a.stock === 0) - Number(b.stock === 0);
        if (soldOut)
            return soldOut;
        return (sort === "price_desc" ? b.price - a.price : a.price - b.price) || byName(a, b);
    });
}
/** Items on a page a member can pick to buy: not sold out. Discord allows at most 25 options. */
function buyChoices(cfg, items, balance) {
    return items.filter(i => i.stock !== 0).slice(0, 25).map(i => ({
        label: i.name.slice(0, 100),
        value: i.id,
        description: `${(0, economyLogic_1.formatCoins)(cfg, i.price)}${i.price > balance ? " · can't afford yet" : ""}${stockText(i.stock).replace(/\*\*/g, "")}`.slice(0, 100),
    }));
}
/** Shop footer: how many are shown and what the viewer has to spend. */
function shopFooter(cfg, shown, total, balance, show) {
    const count = shown === total ? `${total} item${total === 1 ? "" : "s"}` : `${shown} of ${total} items (${exports.SHOP_SHOW_LABEL[show].toLowerCase()})`;
    return `${count} · Your wallet: ${(0, economyLogic_1.formatCoins)(cfg, balance)}`;
}
/** What an inventory item sells back for, or null when it can't be sold (selling off, item gone, role already given). */
function inventorySellValue(item, sellPercent) {
    return item ? (0, economyRules_1.sellPrice)(item, sellPercent) : null;
}
