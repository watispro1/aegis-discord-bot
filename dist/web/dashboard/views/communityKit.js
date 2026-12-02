"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.cardTools = cardTools;
exports.cardList = cardList;
exports.cardFoot = cardFoot;
exports.epoch = epoch;
exports.scheduleLine = scheduleLine;
/**
 * Card-list tools for the community pages (polls, suggestions…): the same
 * search / filter chips / sort / "show more" toolbar as moduleKit.listTools,
 * but over a <ul> of cards instead of table rows. Driven by
 * clientCommunityPages.ts; without JavaScript every card is shown as sent and
 * the toolbar is hidden. No inline styles, scripts or handlers.
 */
const pages_1 = require("../../pages");
function cardTools(id, o) {
    const i = (0, pages_1.escapeHtml)(id);
    const total = o.chips?.reduce((n, c) => n + (c.count ?? 0), 0);
    const chip = (value, label, count, on) => `<button type="button" class="chip" data-cl-chip-for="${i}" data-cl-chip="${(0, pages_1.escapeHtml)(value)}" aria-pressed="${on}">${(0, pages_1.escapeHtml)(label)}${count !== undefined ? ` <span class="chip-count">${count}</span>` : ""}</button>`;
    const chips = o.chips?.length
        ? `<div class="chip-row" role="group" aria-label="${(0, pages_1.escapeHtml)(o.chipLabel ?? "Show")}">${chip("", "All", total, true)}${o.chips.map(c => chip(c.value, c.label, c.count, false)).join("")}</div>`
        : "";
    const sort = o.sorts?.length
        ? `<span class="list-sort"><label for="cl-sort-${i}">Sort</label>
      <select id="cl-sort-${i}" data-cl-sort="${i}"><option value="">As listed</option>${o.sorts.map(s => `<option value="${(0, pages_1.escapeHtml)(s.value)}">${(0, pages_1.escapeHtml)(s.label)}</option>`).join("")}</select></span>`
        : "";
    return `<div class="list-tools card-tools">
    <label class="visually-hidden" for="cl-q-${i}">${(0, pages_1.escapeHtml)(o.search)}</label>
    <input class="table-search" type="search" id="cl-q-${i}" placeholder="${(0, pages_1.escapeHtml)(o.search)}" data-cl-search="${i}" autocomplete="off">
    ${sort}
    <span class="faint" data-cl-count="${i}" aria-live="polite"></span>
    ${chips}
  </div>`;
}
/** Attributes for a <ul> driven by cardTools: its page size for "show more". */
function cardList(pageSize = 10) {
    return ` data-card-list data-page-size="${Math.max(1, Math.floor(pageSize))}"`;
}
/** The "nothing matches" line and "Show more" button after a card list. */
function cardFoot(id, emptyText = "Nothing matches. Clear the search or pick another filter.") {
    const i = (0, pages_1.escapeHtml)(id);
    return `<p class="muted list-empty" data-cl-empty="${i}" hidden>${(0, pages_1.escapeHtml)(emptyText)}</p>
  <button type="button" class="btn ghost sm list-more" data-cl-more="${i}" hidden>Show more</button>`;
}
/** Whole seconds since the epoch for sort keys, or null. */
function epoch(d) {
    return d && !Number.isNaN(d.getTime()) ? Math.floor(d.getTime() / 1000) : null;
}
/** "Mondays at 09:00 UTC" from raw form values; null when a value is out of range. */
function scheduleLine(day, hour, timezone, days) {
    if (!Number.isInteger(day) || day < 0 || day >= days.length)
        return null;
    if (!Number.isInteger(hour) || hour < 0 || hour > 23)
        return null;
    const tz = timezone.trim() || "UTC";
    return `${days[day]}s at ${String(hour).padStart(2, "0")}:00 ${tz}`;
}
