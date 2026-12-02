"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderAppeals = renderAppeals;
exports.renderAppeal = renderAppeal;
const pages_1 = require("../../pages");
const validation_1 = require("../validation");
const layout_1 = require("./layout");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
/* Appeals */
const APPEAL_FILTER_LABELS = {
    pending: "Pending", approved: "Approved", denied: "Denied", expired: "Expired", all: "All",
};
const APPEAL_TONES = { pending: "warn", approved: "ok", denied: "bad", expired: "off" };
function appealTag(status) {
    return (0, moduleKit_1.pill)(status, APPEAL_TONES[status] ?? "info");
}
function renderAppeals(cfg, ctx, filter, result, perPage, o = {}) {
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/appeals`;
    const pages = Math.max(1, Math.ceil(result.total / perPage));
    const page = Math.min(filter.page, pages);
    const query = (p) => {
        const q = new URLSearchParams();
        if (filter.status !== "pending")
            q.set("status", filter.status);
        if (p > 1)
            q.set("page", String(p));
        const s = q.toString();
        return s ? `?${s}` : "";
    };
    const tabs = `<nav aria-label="Appeal status"><ul class="dash-nav">${validation_1.APPEAL_FILTERS.map(s => `<li><a href="${base}${s === "pending" ? "" : `?status=${s}`}"${s === filter.status ? ' aria-current="page"' : ""}>${APPEAL_FILTER_LABELS[s]}</a></li>`).join("")}</ul></nav>`;
    const submitted = result.items.filter(a => a.appealText).length;
    const rows = result.items.map(a => `<tr${(0, moduleKit_1.rowAttrs)(a.appealText ? "submitted" : "waiting", { filed: a.createdAt.getTime() })}>
      <td data-label="Filed">${(0, layout_1.relTime)(a.createdAt)}</td>
      <td data-label="Code"><a class="case-link" href="${base}/${(0, pages_1.escapeHtml)(a.code)}">${(0, pages_1.escapeHtml)(a.code)}</a> ${(0, layout_1.copyId)(a.code, "Copy appeal code")} ${appealTag(a.status)}</td>
      <td data-label="Member">${(0, layout_1.personId)(ctx, a.userId)}</td>
      <td data-label="Banned by">${(0, layout_1.person)(ctx, a.moderatorId)}</td>
      <td data-label="Statement">${a.appealText ? (0, pages_1.escapeHtml)(a.appealText.length > 120 ? a.appealText.slice(0, 117) + "…" : a.appealText) : `<span class="faint">Not submitted yet</span>`}</td>
      <td data-label="Actions" class="cell-actions-td"><a class="btn sm${a.status === "pending" && a.appealText ? "" : " ghost"}" href="${base}/${(0, pages_1.escapeHtml)(a.code)}">${a.status === "pending" && a.appealText ? "Review" : "Open"}</a></td>
    </tr>`).join("");
    return (0, layout_1.shell)(cfg, {
        title: `Appeals in ${g.name}`,
        path: `/dashboard/${g.id}/appeals`,
        viewer: ctx.viewer,
        guild: ctx,
        active: "appeals",
        body: `${(0, layout_1.head)("Ban appeals", "Members banned by Aegis get an appeal code by DM and send their statement with <code class=\"inline\">/appeal submit</code>. Review them here or with <code class=\"inline\">/appeal review</code>.", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Appeals", null]])}
  ${(0, layout_1.notice)(o.noticeCode)}
  ${(0, parts_1.permissionNote)(o.missingPermission ?? null)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: `${APPEAL_FILTER_LABELS[filter.status]} appeals`, value: result.total, tone: filter.status === "pending" && result.total ? "warn" : undefined },
            { label: "Statements on this page", value: submitted, hint: `${result.items.length - submitted} not sent yet` },
            { label: "Page", value: `${page} / ${pages}` },
        ], "Appeals summary")}
  ${tabs}
  ${(0, moduleKit_1.helpPanel)("How appeals work", [
            ["Code", "Sent by DM when Aegis bans someone. It is how the member and staff refer to the appeal."],
            ["Statement", "The member writes it with <code class=\"inline\">/appeal submit</code>. An appeal without one can still be decided."],
            ["Approve", "Unbans the member, records an unban case and DMs them your note."],
            ["Deny", "Keeps the ban and DMs them your note. Unanswered appeals expire after a while."],
        ])}
  ${result.items.length > 1 ? (0, moduleKit_1.listTools)("appeals-table", {
            search: "Filter by code, member or statement",
            chipLabel: "Show appeals",
            chips: [{ value: "submitted", label: "Statement sent", count: submitted }, { value: "waiting", label: "No statement yet", count: result.items.length - submitted }],
            sorts: [{ value: "filed:asc", label: "Oldest first" }, { value: "filed:desc", label: "Newest first" }],
        }) : ""}
  ${result.items.length ? `<div class="table-wrap"><table class="case-table" id="appeals-table" data-filterable>
    <caption class="visually-hidden">${(0, pages_1.escapeHtml)(APPEAL_FILTER_LABELS[filter.status])} ban appeals</caption>
    <thead><tr><th scope="col">Filed</th><th scope="col">Code</th><th scope="col">Member</th><th scope="col">Banned by</th><th scope="col">Statement</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>${result.items.length > 1 ? (0, moduleKit_1.listFoot)("appeals-table") : ""}` : (0, layout_1.emptyState)(`No ${filter.status === "all" ? "" : `${filter.status} `}appeals.`, filter.status === "pending" ? "Nothing is waiting for review." : "Try another status.", filter.status === "pending" ? { label: "See all appeals", href: `${base}?status=all` } : { label: "Back to pending", href: base })}
  ${(0, parts_1.pagerNav)(base, query, page, pages, result.total, "appeal")}`,
    });
}
function renderAppeal(cfg, ctx, appeal, o = {}) {
    const g = ctx.guild;
    const action = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/appeals/${(0, pages_1.escapeHtml)(appeal.code)}`;
    const errors = o.errors ?? {};
    const review = appeal.status === "pending"
        ? `<section class="panel-card" aria-labelledby="appeal-review-h"><h2 id="appeal-review-h">Review</h2>
  ${(0, parts_1.errorSummary)(errors)}
  <form class="dash-form" method="post" action="${action}/review" novalidate>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    <div class="field">
      <label for="f-note">Note to the member (optional)</label>
      <textarea id="f-note" name="note" maxlength="${validation_1.APPEAL_REVIEW_NOTE_MAX}" data-count-max="${validation_1.APPEAL_REVIEW_NOTE_MAX}"${errors.note ? ' aria-invalid="true"' : ""} aria-describedby="${errors.note ? "note-error " : ""}note-help">${(0, pages_1.escapeHtml)(o.noteValue ?? "")}</textarea>
      ${errors.note ? `<span class="field-error" id="note-error">${(0, pages_1.escapeHtml)(errors.note)}</span>` : ""}
      <span class="field-help" id="note-help">Up to ${validation_1.APPEAL_REVIEW_NOTE_MAX} characters. Sent to them by DM with the decision, and posted to your log channel.</span>
    </div>
    <div class="btn-row review-buttons" id="f-decision">
      <button class="btn" type="submit" name="decision" value="approved" data-confirm-button="Approve and unban this member?">Approve and unban</button>
      <button class="btn danger" type="submit" name="decision" value="denied" data-confirm-button="Deny this appeal? The ban stays.">Deny</button>
    </div>
  </form>
  </section>`
        : `<section class="panel-card" aria-labelledby="appeal-decision-h"><h2 id="appeal-decision-h">Decision</h2>
  <dl class="detail-list">
    <dt>Status</dt><dd>${appealTag(appeal.status)}</dd>
    ${appeal.reviewedBy ? `<dt>Reviewed by</dt><dd>${(0, layout_1.person)(ctx, appeal.reviewedBy)}</dd>` : ""}
    ${appeal.reviewedAt ? `<dt>Reviewed</dt><dd>${(0, layout_1.relTime)(appeal.reviewedAt)}</dd>` : ""}
    <dt>Note</dt><dd>${appeal.reviewNote ? (0, pages_1.escapeHtml)(appeal.reviewNote) : `<span class="faint">None</span>`}</dd>
  </dl>
  </section>`;
    return (0, layout_1.shell)(cfg, {
        title: `Appeal ${appeal.code}`,
        path: action,
        viewer: ctx.viewer,
        guild: ctx,
        active: "appeals",
        body: `${(0, layout_1.head)(`Appeal ${appeal.code}`, "", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Appeals", `/dashboard/${g.id}/appeals`], [appeal.code, null]])}
  ${(0, layout_1.notice)(o.noticeCode)}
  ${(0, parts_1.permissionNote)(o.missingPermission ?? null)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Status", value: "", html: appealTag(appeal.status) },
            { label: "Member's history", value: "Open cases", href: `/dashboard/${g.id}/cases?user=${appeal.userId}` },
            { label: "Statement", value: appeal.appealText ? "Sent" : "Not yet", tone: appeal.appealText ? "ok" : "off" },
        ], "Appeal summary")}
  <section class="panel-card" aria-labelledby="appeal-details-h"><h2 id="appeal-details-h">Details</h2>
  <dl class="detail-list">
    <dt>Code</dt><dd>${(0, layout_1.idCode)(appeal.code, "Copy appeal code")} ${appealTag(appeal.status)}</dd>
    <dt>Member</dt><dd>${(0, layout_1.personId)(ctx, appeal.userId)} <a class="text-link" href="/dashboard/${(0, pages_1.escapeHtml)(g.id)}/cases?user=${(0, pages_1.escapeHtml)(appeal.userId)}">Their history</a></dd>
    <dt>Banned by</dt><dd>${(0, layout_1.personId)(ctx, appeal.moderatorId)}</dd>
    <dt>Filed</dt><dd>${(0, layout_1.relTime)(appeal.createdAt)}</dd>
    <dt>Ban reason</dt><dd>${(0, pages_1.escapeHtml)(appeal.banReason)}</dd>
  </dl>
  </section>
  <section class="panel-card" aria-labelledby="appeal-statement-h"><h2 id="appeal-statement-h">Their statement</h2>
  ${appeal.appealText ? `<blockquote class="quote-block">${(0, pages_1.escapeHtml)(appeal.appealText)}</blockquote>` : (0, layout_1.emptyState)("Not submitted yet.", "They send it with <code class=\"inline\">/appeal submit</code>. You can still decide without it.")}
  </section>
  ${review}`,
    });
}
