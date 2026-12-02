"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.HELP_PAGE_BUDGET = exports.HELP_NAV_IDS = void 0;
exports.helpPageOrder = helpPageOrder;
exports.stepHelpPage = stepHelpPage;
exports.helpCategoryPages = helpCategoryPages;
exports.neighbourLabels = neighbourLabels;
exports.helpNavRow = helpNavRow;
exports.usageExample = usageExample;
/**
 * /help hub navigation: which page comes before and after the one on screen,
 * how a long category splits into pages, and the button row that moves
 * between them. The maths is pure and unit-tested; the row is plain builders.
 */
const discord_js_1 = require("discord.js");
const listPager_1 = require("../../utils/listPager");
/** customIds on the hub (scoped by the hub message, so collectors never clash). */
exports.HELP_NAV_IDS = { prev: "help_nav_prev", home: "help_nav_home", next: "help_nav_next", more: "help_nav_more", browse: "help_nav_browse" };
/** Characters one category page may use in an embed description (Discord allows 4096). */
exports.HELP_PAGE_BUDGET = 3_900;
/** The hub's pages in order: Home, each category the member can use, then Apps. Pure. */
function helpPageOrder(categories, appsPage) {
    return ["all", ...categories.filter(c => c !== "all" && c !== appsPage), appsPage];
}
/** The page `step` places away from `current`, wrapping at both ends. Unknown pages count as Home. Pure. */
function stepHelpPage(order, current, step) {
    if (!order.length)
        return "all";
    const at = Math.max(0, order.indexOf(current));
    return order[(at + step + order.length) % order.length];
}
/** A category's command lines split into pages that each fit one embed. Pure. */
function helpCategoryPages(lines, budget = exports.HELP_PAGE_BUDGET) {
    if (!lines.length)
        return [""];
    return (0, listPager_1.paginateLines)(lines, 50, budget).map(page => page.join("\n"));
}
/** The label of the page after `current` in the order, for the Next button. Pure. */
function neighbourLabels(order, current, label) {
    return { prev: label(stepHelpPage(order, current, -1)), next: label(stepHelpPage(order, current, 1)) };
}
/** ◀ previous category · 🏠 Home · next category ▶ · page x/y (when a category runs long). */
function helpNavRow(opts) {
    const clip = (s) => (s.length > 30 ? `${s.slice(0, 29)}…` : s);
    const row = new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(exports.HELP_NAV_IDS.prev).setLabel(clip(opts.prevLabel)).setEmoji("◀️").setStyle(discord_js_1.ButtonStyle.Secondary), new discord_js_1.ButtonBuilder().setCustomId(exports.HELP_NAV_IDS.home).setLabel("Home").setEmoji("🏠").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(opts.onHome), new discord_js_1.ButtonBuilder().setCustomId(exports.HELP_NAV_IDS.next).setLabel(clip(opts.nextLabel)).setEmoji("▶️").setStyle(discord_js_1.ButtonStyle.Secondary));
    if (opts.pages > 1) {
        row.addComponents(new discord_js_1.ButtonBuilder().setCustomId(exports.HELP_NAV_IDS.more)
            .setLabel(`Page ${opts.page + 1}/${opts.pages}`).setEmoji("📄").setStyle(discord_js_1.ButtonStyle.Primary));
    }
    return row;
}
/** A usage line with every required option filled in as a placeholder, e.g. `/warn user:<user> reason:<reason>`. Pure. */
function usageExample(name, options) {
    const sub = options.find(o => o.type === 1 || o.type === 2);
    if (sub) {
        const leaf = sub.type === 2 ? sub.options?.find(o => o.type === 1) : sub;
        const required = (leaf && "options" in leaf ? leaf.options ?? [] : []).filter(o => o.required);
        const path = sub.type === 2 && leaf ? `${sub.name} ${leaf.name}` : sub.name;
        return `/${name} ${path}${required.map(o => ` ${o.name}:<${o.name}>`).join("")}`;
    }
    return `/${name}${options.filter(o => o.required).map(o => ` ${o.name}:<${o.name}>`).join("")}`;
}
