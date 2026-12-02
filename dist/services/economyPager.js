"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PAGER_TIMEOUT_MS = void 0;
exports.pagerIds = pagerIds;
exports.navButtonSpecs = navButtonSpecs;
exports.navRow = navRow;
exports.disabledRows = disabledRows;
exports.runPager = runPager;
/**
 * Shared paging for the economy commands (/leaderboard, /shop view,
 * /transactions, /inventory): First / Prev / [Jump to me] / Next / Last
 * buttons scoped to the member who ran the command, extra rows (select
 * menus) a command can add, and every component disabled when the
 * collector times out so stale buttons never look clickable.
 */
const discord_js_1 = require("discord.js");
const casePaging_1 = require("./casePaging");
const economyDiscord_1 = require("./economyDiscord");
const collectorGuard_1 = require("../utils/collectorGuard");
exports.PAGER_TIMEOUT_MS = 120_000;
/** Custom IDs for one command run, so two pagers in a channel never cross. */
function pagerIds(prefix, interactionId) {
    const base = `${prefix}_${interactionId}`;
    return { base, first: `${base}_first`, prev: `${base}_prev`, me: `${base}_me`, next: `${base}_next`, last: `${base}_last` };
}
/** Which navigation buttons a page shows, in order, and whether each is disabled. Pure, for tests. */
function navButtonSpecs(info, opts = {}) {
    const jump = (0, casePaging_1.showJumpButtons)(info.totalPages);
    const specs = [];
    if (jump)
        specs.push({ move: "first", disabled: !info.hasPrev });
    specs.push({ move: "prev", disabled: !info.hasPrev });
    if (opts.jumpToMe)
        specs.push({ move: "me", disabled: opts.myPage === null || opts.myPage === undefined || opts.myPage === info.page });
    specs.push({ move: "next", disabled: !info.hasNext });
    if (jump)
        specs.push({ move: "last", disabled: !info.hasNext });
    return specs;
}
const NAV_LOOK = {
    first: { emoji: "⏮️" }, prev: { emoji: "◀️", label: "Prev" }, me: { emoji: "📍", label: "Jump to me" },
    next: { emoji: "▶️", label: "Next" }, last: { emoji: "⏭️" },
};
function navRow(ids, info, opts = {}) {
    return new discord_js_1.ActionRowBuilder().addComponents(navButtonSpecs(info, opts).map(({ move, disabled }) => {
        const b = new discord_js_1.ButtonBuilder().setCustomId(ids[move]).setEmoji(NAV_LOOK[move].emoji).setStyle(move === "me" ? discord_js_1.ButtonStyle.Primary : discord_js_1.ButtonStyle.Secondary).setDisabled(disabled);
        return NAV_LOOK[move].label ? b.setLabel(NAV_LOOK[move].label) : b;
    }));
}
/** A component row as JSON with every component disabled (for the timed-out message). */
function disabledRows(rows) {
    return rows.map(r => {
        const json = r.toJSON();
        return { ...json, components: json.components.map(c => ({ ...c, disabled: true })) };
    });
}
/** Reply with a paged view and drive its buttons until the collector times out. */
async function runPager(interaction, opts) {
    const ids = pagerIds(opts.prefix, interaction.id);
    const moveFor = new Map(["first", "prev", "me", "next", "last"].map(m => [ids[m], m]));
    let page = Math.max(0, opts.startPage ?? 0);
    let lastRows = [];
    const build = async (requested) => {
        const total = await opts.total();
        const info = (0, casePaging_1.pageInfo)(total, requested, opts.pageSize);
        page = info.page;
        const [view, myPage] = await Promise.all([opts.render(info), opts.myPage ? opts.myPage() : Promise.resolve(null)]);
        const rows = [];
        if (info.totalPages > 1 || (opts.myPage && myPage !== null && myPage !== info.page)) {
            rows.push(navRow(ids, info, { jumpToMe: Boolean(opts.myPage), myPage }));
        }
        rows.push(...(view.extraRows ?? []).slice(0, 5 - rows.length));
        lastRows = rows;
        return { embeds: [view.embed], components: rows, allowedMentions: economyDiscord_1.NO_PINGS };
    };
    const first = await build(page);
    const response = await interaction.reply({ ...first, ...(opts.ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}), withResponse: true });
    const message = response.resource?.message;
    if (!message || first.components.length === 0)
        return;
    const collector = message.createMessageComponentCollector({
        time: exports.PAGER_TIMEOUT_MS,
        filter: (i) => i.customId.startsWith(ids.base),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)(opts.prefix, i, async () => {
        if (i.user.id !== interaction.user.id) {
            await i.reply({ content: `❌ Only the person who ran \`/${opts.commandName}\` can use these buttons. Run it yourself to get your own.`, flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        const move = moveFor.get(i.customId);
        if (move) {
            const total = await opts.total();
            const target = move === "me" ? (await opts.myPage?.()) ?? page : (0, casePaging_1.movePage)(page, move, total, opts.pageSize);
            await i.update(await build(target));
            return;
        }
        if (!opts.onExtra)
            return;
        const refresh = async () => { await interaction.editReply(await build(page)).catch(() => null); };
        const next = await opts.onExtra(i, page, refresh);
        if (next === "handled")
            return;
        await i.update(await build(next === "keep" ? page : next));
    }));
    collector.on("end", () => {
        interaction.editReply({ components: disabledRows(lastRows) }).catch(() => null);
    });
}
