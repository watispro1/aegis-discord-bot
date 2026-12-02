"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderAutoResponders = renderAutoResponders;
exports.renderAutomations = renderAutomations;
exports.renderAnnounce = renderAnnounce;
/** Automation module pages: autoresponders, scheduled messages and announcements. */
const pages_1 = require("../../pages");
const moduleValidation_1 = require("../moduleValidation");
const embedSpec_1 = require("../../../services/embedSpec");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const embedBuilder_1 = require("./embedBuilder");
const MATCH_LABELS = { contains: "Contains", exact: "Exact match", startsWith: "Starts with" };
function clip(s, n) {
    return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}
function renderAutoResponders(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/autoresponders`;
    const state = o.state ?? { values: { matchType: "contains" }, errors: {} };
    const f = new form_1.Form(state, "ar-");
    const onCount = o.rows.filter(r => r.enabled).length;
    const rows = o.rows.map(r => `<tr${(0, moduleKit_1.rowAttrs)(r.enabled ? "on" : "off", { trigger: r.trigger.toLowerCase(), added: r.createdAt.getTime() })}>
      <td data-label="Trigger"><code class="inline">${(0, pages_1.escapeHtml)(r.trigger)}</code> ${(0, layout_1.copyId)(r.id, "Copy autoresponder ID")}</td>
      <td data-label="Match">${(0, pages_1.escapeHtml)(MATCH_LABELS[r.matchType] ?? r.matchType)}</td>
      <td data-label="Response" class="prewrap">${(0, pages_1.escapeHtml)(clip(r.response, 160))}</td>
      <td data-label="Status">${(0, layout_1.moduleStatus)(r.enabled, r.enabled ? "On" : "Off")}</td>
      <td data-label="Added">${(0, layout_1.relTime)(r.createdAt)} <span class="faint">by</span> ${(0, layout_1.personId)(ctx, r.createdBy)}</td>
      <td data-label="Actions"><span class="btn-row cell-actions">
        ${(0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(r.id)}/toggle`, ctx.viewer.csrf, r.enabled ? "Turn off" : "Turn on", { fields: { enabled: r.enabled ? "0" : "1" } })}
        ${(0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(r.id)}/delete`, ctx.viewer.csrf, "Delete", { danger: true, confirm: `Delete the autoresponder for "${clip(r.trigger, 60)}"? This can't be undone.` })}
      </span></td>
    </tr>`).join("");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "autoresponders",
        title: "Autoresponders",
        lead: "Automatic replies when a message matches a trigger. The same list as <code class=\"inline\">/autoresponder</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Module", value: o.enabled ? "On" : "Off", tone: o.enabled ? "ok" : "off", hint: o.enabled ? "Answering triggers" : "Nothing answers" },
            { label: "Saved", value: o.rows.length },
            { label: "Turned on", value: onCount, tone: onCount ? "ok" : "off" },
            { label: "Turned off", value: o.rows.length - onCount, tone: o.rows.length - onCount ? "warn" : undefined },
            (0, moduleKit_1.usage)(o.rows.length, o.max),
        ], "Autoresponder summary")}
  <div class="module-head">
    ${(0, layout_1.moduleStatus)(o.enabled)}
    <form class="inline-form" method="post" action="${base}/module"${o.enabled ? ' data-confirm="Turn off every autoresponder? They are kept and come back when you turn them on again."' : ""}>${(0, layout_1.csrfField)(ctx.viewer)}<input type="hidden" name="enabled" value="${o.enabled ? "0" : "1"}">
      <button class="btn sm${o.enabled ? " ghost" : ""}" type="submit">${o.enabled ? "Turn off all autoresponders" : "Turn autoresponders on"}</button></form>
    <span class="muted">${o.enabled ? "Each one can also be turned off on its own." : "None of them answer while this is off; they are kept."}</span>
  </div>
  <section class="panel-card" aria-labelledby="ar-add-h">
    <h2 id="ar-add-h">Add an autoresponder</h2>
    ${(0, moduleKit_1.helpPanel)("How matching works", [
            ["Message contains it", "Answers when the trigger appears anywhere in a message, such as <code class=\"inline\">rules</code> in “where are the rules?”."],
            ["Message is exactly it", "Answers only when the whole message is the trigger. Best for short commands like <code class=\"inline\">!ip</code>."],
            ["Message starts with it", "Answers when a message begins with the trigger."],
            ["Case and bots", "Matching ignores upper and lower case. Bots and webhooks never trigger a reply."],
        ])}
    ${(0, parts_1.errorSummary)(state.errors, "f-ar-")}
    <form class="dash-form" method="post" action="${base}" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      <div class="field-row two">
        ${f.text("trigger", "Trigger", moduleValidation_1.AUTORESPONDER_TRIGGER_MAX, "Matching ignores case.", ' spellcheck="false"')}
        ${f.select("matchType", "Match", [{ value: "contains", label: "Message contains it" }, { value: "exact", label: "Message is exactly it" }, { value: "startsWith", label: "Message starts with it" }])}
      </div>
      ${f.textarea("response", "Response", moduleValidation_1.AUTORESPONDER_RESPONSE_MAX, `Also understands <code class="inline">{tag}</code>, <code class="inline">{channel}</code> and <code class="inline">{user_id}</code>.`, ` rows="3" data-count-max="${moduleValidation_1.AUTORESPONDER_RESPONSE_MAX}"`)}
      ${(0, embedBuilder_1.variableReference)()}
      <button class="btn" type="submit" data-save-button>Add autoresponder</button>
      <span class="faint">${o.rows.length} of ${o.max} used.</span>
    </form>
  </section>
  <h2>Saved autoresponders</h2>
  ${o.rows.length ? `${(0, moduleKit_1.listTools)("ar-table", {
            search: "Filter by trigger or response",
            chipLabel: "Show autoresponders",
            chips: [{ value: "on", label: "On", count: onCount }, { value: "off", label: "Off", count: o.rows.length - onCount }],
            sorts: [{ value: "trigger:asc", label: "Trigger A–Z" }, { value: "added:desc", label: "Newest first" }, { value: "added:asc", label: "Oldest first" }],
        })}
  <div class="table-wrap"><table class="case-table" id="ar-table"${(0, moduleKit_1.pagedTable)(20)}>
    <caption class="visually-hidden">Autoresponders</caption>
    <thead><tr><th scope="col">Trigger</th><th scope="col">Match</th><th scope="col">Response</th><th scope="col">Status</th><th scope="col">Added</th><th scope="col">Actions</th></tr></thead>
    <tbody>${rows}</tbody></table></div>${(0, moduleKit_1.listFoot)("ar-table")}` : (0, layout_1.emptyState)("No autoresponders yet.", "Add one above, or with <code class=\"inline\">/autoresponder add</code>.", { label: "Add the first one", href: "#ar-add-h" })}`,
    });
}
function every(ms) {
    if (!ms)
        return "Once";
    const m = Math.round(ms / 60_000);
    if (m % 1440 === 0)
        return `Every ${m / 1440} day${m === 1440 ? "" : "s"}`;
    if (m % 60 === 0)
        return `Every ${m / 60} hour${m === 60 ? "" : "s"}`;
    return `Every ${m} minutes`;
}
function renderAutomations(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/automations`;
    const state = o.state ?? { values: { delay: "1h" }, errors: {} };
    const f = new form_1.Form(state, "task-");
    const chan = (id) => o.channels.find(c => c.id === id)?.name;
    const next = (0, moduleKit_1.soonest)(o.rows.map(t => t.executeAt));
    const kind = (t) => (t.type === "reminder" ? "reminder" : t.intervalMs ? "repeat" : "once");
    const kinds = (0, moduleKit_1.countBy)(o.rows, kind);
    const rows = o.rows.map(t => `<tr${(0, moduleKit_1.rowAttrs)(kind(t), { next: t.executeAt.getTime(), channel: (chan(t.channelId) ?? "~").toLowerCase() })}>
      <td data-label="Next post">${(0, layout_1.relTime)(t.executeAt)}</td>
      <td data-label="Channel">${chan(t.channelId) ? `#${(0, pages_1.escapeHtml)(chan(t.channelId))}` : `<span class="faint">hidden or deleted</span>`} ${(0, layout_1.copyId)(t.channelId, "Copy channel ID")}</td>
      <td data-label="Repeats">${(0, pages_1.escapeHtml)(every(t.intervalMs))}${t.type === "reminder" ? ' <span class="tag">reminder</span>' : ""}</td>
      <td data-label="Message" class="prewrap">${(0, pages_1.escapeHtml)(clip(t.payload, 140))} <span class="faint">ID <code class="inline">${(0, pages_1.escapeHtml)(t.id)}</code></span> ${(0, layout_1.copyId)(t.id, "Copy task ID")}</td>
      <td data-label="By">${(0, layout_1.personId)(ctx, t.creatorId)}</td>
      <td data-label="Actions">${(0, parts_1.actionButton)(`${base}/${(0, pages_1.escapeHtml)(t.id)}/cancel`, ctx.viewer.csrf, "Cancel", { danger: true, confirm: "Cancel this scheduled message? It will not post." })}</td>
    </tr>`).join("");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "automations",
        title: "Scheduled messages",
        lead: "Posts Aegis makes later, once or on repeat. The same list as <code class=\"inline\">/automation list all:true</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Pending", value: o.rows.length },
            { label: "Repeating", value: kinds.get("repeat") ?? 0 },
            { label: "Posting once", value: (kinds.get("once") ?? 0) + (kinds.get("reminder") ?? 0) },
            { label: "Next post", value: "—", html: next ? (0, layout_1.relTime)(next) : undefined, hint: next ? undefined : "Nothing scheduled" },
        ], "Scheduled messages summary")}
  ${o.moduleOff ? `<p class="callout warn">Scheduled messages are switched off on the <a href="/dashboard/${g}/tools">Modules &amp; backup</a> page. Already scheduled messages still post.</p>` : ""}
  <section class="panel-card" aria-labelledby="task-h">
    <h2 id="task-h">Schedule a message</h2>
    ${(0, parts_1.errorSummary)(state.errors, "f-task-")}
    ${(0, form_1.channelPickerEmptyNote)(o.channels, o.hidden)}
    <form class="dash-form" method="post" action="${base}" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      ${f.select("channelId", "Channel", (0, form_1.channelOptions)(o.channels, "Pick a channel"), "Aegis needs View Channel, Send Messages and Embed Links there.")}
      ${f.textarea("message", "Message", moduleValidation_1.SCHEDULED_MESSAGE_MAX, "Without an embed below, posted as the description of a 📅 Scheduled Message embed. With one, posted as text above your embed. Roles and @everyone are never pinged.", ` rows="4" data-count-max="${moduleValidation_1.SCHEDULED_MESSAGE_MAX}"`)}
      <div class="field-row two">
        ${f.text("delay", "Post in", 32, "Such as 30m, 2h or 1d 12h (1 minute to 28 days).", ' spellcheck="false"')}
        ${f.text("repeat", "Repeat every (optional)", 32, "Blank posts once. 10 minutes to 28 days.", ' spellcheck="false"')}
      </div>
      <details class="embed-optional"${Object.keys(state.values).some(k => k.startsWith("e_") && state.values[k]) ? " open" : ""}>
        <summary>Add an embed (optional)</summary>
        ${(0, embedBuilder_1.embedBuilder)(f, "e_", { legend: "Embed", sample: { user: `@${ctx.viewer.username}`, username: ctx.viewer.username, server: ctx.guild.name, memberCount: ctx.guild.memberCount }, contentKey: "message", help: "Built here, posted later exactly as previewed. Variables are shown filled with your name." })}
      </details>
      ${o.moduleOff ? `<p class="notice bad">Scheduled messages are switched off on the Modules &amp; backup page, so new ones can't be added. Messages already scheduled still post.</p>` : ""}
      <button class="btn" type="submit" data-save-button${o.moduleOff ? " disabled" : ""}>Schedule</button>
    </form>
  </section>
  <h2>Pending</h2>
  ${o.rows.length ? `${(0, moduleKit_1.listTools)("task-table", {
            search: "Filter scheduled messages",
            chipLabel: "Show scheduled messages",
            chips: [{ value: "repeat", label: "Repeating", count: kinds.get("repeat") ?? 0 }, { value: "once", label: "Once", count: kinds.get("once") ?? 0 }, { value: "reminder", label: "Reminders", count: kinds.get("reminder") ?? 0 }].filter(c => c.count),
            sorts: [{ value: "next:asc", label: "Posting soonest" }, { value: "next:desc", label: "Posting latest" }, { value: "channel:asc", label: "Channel A–Z" }],
        })}
  <div class="table-wrap"><table class="case-table" id="task-table"${(0, moduleKit_1.pagedTable)(20)}>
    <caption class="visually-hidden">Scheduled messages</caption>
    <thead><tr><th scope="col">Next post</th><th scope="col">Channel</th><th scope="col">Repeats</th><th scope="col">Message</th><th scope="col">By</th><th scope="col">Actions</th></tr></thead>
    <tbody>${rows}</tbody></table></div>${(0, moduleKit_1.listFoot)("task-table")}` : (0, layout_1.emptyState)("Nothing scheduled.", "Schedule a message above, or with <code class=\"inline\">/automation message</code>.", { label: "Schedule one", href: "#task-h" })}`,
    });
}
function renderAnnounce(cfg, ctx, o) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const base = `/dashboard/${g}/announce`;
    const state = o.state ?? { values: { e_color: "#5865f2" }, errors: {} };
    const f = new form_1.Form(state);
    const sample = { user: `@${ctx.viewer.username}`, username: ctx.viewer.username, server: ctx.guild.name, memberCount: ctx.guild.memberCount };
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "announce",
        title: "Announcements",
        lead: "Build an embed with a live preview and post it to a channel. Like <code class=\"inline\">/embed</code>, from the browser.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${(0, parts_1.errorSummary)(state.errors)}
  ${(0, form_1.channelPickerEmptyNote)(o.channels, o.hidden)}
  <form class="dash-form wide" method="post" action="${base}" novalidate data-track-changes>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    <fieldset><legend>Where</legend>
      ${f.select("channelId", "Channel", (0, form_1.channelOptions)(o.channels, "Pick a channel"))}
      ${f.textarea("content", "Message text above the embed (optional)", embedSpec_1.EMBED_LIMITS.content, "Mentions in it never ping anyone from the dashboard.", ` rows="2" data-count-max="${embedSpec_1.EMBED_LIMITS.content}"`)}
    </fieldset>
    ${(0, embedBuilder_1.embedBuilder)(f, "e_", { legend: "Embed", sample, contentKey: "content", help: "Variables are filled with your own name in the preview; posted announcements show them as typed." })}
    <button class="btn" type="submit" data-save-button data-confirm-button="Post this announcement now?">Post announcement</button>
  </form>`,
    });
}
