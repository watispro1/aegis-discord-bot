"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.giveawayBonus = giveawayBonus;
exports.renderGiveaways = renderGiveaways;
exports.renderSuggestions = renderSuggestions;
exports.renderWatchlist = renderWatchlist;
exports.renderGeneralSettings = renderGeneralSettings;
/** Community module pages: giveaways, suggestions, Ghost Watch, and the general Settings page. */
const pages_1 = require("../../pages");
const communityQuery_1 = require("../communityQuery");
const moduleValidation_1 = require("../moduleValidation");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const overview_1 = require("./overview");
const moduleKit_1 = require("./moduleKit");
const communityKit_1 = require("./communityKit");
function clip(s, n) {
    return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
/** Bonus-entry cell: the role and how many tickets its holders get, or "none". */
function giveawayBonus(gw, roles) {
    if (!gw.bonusRoleId)
        return `<span class="faint">none</span>`;
    const name = roles.find(r => r.id === gw.bonusRoleId)?.name;
    const label = name ? `@${(0, pages_1.escapeHtml)(name)}` : `<span class="faint">deleted role</span>`;
    const n = Math.max(1, Math.min(10, Math.trunc(gw.bonusEntries ?? 1)));
    return `${label} <span class="muted">×${n} entries</span> ${(0, layout_1.copyId)(gw.bonusRoleId, "Copy bonus role ID")}`;
}
/** Cancel for a running giveaway. The tick box is the confirmation and the server refuses the form without it. */
function cancelForm(action, csrf, prize) {
    return `<details class="cancel-gw"><summary class="btn sm ghost">Cancel…</summary>
    <form class="confirm-form" method="post" action="${(0, pages_1.escapeHtml)(action)}">
      <input type="hidden" name="_csrf" value="${(0, pages_1.escapeHtml)(csrf)}">
      <label><input type="checkbox" name="confirm" value="yes" required> Cancel "${(0, pages_1.escapeHtml)(clip(prize, 60))}" with no winners. This can't be undone or rerolled.</label>
      <button class="btn sm danger" type="submit">Cancel giveaway</button>
    </form>
  </details>`;
}
function renderGiveaways(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/giveaways`;
    const roles = o.roles ?? [];
    const chan = (id) => o.channels.find(c => c.id === id)?.name;
    const outcome = (gw) => (gw.cancelled ? "cancelled" : gw.ended ? (gw.winners.length ? "won" : "none") : "running");
    const row = (gw) => `<tr${(0, moduleKit_1.rowAttrs)(outcome(gw), { ends: (0, communityKit_1.epoch)(gw.endsAt), entries: gw.entrants, prize: gw.prize.toLowerCase() })}>
      <td data-label="Prize"><strong>${(0, pages_1.escapeHtml)(clip(gw.prize, 120))}</strong>${gw.cancelled ? ` <span class="status-pill off">Cancelled</span>` : ""} ${(0, layout_1.copyId)(gw.messageId, "Copy giveaway message ID")}</td>
      <td data-label="Channel">${chan(gw.channelId) ? `#${(0, pages_1.escapeHtml)(chan(gw.channelId))}` : `<span class="faint">hidden or deleted</span>`} ${(0, layout_1.copyId)(gw.channelId, "Copy channel ID")}</td>
      <td data-label="${gw.ended ? "Ended" : "Ends"}">${(0, layout_1.relTime)(gw.endsAt)}</td>
      <td data-label="Entries">${gw.entrants.toLocaleString("en-US")}</td>
      <td data-label="Bonus">${giveawayBonus(gw, roles)}</td>
      <td data-label="Winners">${gw.cancelled ? `<span class="faint">cancelled, none drawn</span>` : gw.ended ? (gw.winners.length ? gw.winners.map(w => (0, layout_1.personId)(ctx, w)).join(", ") : `<span class="faint">none</span>`) : `${gw.winnerCount} to draw`}</td>
      <td data-label="Host">${(0, layout_1.personId)(ctx, gw.hostId)}</td>
      <td data-label="Actions">${gw.cancelled
        ? `<span class="faint">none</span>`
        : gw.ended
            ? (0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(gw.messageId)}/reroll`, ctx.viewer.csrf, "Reroll", { confirm: `Draw new winners for "${clip(gw.prize, 60)}"? Previous winners are skipped and the new ones are announced.` })
            : (0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(gw.messageId)}/end`, ctx.viewer.csrf, "End now", { danger: true, confirm: `End "${clip(gw.prize, 60)}" now and draw winners?` })
                + cancelForm(`${base}/${(0, pages_1.escapeHtml)(gw.messageId)}/cancel`, ctx.viewer.csrf, gw.prize)}</td>
    </tr>`;
    const table = (rows, id, caption) => `<div class="table-wrap"><table class="case-table" id="${id}"${(0, moduleKit_1.pagedTable)(20)}>
    <caption class="visually-hidden">${(0, pages_1.escapeHtml)(caption)}</caption>
    <thead><tr><th scope="col">Prize</th><th scope="col">Channel</th><th scope="col">When</th><th scope="col">Entries</th><th scope="col">Bonus</th><th scope="col">Winners</th><th scope="col">Host</th><th scope="col">Actions</th></tr></thead>
    <tbody>${rows.map(row).join("")}</tbody></table></div>`;
    const active = o.rows.filter(r => !r.ended);
    const ended = o.rows.filter(r => r.ended);
    const byOutcome = (k) => ended.filter(r => outcome(r) === k).length;
    const next = (0, moduleKit_1.soonest)(active.map(r => r.endsAt));
    const stats = (0, moduleKit_1.summaryStrip)([
        { label: "Running", value: active.length, tone: active.length ? "ok" : "off", href: active.length ? "#gw-running-h" : undefined },
        next ? { label: "Next to end", value: "", html: (0, layout_1.relTime)(next) } : { label: "Next to end", value: "None", tone: "off" },
        { label: "Entries (running)", value: active.reduce((n, r) => n + r.entrants, 0) },
        { label: "Finished", value: ended.length, hint: byOutcome("cancelled") ? `${byOutcome("cancelled")} cancelled` : undefined, href: ended.length ? "#gw-ended-h" : undefined },
    ], "Giveaway summary");
    const sorts = [{ value: "ends:asc", label: "Ending soonest" }, { value: "ends:desc", label: "Latest first" }, { value: "entries:desc", label: "Most entries" }, { value: "prize:asc", label: "Prize A–Z" }];
    const endedTools = (0, moduleKit_1.listTools)("gw-ended", {
        search: "Filter by prize",
        chipLabel: "Show finished giveaways",
        chips: [{ value: "won", label: "Winners drawn", count: byOutcome("won") }, { value: "none", label: "No winners", count: byOutcome("none") }, { value: "cancelled", label: "Cancelled", count: byOutcome("cancelled") }].filter(c => c.count),
        sorts: sorts.map(x => x.value === "ends:asc" ? { value: "ends:desc", label: "Ended most recently" } : x.value === "ends:desc" ? { value: "ends:asc", label: "Ended longest ago" } : x),
    });
    const help = (0, moduleKit_1.helpPanel)("How giveaways work", [
        ["Starting", "Run <code class=\"inline\">/giveaway start</code> in Discord. Members enter from its message in Discord."],
        ["Bonus entries", "Members with the bonus role get extra tickets in the draw."],
        ["End now", "Draws winners straight away and announces them in the giveaway's channel."],
        ["Reroll", "Draws new winners for a finished giveaway, skipping the earlier ones."],
        ["Cancel", "Stops a running giveaway with no winners. It can't be undone or rerolled, so you are asked to confirm."],
    ]);
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "giveaways",
        title: "Giveaways",
        lead: "Running and finished giveaways. Start new ones with <code class=\"inline\">/giveaway start</code>; end, cancel or reroll them here.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}${stats}${help}
  <h2 id="gw-running-h">Running <span class="count-badge">${active.length}</span></h2>
  ${active.length ? `${active.length > 5 ? (0, moduleKit_1.listTools)("gw-active", { search: "Filter running giveaways", sorts }) : ""}${table(active, "gw-active", "Running giveaways")}${active.length > 5 ? (0, moduleKit_1.listFoot)("gw-active") : ""}` : (0, layout_1.emptyState)("No giveaways running.", "Start one in Discord with <code class=\"inline\">/giveaway start</code>.")}
  <h2 id="gw-ended-h">Finished <span class="count-badge">${ended.length}</span></h2>
  ${ended.length ? `${endedTools}${table(ended, "gw-ended", "Finished giveaways")}${(0, moduleKit_1.listFoot)("gw-ended", "No finished giveaways match. Clear the search or pick another filter.")}` : `<p class="muted">No finished giveaways yet. They move here once they end.</p>`}
  <p class="muted">The newest 50 giveaways are shown.</p>`,
    });
}
const STATUS_TAG = { pending: "Pending", considered: "Considering", approved: "Approved", rejected: "Denied", archived: "Archived" };
const STATUS_TONE = { pending: "warn", considered: "info", approved: "ok", rejected: "bad", archived: "off" };
const FILTER_LABEL = { open: "Open", approved: "Approved", rejected: "Denied", all: "All" };
function renderSuggestions(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/suggestions`;
    const f = new form_1.Form(o.state ?? { values: { suggestionsChannelId: o.channelId ?? "" }, errors: {} }, "sg-");
    const pages = Math.max(1, Math.ceil(o.total / o.perPage));
    const view = { filter: o.filter, q: o.q ?? "", sort: o.sort ?? "newest" };
    const tabs = ["open", "approved", "rejected", "all"].map(k => `<a href="${base}${(0, pages_1.escapeHtml)((0, communityQuery_1.suggestionQueryString)({ ...view, filter: k }))}"${k === o.filter ? ' aria-current="page"' : ""}>${k === "open" ? "Open" : k === "approved" ? "Approved" : k === "rejected" ? "Denied" : "All"}</a>`).join("");
    const up = o.items.reduce((n, s) => n + s.up, 0);
    const down = o.items.reduce((n, s) => n + s.down, 0);
    const waiting = o.items.filter(s => s.status === "pending").length;
    const stats = (0, moduleKit_1.summaryStrip)([
        { label: "Channel", value: "", html: (0, moduleKit_1.pill)(o.channelId ? "On" : "No channel", o.channelId ? "ok" : "warn"), hint: o.channelId ? undefined : "Pick one below" },
        { label: `${FILTER_LABEL[o.filter] ?? "Shown"}${view.q ? " matching" : ""}`, value: o.total },
        { label: "Not yet reviewed", value: waiting, hint: pages > 1 ? "On this page" : undefined, tone: waiting ? "warn" : "ok" },
        { label: "Votes", value: `👍 ${up.toLocaleString("en-US")} · 👎 ${down.toLocaleString("en-US")}`, hint: pages > 1 ? "On this page" : undefined },
    ], "Suggestion summary");
    const help = (0, moduleKit_1.helpPanel)("How reviewing works", [
        ["Approve", "Marks the suggestion approved, restyles its post and DMs the author."],
        ["Consider", "Keeps it open but shows staff are looking at it."],
        ["Deny", "Closes it as denied and DMs the author. You are asked to confirm first."],
        ["Staff note", `Optional, up to ${moduleValidation_1.SUGGESTION_NOTE_MAX} characters. Shown on the post and in the DM.`],
    ]);
    const card = (s) => {
        const open = s.status === "pending" || s.status === "considered";
        return `<li class="item-card">
      <div class="item-head">${(0, moduleKit_1.pill)(STATUS_TAG[s.status] ?? s.status, STATUS_TONE[s.status] ?? "info")}
        <span class="faint">${(0, layout_1.relTime)(s.createdAt)} · by ${(0, layout_1.personId)(ctx, s.authorId)} · ID <code class="inline">${(0, pages_1.escapeHtml)(s.id)}</code> ${(0, layout_1.copyId)(s.id, "Copy suggestion ID")} · 👍 ${s.up} 👎 ${s.down}</span></div>
      <p class="prewrap">${(0, pages_1.escapeHtml)(clip(s.content, 1200))}</p>
      ${s.reviewReason ? `<p class="muted"><strong>Staff note:</strong> ${(0, pages_1.escapeHtml)(s.reviewReason)}</p>` : ""}
      ${!open && s.reviewedBy ? `<p class="faint">Reviewed by ${(0, layout_1.personId)(ctx, s.reviewedBy)}</p>` : ""}
      ${open ? `<form class="review-form" method="post" action="${base}/${(0, pages_1.escapeHtml)(s.id)}/review">
        ${(0, layout_1.csrfField)(ctx.viewer)}
        <label class="visually-hidden" for="note-${(0, pages_1.escapeHtml)(s.id)}">Staff note</label>
        <input type="text" id="note-${(0, pages_1.escapeHtml)(s.id)}" name="note" maxlength="${moduleValidation_1.SUGGESTION_NOTE_MAX}" data-count-max="${moduleValidation_1.SUGGESTION_NOTE_MAX}" placeholder="Staff note (optional, shown on the post and in the DM)">
        <span class="btn-row">
          <button class="btn sm" type="submit" name="action" value="approve">Approve</button>
          <button class="btn sm ghost" type="submit" name="action" value="consider">Consider</button>
          <button class="btn sm danger" type="submit" name="action" value="deny" data-confirm-button="Deny this suggestion? The author is told by DM.">Deny</button>
        </span>
      </form>` : ""}
    </li>`;
    };
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "suggestions",
        title: "Suggestions",
        lead: "Review what members suggest with <code class=\"inline\">/suggest</code>. Decisions restyle the post and DM the author, as <code class=\"inline\">/suggest review</code> does.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}${stats}${help}
  <div class="module-head">${(0, layout_1.moduleStatus)(Boolean(o.channelId), o.channelId ? "Enabled" : "No channel")}<span class="muted">${o.channelId ? "Members can post suggestions." : "Pick a channel to turn suggestions on."}</span></div>
  ${o.channelId && o.hidden.has(o.channelId) ? (0, form_1.hiddenChannelNote)(o.channelId, "suggestions channel") : ""}
  <details class="panel-card"${o.channelId ? "" : " open"}><summary>Suggestions channel</summary>
    ${(0, parts_1.errorSummary)(o.state?.errors ?? {}, "f-sg-")}
    ${(0, form_1.channelPickerEmptyNote)(o.channels, o.hidden)}
    <form class="dash-form" method="post" action="${base}/channel" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      ${f.select("suggestionsChannelId", "Post suggestions in", (0, form_1.channelOptions)(o.channels, "Off: no suggestions channel"), "Same as /suggest setup. Aegis needs View Channel, Send Messages and Embed Links there.")}
      <button class="btn" type="submit" data-save-button>Save channel</button>
    </form>
  </details>
  <nav class="tabs" aria-label="Filter suggestions">${tabs}</nav>
  ${suggestionSearchForm(base, view)}
  ${o.items.length ? `<ul class="item-list">${o.items.map(card).join("")}</ul>` : view.q
            ? (0, layout_1.emptyState)("No suggestions match that search.", `<a class="text-link" href="${base}${(0, pages_1.escapeHtml)((0, communityQuery_1.suggestionQueryString)({ ...view, q: "" }))}">Clear the search</a>`)
            : (0, layout_1.emptyState)(o.filter === "open" ? "Nothing waiting for review." : "No suggestions here.", o.channelId ? "New suggestions show up as members post them with <code class=\"inline\">/suggest</code>." : "Pick a suggestions channel above so members can post them.", o.filter !== "all" ? { label: "See all suggestions", href: `${base}${(0, communityQuery_1.suggestionQueryString)({ ...view, filter: "all" })}` } : undefined)}
  ${(0, parts_1.pagerNav)(base, p => (0, communityQuery_1.suggestionQueryString)(view, p), o.page, pages, o.total, "suggestion")}`,
    });
}
/** GET form: search text and sort, keeping the status tab. Works without JavaScript. */
function suggestionSearchForm(base, view) {
    return `<form class="search-bar" method="get" action="${base}" role="search">
    <input type="hidden" name="status" value="${(0, pages_1.escapeHtml)(view.filter)}">
    <label class="visually-hidden" for="sg-q">Search suggestions</label>
    <input class="table-search" type="search" id="sg-q" name="q" value="${(0, pages_1.escapeHtml)(view.q)}" maxlength="${communityQuery_1.SUGGESTION_SEARCH_MAX}" placeholder="Search suggestions">
    <label class="visually-hidden" for="sg-sort">Sort by</label>
    <select id="sg-sort" name="sort">${communityQuery_1.SUGGESTION_SORTS.map(k => `<option value="${k}"${k === view.sort ? " selected" : ""}>${(0, pages_1.escapeHtml)(communityQuery_1.SUGGESTION_SORT_LABELS[k])}</option>`).join("")}</select>
    <button class="btn sm" type="submit">Apply</button>
    ${view.q || view.sort !== "newest" ? `<a class="text-link" href="${base}?status=${(0, pages_1.escapeHtml)(view.filter)}">Reset</a>` : ""}
  </form>`;
}
function renderWatchlist(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/watchlist`;
    const rows = o.rows.map(w => `<tr${(0, moduleKit_1.rowAttrs)(w.expiresAt ? "timed" : "open", { alerts: w.alertCount, added: (0, communityKit_1.epoch)(w.createdAt), until: (0, communityKit_1.epoch)(w.expiresAt) })}>
      <td data-label="Member">${(0, layout_1.personId)(ctx, w.targetId)}</td>
      <td data-label="Reason">${w.reason ? (0, pages_1.escapeHtml)(clip(w.reason, 140)) : `<span class="faint">none</span>`}</td>
      <td data-label="Watching">${(0, pages_1.escapeHtml)(w.events.join(", ") || "everything")}</td>
      <td data-label="Alerts">${w.alertCount.toLocaleString("en-US")}</td>
      <td data-label="Added">${(0, layout_1.relTime)(w.createdAt)}</td>
      <td data-label="Until">${w.expiresAt ? (0, layout_1.relTime)(w.expiresAt) : "No end"}</td>
      <td data-label="Actions">${(0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(w.targetId)}/remove`, ctx.viewer.csrf, "Stop watching", { danger: true, confirm: "Remove this member from your Ghost Watch list? Alerts stop at once." })}</td>
    </tr>`).join("");
    const timed = o.rows.filter(w => w.expiresAt).length;
    const ends = (0, moduleKit_1.soonest)(o.rows.map(w => w.expiresAt));
    const stats = (0, moduleKit_1.summaryStrip)([
        { label: "Watching", value: o.rows.length, tone: o.rows.length ? "info" : "off" },
        { label: "Alerts sent", value: o.rows.reduce((n, w) => n + w.alertCount, 0) },
        ends ? { label: "Next to expire", value: "", html: (0, layout_1.relTime)(ends) } : { label: "Next to expire", value: "None", hint: o.rows.length ? "Every watch has no end" : undefined, tone: "off" },
    ], "Ghost Watch summary");
    const help = (0, moduleKit_1.helpPanel)("How Ghost Watch works", [
        ["Adding", "Run <code class=\"inline\">/watchlist add</code> in Discord with a member and, optionally, a reason, how long (24 hours by default) and which events to watch."],
        ["Alerts", "Aegis DMs you when a watched member does one of the watched things. Keep your DMs open to Aegis."],
        ["Private", "Your list is yours: other staff can't see it, here or in Discord."],
        ["Stop watching", "Removes the member and stops alerts at once. You are asked to confirm first."],
    ]);
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "watchlist",
        title: "Ghost Watch",
        lead: "Your personal watch list: Aegis DMs you when these members are active. Only you see your list, as with <code class=\"inline\">/watchlist list</code>. Add members with <code class=\"inline\">/watchlist add</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${stats}${help}
  ${o.rows.length ? `${(0, moduleKit_1.listTools)("watch-table", {
            search: "Filter your watch list",
            chipLabel: "Show watches",
            chips: o.rows.length > 1 && timed && timed < o.rows.length ? [{ value: "timed", label: "Has an end", count: timed }, { value: "open", label: "No end", count: o.rows.length - timed }] : undefined,
            sorts: [{ value: "alerts:desc", label: "Most alerts" }, { value: "added:desc", label: "Newest" }, { value: "added:asc", label: "Oldest" }, { value: "until:asc", label: "Expiring soonest" }],
        })}
  <div class="table-wrap"><table class="case-table" id="watch-table"${(0, moduleKit_1.pagedTable)(20)}>
    <caption class="visually-hidden">Your Ghost Watch list</caption>
    <thead><tr><th scope="col">Member</th><th scope="col">Reason</th><th scope="col">Watching</th><th scope="col">Alerts</th><th scope="col">Added</th><th scope="col">Until</th><th scope="col">Actions</th></tr></thead>
    <tbody>${rows}</tbody></table></div>${(0, moduleKit_1.listFoot)("watch-table", "Nobody on your list matches. Clear the search or pick another filter.")}` : (0, layout_1.emptyState)("You are not watching anyone.", "Use <code class=\"inline\">/watchlist add</code> in Discord to start.")}`,
    });
}
function renderGeneralSettings(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "settings",
        title: "Settings",
        lead: "Every module in one place. Open one to change it; each page has its own on/off switch where the bot supports one.",
        path: `/dashboard/${g}/settings`,
        body: `<h2 class="visually-hidden">Modules</h2>
  ${(0, overview_1.moduleGrid)(o.states)}
  <section class="panel-card" aria-labelledby="perm-h">
    <h2 id="perm-h">Aegis's permissions</h2>
    ${o.missingBotPermissions.length
            ? `<p class="callout warn">Aegis's role is missing: <strong>${o.missingBotPermissions.map(pages_1.escapeHtml).join(", ")}</strong>. Give them in Server Settings → Roles.</p>`
            : `<p class="check-ok">✓ Aegis has every server-wide permission its modules use.</p>`}
    ${o.hiddenCount ? `<p class="muted">${o.hiddenCount} channel${o.hiddenCount === 1 ? " is" : "s are"} hidden from Aegis (no View Channel). They are left out of every picker.</p>` : ""}
    <p class="muted">Run <code class="inline">/diagnostics</code> in Discord for per-channel checks.</p>
  </section>
  <p><a class="text-link" href="/dashboard/${g}/activity">Dashboard activity log&nbsp;&rarr;</a> · <a class="text-link" href="/dashboard/changelog">What's new in the dashboard&nbsp;&rarr;</a></p>`,
    });
}
