"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIST_PAGER_IDLE_MS = exports.PAGE_CHAR_BUDGET = void 0;
exports.paginateLines = paginateLines;
exports.pickPage = pickPage;
exports.replyPagedList = replyPagedList;
/**
 * A small paged list for long, read-only lists (a role's members, a server's
 * roles or emojis, a user's reminders). The page maths is pure and tested;
 * `replyPagedList` replies with an embed and ◀ ▶ buttons that only the person
 * who asked can press, and drops the buttons after two minutes.
 */
const discord_js_1 = require("discord.js");
const collectorGuard_1 = require("./collectorGuard");
const embedStyle_1 = require("./embedStyle");
/** Discord's embed description limit is 4096; stay well under it. */
exports.PAGE_CHAR_BUDGET = 3_800;
exports.LIST_PAGER_IDLE_MS = 120_000;
/**
 * Split lines into pages of at most `perPage` lines and `charBudget`
 * characters each (a line longer than the budget is cut). Pure.
 */
function paginateLines(lines, perPage = 20, charBudget = exports.PAGE_CHAR_BUDGET) {
    const size = Math.max(1, Math.floor(perPage));
    const pages = [];
    let current = [];
    let chars = 0;
    for (const raw of lines) {
        const line = raw.length > charBudget ? `${raw.slice(0, charBudget - 1)}…` : raw;
        const cost = line.length + 1;
        if (current.length >= size || (current.length > 0 && chars + cost > charBudget)) {
            pages.push(current);
            current = [];
            chars = 0;
        }
        current.push(line);
        chars += cost;
    }
    if (current.length || pages.length === 0)
        pages.push(current);
    return pages;
}
/** The page to show, clamped to the range. Pure. */
function pickPage(pages, requested) {
    const totalPages = Math.max(1, pages.length);
    const page = Math.min(Math.max(0, Math.floor(requested) || 0), totalPages - 1);
    return { lines: pages[page] ?? [], page, totalPages };
}
function renderPage(opts, pages, page, idPrefix) {
    const view = pickPage(pages, page);
    const body = view.lines.length ? view.lines.join("\n") : (opts.empty ?? "Nothing to show.");
    const embed = new discord_js_1.EmbedBuilder()
        .setColor(opts.color ?? embedStyle_1.COLORS.brand)
        .setTitle(opts.title.slice(0, 256))
        .setDescription(`${opts.header ? `${opts.header}\n\n` : ""}${body}`.slice(0, 4096))
        .setFooter((0, embedStyle_1.footer)([view.totalPages > 1 ? `Page ${view.page + 1}/${view.totalPages}` : "", opts.note ?? ""].filter(Boolean).join(" · ")));
    const components = view.totalPages > 1
        ? [new discord_js_1.ActionRowBuilder().addComponents(new discord_js_1.ButtonBuilder().setCustomId(`${idPrefix}:prev`).setEmoji("◀️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(view.page === 0), new discord_js_1.ButtonBuilder().setCustomId(`${idPrefix}:pos`).setLabel(`${view.page + 1} / ${view.totalPages}`).setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(true), new discord_js_1.ButtonBuilder().setCustomId(`${idPrefix}:next`).setEmoji("▶️").setStyle(discord_js_1.ButtonStyle.Secondary).setDisabled(view.page >= view.totalPages - 1))]
        : [];
    return { embeds: [embed], components, page: view.page };
}
/**
 * Reply (or follow up, when the interaction was already answered) with a
 * paged list. Only `interaction.user` can turn the pages.
 */
async function replyPagedList(interaction, opts) {
    const pages = paginateLines(opts.lines, opts.perPage ?? 20);
    const idPrefix = `lpage_${interaction.id}`;
    let page = 0;
    const first = renderPage(opts, pages, page, idPrefix);
    const base = { embeds: first.embeds, components: first.components, allowedMentions: { parse: [] } };
    const payload = { ...base, ...(opts.ephemeral ? { flags: discord_js_1.MessageFlags.Ephemeral } : {}) };
    let message;
    // A deferred reply already chose its visibility when it was deferred.
    if (interaction.deferred && !interaction.replied)
        message = await interaction.editReply(base);
    else if (interaction.replied)
        message = await interaction.followUp(payload);
    else
        message = (await interaction.reply({ ...payload, withResponse: true })).resource.message;
    if (pages.length <= 1 || !message)
        return;
    const collector = message.createMessageComponentCollector({
        componentType: discord_js_1.ComponentType.Button,
        idle: exports.LIST_PAGER_IDLE_MS,
        filter: (i) => i.customId.startsWith(idPrefix),
    });
    collector.on("collect", (i) => (0, collectorGuard_1.guardCollect)("list-pager", i, async () => {
        if (i.user.id !== interaction.user.id) {
            await i.reply({ content: "Run the command yourself to page through this list.", flags: discord_js_1.MessageFlags.Ephemeral });
            return;
        }
        page += i.customId.endsWith(":next") ? 1 : -1;
        const next = renderPage(opts, pages, page, idPrefix);
        page = next.page;
        await i.update({ embeds: next.embeds, components: next.components });
    }));
    collector.on("end", () => {
        // Works for ephemeral replies and follow-ups too, unlike message.edit().
        interaction.webhook.editMessage(message, { components: [] }).catch(() => null);
    });
}
