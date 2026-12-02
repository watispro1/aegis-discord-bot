"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.summaryStrip = summaryStrip;
exports.pill = pill;
exports.listTools = listTools;
exports.rowAttrs = rowAttrs;
exports.listFoot = listFoot;
exports.pagedTable = pagedTable;
exports.helpPanel = helpPanel;
exports.sectionJump = sectionJump;
exports.countBy = countBy;
exports.soonest = soonest;
exports.usage = usage;
/**
 * Building blocks for the module pages (cases, appeals, ModMail, automation,
 * economy, Incident Mode…): a summary strip, status pills, a list toolbar
 * (search, filter chips, sort, "show more"), help panels and an on-page jump
 * list. Styled by theme/dashboardModulePages.ts; the toolbar is driven by
 * clientModulePages.ts and every list still shows in full without JavaScript.
 * No inline styles, scripts or handlers.
 */
const pages_1 = require("../../pages");
function fmtValue(v) {
    return typeof v === "number" ? v.toLocaleString("en-US") : v;
}
/** The page's summary strip: one bordered band of figures, like the overview's. */
function summaryStrip(items, label = "Summary") {
    if (!items.length)
        return "";
    const cell = (i) => {
        const stat = `<div class="stat${i.tone ? ` stat-${i.tone}` : ""}"><dt>${(0, pages_1.escapeHtml)(i.label)}</dt><dd>${i.html ?? (0, pages_1.escapeHtml)(fmtValue(i.value))}</dd>${i.hint ? `<dd class="stat-hint">${(0, pages_1.escapeHtml)(i.hint)}</dd>` : ""}</div>`;
        return i.href ? `<a class="stat-link" href="${(0, pages_1.escapeHtml)(i.href)}">${stat}</a>` : stat;
    };
    return `<dl class="stat-grid module-stats" aria-label="${(0, pages_1.escapeHtml)(label)}">${items.map(cell).join("")}</dl>`;
}
/** A small coloured status label. */
function pill(label, tone = "info") {
    return `<span class="pill pill-${tone}">${(0, pages_1.escapeHtml)(label)}</span>`;
}
/**
 * Toolbar for table #id: a search box (the existing data-filter-target filter),
 * optional filter chips matching each row's data-chip-value, and an optional
 * sort menu ("key:asc" / "key:desc" over each row's data-sort-key).
 */
function listTools(id, o) {
    const i = (0, pages_1.escapeHtml)(id);
    const total = o.chips?.reduce((n, c) => n + (c.count ?? 0), 0);
    const chips = o.chips?.length
        ? `<div class="chip-row" role="group" aria-label="${(0, pages_1.escapeHtml)(o.chipLabel ?? "Show")}">
      <button type="button" class="chip" data-chip-for="${i}" data-chip="" aria-pressed="true">All${total !== undefined ? ` <span class="chip-count">${total}</span>` : ""}</button>
      ${o.chips.map(c => `<button type="button" class="chip" data-chip-for="${i}" data-chip="${(0, pages_1.escapeHtml)(c.value)}" aria-pressed="false">${(0, pages_1.escapeHtml)(c.label)}${c.count !== undefined ? ` <span class="chip-count">${c.count}</span>` : ""}</button>`).join("")}
    </div>`
        : "";
    const sort = o.sorts?.length
        ? `<span class="list-sort"><label for="sort-${i}">Sort</label>
      <select id="sort-${i}" data-sort-target="${i}"><option value="">As listed</option>${o.sorts.map(s => `<option value="${(0, pages_1.escapeHtml)(s.value)}">${(0, pages_1.escapeHtml)(s.label)}</option>`).join("")}</select></span>`
        : "";
    return `<div class="list-tools table-tools">
    <label class="visually-hidden" for="filter-${i}">${(0, pages_1.escapeHtml)(o.search)}</label>
    <input class="table-search" type="search" id="filter-${i}" placeholder="${(0, pages_1.escapeHtml)(o.search)}" data-filter-target="${i}" autocomplete="off">
    ${sort}
    <span class="faint" data-filter-count="${i}" aria-live="polite"></span>
    ${chips}
  </div>`;
}
/** Row attributes for listTools: the chip value and the sort keys. */
function rowAttrs(chip, sort = {}) {
    const parts = [];
    if (chip !== null)
        parts.push(` data-chip-value="${(0, pages_1.escapeHtml)(chip)}"`);
    for (const [k, v] of Object.entries(sort)) {
        if (v === null || v === undefined)
            continue;
        parts.push(` data-sort-${(0, pages_1.escapeHtml)(k.toLowerCase().replace(/[^a-z0-9-]/g, ""))}="${(0, pages_1.escapeHtml)(String(v))}"`);
    }
    return parts.join("");
}
/** The "Show more" button and the "nothing matches" line that follow a list built with listTools. */
function listFoot(id, emptyText = "Nothing matches. Clear the search or pick another filter.") {
    const i = (0, pages_1.escapeHtml)(id);
    return `<p class="muted list-empty" data-list-empty="${i}" hidden>${(0, pages_1.escapeHtml)(emptyText)}</p>
  <button type="button" class="btn ghost sm list-more" data-more-for="${i}" hidden>Show more</button>`;
}
/** Table attributes for "show more" paging in the browser; every row is still sent. */
function pagedTable(pageSize = 20) {
    return ` data-filterable data-page-size="${Math.max(1, Math.floor(pageSize))}"`;
}
/** Collapsible "How this works" notes. Descriptions may hold trusted markup (code tags). */
function helpPanel(title, items, open = false) {
    return `<details class="help-panel"${open ? " open" : ""}><summary>${(0, pages_1.escapeHtml)(title)}</summary>
    <dl>${items.map(([t, d]) => `<dt>${(0, pages_1.escapeHtml)(t)}</dt><dd>${d}</dd>`).join("")}</dl></details>`;
}
/** A jump list for long pages: [anchor id, label]. */
function sectionJump(links) {
    return `<nav class="section-jump" aria-label="On this page"><ul>${links.map(([id, label]) => `<li><a href="#${(0, pages_1.escapeHtml)(id)}">${(0, pages_1.escapeHtml)(label)}</a></li>`).join("")}</ul></nav>`;
}
/** Counts rows by a key, keeping the order keys first appear in. */
function countBy(rows, key) {
    const m = new Map();
    for (const r of rows) {
        const k = key(r);
        m.set(k, (m.get(k) ?? 0) + 1);
    }
    return m;
}
/** The earliest date in a list, or null. */
function soonest(dates) {
    let best = null;
    for (const d of dates)
        if (d && !Number.isNaN(d.getTime()) && (!best || d < best))
            best = d;
    return best;
}
/** "3 of 25 used": a share for the summary strip, with a warning tone near the limit. */
function usage(used, max) {
    const share = max > 0 ? used / max : 0;
    return { label: "Used", value: `${used} / ${max}`, tone: share >= 1 ? "bad" : share >= 0.8 ? "warn" : "ok", hint: share >= 1 ? "At the limit" : `${Math.max(0, max - used)} left` };
}
