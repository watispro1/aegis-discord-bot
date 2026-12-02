"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.errorSummary = errorSummary;
exports.permissionNote = permissionNote;
exports.pagerNav = pagerNav;
exports.modulePage = modulePage;
exports.tableFilter = tableFilter;
exports.actionButton = actionButton;
const layout_1 = require("./layout");
const pages_1 = require("../../pages");
/* Shared bits for the newer pages */
function errorSummary(errors, prefix = "f-") {
    // prefix matches the Form's id prefix: "f-" + its own prefix.
    const keys = Object.keys(errors);
    if (!keys.length)
        return "";
    return `<div class="error-summary" role="alert" tabindex="-1" data-error-summary>
      <h2>Nothing was changed. Fix ${keys.length === 1 ? "this" : "these"} first:</h2>
      <ul>${keys.map(k => `<li><a href="#${prefix}${(0, pages_1.escapeHtml)(k)}">${(0, pages_1.escapeHtml)(errors[k])}</a></li>`).join("")}</ul>
    </div>`;
}
function permissionNote(missing) {
    return missing
        ? `<p class="callout warn">You need <strong>${(0, pages_1.escapeHtml)(missing)}</strong> in this server for this, the same as the slash command. You can look, but the buttons will be refused.</p>`
        : "";
}
function pagerNav(base, query, page, pages, total, noun) {
    if (pages <= 1)
        return `<p class="muted">${total.toLocaleString("en-US")} ${noun}${total === 1 ? "" : "s"}.</p>`;
    return `<nav class="pager" aria-label="Pages">
      <span>Page ${page} of ${pages}, ${total.toLocaleString("en-US")} ${noun}s</span>
      <span class="btn-row">
        ${page > 1 ? `<a class="btn ghost sm" href="${base}${(0, pages_1.escapeHtml)(query(page - 1))}" rel="prev">Newer</a>` : ""}
        ${page < pages ? `<a class="btn ghost sm" href="${base}${(0, pages_1.escapeHtml)(query(page + 1))}" rel="next">Older</a>` : ""}
      </span>
    </nav>`;
}
/** A module page inside the sidebar shell, with the usual breadcrumb. */
function modulePage(cfg, ctx, o) {
    const g = ctx.guild;
    return (0, layout_1.shell)(cfg, {
        title: `${o.title}, ${g.name}`,
        path: o.path,
        viewer: ctx.viewer,
        guild: ctx,
        active: o.active,
        extraScripts: o.extraScripts,
        body: `${(0, layout_1.head)(o.title, o.lead, [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], [o.title, null]])}${o.body}`,
    });
}
/** A search box that filters the rows of table #id as you type (dashboard.js); harmless without JavaScript. */
function tableFilter(id, label) {
    return `<div class="table-tools"><label class="visually-hidden" for="filter-${(0, pages_1.escapeHtml)(id)}">${(0, pages_1.escapeHtml)(label)}</label>
    <input class="table-search" type="search" id="filter-${(0, pages_1.escapeHtml)(id)}" placeholder="${(0, pages_1.escapeHtml)(label)}" data-filter-target="${(0, pages_1.escapeHtml)(id)}" autocomplete="off">
    <span class="faint" data-filter-count="${(0, pages_1.escapeHtml)(id)}" aria-live="polite"></span></div>`;
}
/** A one-button POST form (toggle, delete, end…), optionally confirmed in a dialog. */
function actionButton(action, csrf, label, o = {}) {
    const hidden = Object.entries(o.fields ?? {}).map(([k, v]) => `<input type="hidden" name="${(0, pages_1.escapeHtml)(k)}" value="${(0, pages_1.escapeHtml)(v)}">`).join("");
    return `<form class="inline-form" method="post" action="${(0, pages_1.escapeHtml)(action)}"${o.confirm ? ` data-confirm="${(0, pages_1.escapeHtml)(o.confirm)}"` : ""}>
    <input type="hidden" name="_csrf" value="${(0, pages_1.escapeHtml)(csrf)}">${hidden}
    <button class="btn sm${o.danger ? " danger" : o.ghost === false ? "" : " ghost"}" type="submit">${(0, pages_1.escapeHtml)(label)}</button>
  </form>`;
}
