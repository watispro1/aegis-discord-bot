"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.QUICK_TYPES = void 0;
exports.exportLine = exportLine;
exports.casesQuery = casesQuery;
exports.renderCases = renderCases;
exports.renderCase = renderCase;
const pages_1 = require("../../pages");
const validation_1 = require("../validation");
const premium_1 = require("../../../config/premium");
const layout_1 = require("./layout");
const overview_1 = require("./overview");
const moduleKit_1 = require("./moduleKit");
const parts_1 = require("./parts");
/** The CSV download link, capped per server; a free server over the cap is told Premium exports more. */
function exportLine(ctx, href, total) {
    const premium = ctx.premium === true;
    const cap = (0, premium_1.limitValue)("caseExport", premium);
    const what = total > cap ? `the newest ${(0, premium_1.num)(cap)}` : `all ${(0, premium_1.num)(total)}`;
    const more = total > cap && !premium
        ? ` <a class="text-link" href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/premium">Premium exports up to ${(0, premium_1.num)(premium_1.PREMIUM_LIMITS.caseExport.premium)}</a>.`
        : "";
    return `<p class="muted"><a class="text-link" href="${(0, pages_1.escapeHtml)(href)}" download>Download ${what} as CSV</a> <span class="faint">(uses the filter above)</span>${more}</p>`;
}
/* Cases */
function casesQuery(filter, page) {
    const q = new URLSearchParams();
    if (filter.type)
        q.set("type", filter.type);
    if (filter.userId)
        q.set("user", filter.userId);
    if (filter.moderatorId)
        q.set("moderator", filter.moderatorId);
    if (filter.query)
        q.set("q", filter.query);
    if (filter.from)
        q.set("from", filter.from);
    if (filter.to)
        q.set("to", filter.to);
    if (filter.per && filter.per !== 25)
        q.set("per", String(filter.per));
    if (page > 1)
        q.set("page", String(page));
    const s = q.toString();
    return s ? `?${s}` : "";
}
/** The most-used case types, offered as one-click filters above the full filter form. */
exports.QUICK_TYPES = ["warn", "timeout", "kick", "ban", "unban"];
function renderCases(cfg, ctx, filter, result, perPage) {
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/cases`;
    const pages = Math.max(1, Math.ceil(result.total / perPage));
    const page = Math.min(filter.page, pages);
    const filtered = Boolean(filter.type || filter.userId || filter.moderatorId || filter.query || filter.from || filter.to);
    const typeOptions = [`<option value="">All types</option>`]
        .concat(validation_1.CASE_TYPES.map(t => `<option value="${t}"${filter.type === t ? " selected" : ""}>${t}</option>`))
        .join("");
    const pager = result.total > perPage
        ? `<nav class="pager" aria-label="Pages">
      <span>Page ${page} of ${pages}, ${result.total.toLocaleString("en-US")} records</span>
      <span class="btn-row">
        ${page > 1 ? `<a class="btn ghost sm" href="${base}${(0, pages_1.escapeHtml)(casesQuery(filter, page - 1))}" rel="prev">Newer</a>` : ""}
        ${page < pages ? `<a class="btn ghost sm" href="${base}${(0, pages_1.escapeHtml)(casesQuery(filter, page + 1))}" rel="next">Older</a>` : ""}
      </span>
    </nav>`
        : `<p class="muted">${result.total.toLocaleString("en-US")} record${result.total === 1 ? "" : "s"}.</p>`;
    const activeFilters = [filter.type, filter.userId, filter.moderatorId, filter.from, filter.to, filter.query].filter(Boolean).length;
    return (0, layout_1.shell)(cfg, {
        title: `Cases in ${g.name}`,
        path: `/dashboard/${g.id}/cases`,
        viewer: ctx.viewer,
        guild: ctx,
        active: "cases",
        body: `${(0, layout_1.head)("Cases", "Moderation cases and warnings, newest first. Records older than a year are deleted automatically.", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Cases", null]])}
  ${(0, moduleKit_1.summaryStrip)([
            { label: filtered ? "Matching" : "Records", value: result.total },
            { label: "Showing", value: result.total ? `${(page - 1) * perPage + 1}–${Math.min(page * perPage, result.total)}` : "0", hint: `Page ${page} of ${pages}` },
            { label: "Filter", value: filtered ? "On" : "Off", tone: filtered ? "info" : "off", hint: filtered ? "Clear it to see everything" : "Showing every record" },
        ], "Cases summary")}
  <ul class="quick-filters" aria-label="Quick filters by type">
    <li><a href="${base}${(0, pages_1.escapeHtml)(casesQuery({ ...filter, type: null }, 1))}"${filter.type ? "" : ' aria-current="true"'}>All types</a></li>
    ${exports.QUICK_TYPES.map(t => `<li><a href="${base}${(0, pages_1.escapeHtml)(casesQuery({ ...filter, type: t }, 1))}"${filter.type === t ? ' aria-current="true"' : ""}>${t}</a></li>`).join("")}
  </ul>
  <details class="filter-panel" data-filter-panel data-active-count="${activeFilters}" open>
  <summary class="filter-panel-summary">Filters${activeFilters ? ` <span class="filter-count">${activeFilters} on</span>` : ""}</summary>
  <form class="filter-bar" method="get" action="${base}" role="search" aria-label="Filter cases">
    <div><label for="f-type">Type</label><select id="f-type" name="type">${typeOptions}</select></div>
    <div><label for="f-user">Member ID</label><input id="f-user" name="user" type="text" inputmode="numeric" autocomplete="off" value="${(0, pages_1.escapeHtml)(filter.userId ?? "")}" placeholder="123456789012345678"></div>
    <div><label for="f-mod">Moderator ID</label><input id="f-mod" name="moderator" type="text" inputmode="numeric" autocomplete="off" value="${(0, pages_1.escapeHtml)(filter.moderatorId ?? "")}" placeholder="123456789012345678"></div>
    <div><label for="f-per">Per page</label><select id="f-per" name="per">${validation_1.CASE_PAGE_SIZES.map(n => `<option value="${n}"${(filter.per ?? 25) === n ? " selected" : ""}>${n}</option>`).join("")}</select></div>
    <div><label for="f-from">From (UTC)</label><input id="f-from" name="from" type="date" value="${(0, pages_1.escapeHtml)(filter.from ?? "")}"></div>
    <div><label for="f-to">To (UTC)</label><input id="f-to" name="to" type="date" value="${(0, pages_1.escapeHtml)(filter.to ?? "")}"></div>
    <div><label for="f-q">Reason contains</label><input id="f-q" name="q" type="search" maxlength="${validation_1.CASE_QUERY_MAX}" autocomplete="off" value="${(0, pages_1.escapeHtml)(filter.query ?? "")}" placeholder="spam"></div>
    <div class="btn-row"><button class="btn" type="submit">Filter</button>${filtered ? `<a class="btn ghost" href="${base}">Clear</a>` : ""}</div>
  </form>
  </details>
  ${result.total ? exportLine(ctx, `${base}/export.csv${casesQuery({ ...filter, per: undefined }, 1)}`, result.total) : ""}
  ${result.items.length ? (0, overview_1.caseTable)(ctx, result.items, "Cases matching the filter") : (filtered
            ? (0, layout_1.emptyState)("Nothing matches.", "No case fits this filter. Try a wider date range or another type.", { label: "Clear the filter", href: base }, { icon: "⌕" })
            : (0, layout_1.emptyState)("No cases yet.", "Cases appear here when someone is warned, timed out, kicked or banned with Aegis.", { label: "Set up automod", href: `/dashboard/${g.id}/settings/automod` }, { icon: "▤", secondary: { label: "Escalation rules", href: `/dashboard/${g.id}/settings/escalation` } }))}
  ${pager}`,
    });
}
function renderCase(cfg, ctx, record, o = {}) {
    const g = ctx.guild;
    const action = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/cases/${(0, pages_1.escapeHtml)(record.id)}`;
    const kind = record.kind === "warning" ? "Warning" : "Case";
    const reasonValue = o.reasonValue ?? record.reason;
    const isBanCase = record.kind === "case" && record.action === "ban";
    const err = o.reasonError
        ? `<span class="field-error" id="reason-error">${(0, pages_1.escapeHtml)(o.reasonError)}</span>`
        : "";
    const revoke = record.revoked
        ? `<p class="muted">Revoked${record.revokedBy ? ` by ${(0, layout_1.person)(ctx, record.revokedBy)}` : ""}${record.revokedAt ? `, ${(0, layout_1.relTime)(record.revokedAt)}` : ""}.</p>`
        : `<form class="dash-action" method="post" action="${action}/revoke" data-confirm="Revoke this ${kind.toLowerCase()}? It stays in the record but stops counting.">
      ${(0, layout_1.csrfField)(ctx.viewer)}
      <p class="muted">Revoking keeps the record but stops it counting toward totals, escalation and the trust score.${isBanCase ? "" : ` It does not lift a timeout in Discord; use <code class="inline">/removetimeout</code> for that.`}</p>
      ${isBanCase ? `<div class="field"><label class="check" for="f-unban">
        <input type="checkbox" id="f-unban" name="unban">
        <span>Also unban this member in Discord<small>Same as <code class="inline">/unban</code>: lifts the ban, records an unban case and posts it to your log channel. Needs Ban Members.</small></span>
      </label></div>` : ""}
      <button class="btn danger" type="submit">Revoke ${kind.toLowerCase()}</button>
    </form>`;
    return (0, layout_1.shell)(cfg, {
        title: `${kind} ${record.id}`,
        path: action,
        viewer: ctx.viewer,
        guild: ctx,
        active: "cases",
        body: `${(0, layout_1.head)(`${kind}: ${record.action}`, "", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Cases", `/dashboard/${g.id}/cases`], [record.id, null]])}
  ${(0, layout_1.notice)(o.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Action", value: record.action },
            { label: "Status", value: "", html: record.revoked ? (0, moduleKit_1.pill)("Revoked", "off") : (0, moduleKit_1.pill)("Counting", "ok") },
            { label: "When", value: "", html: (0, layout_1.relTime)(record.createdAt) },
        ], `${kind} summary`)}
  <section class="panel-card" aria-labelledby="case-details-h"><h2 id="case-details-h">Details</h2>
  <dl class="detail-list">
    <dt>ID</dt><dd>${(0, layout_1.idCode)(record.id, "Copy case ID")}</dd>
    <dt>Action</dt><dd>${(0, pages_1.escapeHtml)(record.action)}${record.revoked ? ' <span class="tag warn">revoked</span>' : ""}</dd>
    <dt>Member</dt><dd>${(0, layout_1.personId)(ctx, record.userId)} <a class="text-link" href="/dashboard/${(0, pages_1.escapeHtml)(g.id)}/cases?user=${(0, pages_1.escapeHtml)(record.userId)}">Their history</a></dd>
    <dt>Moderator</dt><dd>${(0, layout_1.personId)(ctx, record.moderatorId)}</dd>
    <dt>When</dt><dd>${(0, layout_1.relTime)(record.createdAt)}</dd>
    <dt>Reason</dt><dd>${(0, pages_1.escapeHtml)(record.reason)}</dd>
    ${record.details ? `<dt>Details</dt><dd>${(0, pages_1.escapeHtml)(record.details)}</dd>` : ""}
    ${record.proofUrl && /^https:\/\//i.test(record.proofUrl) ? `<dt>Proof</dt><dd><a href="${(0, pages_1.escapeHtml)(record.proofUrl)}" rel="noopener noreferrer nofollow">Open attachment</a></dd>` : ""}
  </dl>
  </section>
  <section class="panel-card" aria-labelledby="case-reason-h"><h2 id="case-reason-h">Edit the reason</h2>
  ${(0, parts_1.errorSummary)(o.reasonError ? { reason: o.reasonError } : {})}
  <form class="dash-form" method="post" action="${action}/reason" novalidate>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    <div class="field">
      <label for="f-reason">Reason</label>
      <textarea id="f-reason" name="reason" maxlength="${validation_1.CASE_REASON_MAX}" required aria-required="true"${o.reasonError ? ' aria-invalid="true"' : ""} aria-describedby="${o.reasonError ? "reason-error " : ""}reason-help" data-count-max="${validation_1.CASE_REASON_MAX}">${(0, pages_1.escapeHtml)(reasonValue)}</textarea>
      ${err}
      <span class="field-help" id="reason-help">Up to ${validation_1.CASE_REASON_MAX} characters. Same as <code class="inline">/case edit</code>; the change is logged with your name.</span>
    </div>
    <button class="btn" type="submit">Save reason</button>
  </form>
  </section>
  <section class="panel-card" aria-labelledby="case-revoke-h"><h2 id="case-revoke-h">Revoke</h2>
  ${revoke}
  </section>`,
    });
}
