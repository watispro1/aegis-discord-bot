"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.incidentValues = incidentValues;
exports.renderIncident = renderIncident;
exports.renderIncidentReport = renderIncidentReport;
/** Incident Mode pages: /:guildId/incident (start, end, defaults, history) and /:guildId/incident/:id (report). */
const pages_1 = require("../../pages");
const incidentLogic_1 = require("../../../services/incidentLogic");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const OPTION_HELP = [
    ["Slowmode", "Sets a per-member delay in busy channels. Channels that are already slower keep their own setting."],
    ["Lock", "Stops @everyone sending in public channels, or only the ones you pick."],
    ["Join gate", "New accounts younger than the age you set are timed out or kicked as they join. Bots and members above Aegis are never gated."],
    ["Pause invites", "Stops new joins through invites while the incident runs. Needs Manage Server for Aegis."],
    ["Undo", "Everything is recorded and put back exactly when the incident ends, whether you end it or the timer does."],
];
function incidentValues(o, auto) {
    return {
        durationMinutes: String(o.durationMinutes), slowmodeSeconds: String(o.slowmodeSeconds), slowmodeChannelIds: o.slowmodeChannelIds.join(","),
        lockMode: o.lockMode, lockChannelIds: o.lockChannelIds.join(","), joinGate: o.joinGate, minAccountAgeDays: String(o.minAccountAgeDays),
        gateTimeoutMinutes: String(o.gateTimeoutMinutes), pauseInvites: o.pauseInvites,
        ...(auto ? { autoEnabled: auto.enabled, autoJoins: String(auto.joins), autoSeconds: String(auto.seconds) } : {}),
    };
}
function optionFields(f, channels, hidden) {
    const picks = (0, form_1.channelPicks)(channels, hidden);
    return `<div class="field-row two">
      ${f.number("durationMinutes", "Ends automatically after (minutes)", 1, incidentLogic_1.INCIDENT_MAX_MINUTES, "Up to 1440 (24 hours). Survives restarts.")}
      ${f.number("slowmodeSeconds", "Slowmode (seconds)", 0, incidentLogic_1.MAX_SLOWMODE_SECONDS, "0 leaves slowmode alone. Channels already slower keep theirs.")}
    </div>
    ${f.multi("slowmodeChannelIds", "Slowmode channels", picks, "None picked: every public text channel Aegis can manage.")}
    ${f.select("lockMode", "Lock @everyone from sending", [
        { value: "none", label: "Don't lock" }, { value: "public", label: "Every public channel" }, { value: "selected", label: "Only the channels picked below" },
    ])}
    ${f.multi("lockChannelIds", "Channels to lock", picks, "Used when locking only picked channels. Private channels are never locked by \"every public channel\".")}
    <div class="field-row two">
      ${f.select("joinGate", "Join gate for new accounts", [{ value: "timeout", label: "Time them out" }, { value: "kick", label: "Kick them" }, { value: "off", label: "Off" }], "Bots and members above Aegis are never gated.")}
      ${f.number("minAccountAgeDays", "Gate accounts younger than (days)", 1, 365)}
    </div>
    ${f.number("gateTimeoutMinutes", "Gate timeout length (minutes)", 1, incidentLogic_1.MAX_GATE_TIMEOUT_MINUTES)}
    ${f.checkbox("pauseInvites", "Pause server invites", "Needs Manage Server for Aegis. Resumed when the incident ends, unless invites were already paused.")}`;
}
function timeline(rec, ctx, limit) {
    const events = rec.timeline.slice(-limit).reverse();
    if (!events.length)
        return (0, layout_1.emptyState)("No events yet.", "Joins, gated accounts, cases and deletions appear here as they happen.");
    return `<ol class="timeline">${events.map(e => `<li class="tl-${(0, pages_1.escapeHtml)(e.kind)}">
      <time datetime="${(0, pages_1.escapeHtml)(new Date(e.at).toISOString())}">${(0, pages_1.escapeHtml)((0, layout_1.fmtDate)(new Date(e.at)).slice(11))}</time>
      <span class="tag">${(0, pages_1.escapeHtml)(e.kind)}</span> ${(0, pages_1.escapeHtml)(e.text)}${e.caseId ? ` · <a href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/cases/${(0, pages_1.escapeHtml)(e.caseId)}">case</a>` : ""}
    </li>`).join("")}</ol>${rec.timelineTruncated ? `<p class="faint">The timeline reached its limit; later events are counted in the totals but not listed.</p>` : ""}`;
}
function summary(rec) {
    return `<ul class="stat-list">${(0, incidentLogic_1.summarizeIncident)({ startedAt: new Date(rec.startedAt), endedAt: rec.endedAt ? new Date(rec.endedAt) : null, counts: rec.counts, changes: rec.changes, invitesPaused: rec.invitesPaused, caseIds: rec.caseIds.slice(0, 5) })
        .map(l => `<li>${(0, pages_1.escapeHtml)(l)}</li>`).join("")}</ul>`;
}
function renderIncident(cfg, ctx, o) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/incident`;
    const start = new form_1.Form(o.startState ?? { values: incidentValues(o.config.defaults), errors: {} }, "inc-");
    const defaults = new form_1.Form(o.settingsState ?? { values: incidentValues(o.config.defaults, o.config.autoTrigger), errors: {} }, "incd-");
    const a = o.active;
    const activeCard = a
        ? `<section class="panel-card incident-live" aria-labelledby="inc-live-h">
        <h2 id="inc-live-h"><span class="status-pill off">Active</span> Incident Mode is on</h2>
        <p><strong>Reason:</strong> ${(0, pages_1.escapeHtml)(a.reason)}</p>
        <p>Started ${(0, layout_1.relTime)(new Date(a.startedAt))} by ${a.trigger === "auto" ? "the auto-trigger" : (0, layout_1.person)(ctx, a.startedBy.id)}. Ends automatically ${(0, layout_1.relTime)(new Date(a.endsAt))}.</p>
        ${summary(a)}
        <form class="dash-form" method="post" action="${base}/end" data-confirm="End Incident Mode and restore every channel it changed?">
          ${(0, layout_1.csrfField)(ctx.viewer)}
          <div class="field"><label for="inc-end-reason">Why it is over (optional)</label><input type="text" id="inc-end-reason" name="reason" maxlength="300" autocomplete="off"></div>
          <button class="btn danger" type="submit">End incident and restore</button>
          <a class="btn ghost" href="${base}/${(0, pages_1.escapeHtml)(a.id)}">Full timeline</a>
        </form>
        <h3>Latest events</h3>
        ${timeline(a, ctx, 25)}
      </section>`
        : `<section class="panel-card" aria-labelledby="inc-start-h">
        <h2 id="inc-start-h">Start Incident Mode</h2>
        <p class="muted">For raids and spam waves. Everything Aegis changes is recorded and put back exactly when the incident ends, by you or on its timer. Staff are alerted in the mod log without pings.</p>
        ${(0, moduleKit_1.helpPanel)("What each option does", OPTION_HELP)}
        ${(0, parts_1.errorSummary)(o.startState?.errors ?? {}, "f-inc-")}
        <form class="dash-form" method="post" action="${base}/start" novalidate data-confirm="Start Incident Mode now? Channels change immediately.">
          ${(0, layout_1.csrfField)(ctx.viewer)}
          ${start.text("reason", "Reason", 300, "Shown in the mod log and the report.")}
          ${optionFields(start, o.channels, o.hidden)}
          <button class="btn danger" type="submit">Start Incident Mode</button>
        </form>
      </section>`;
    const history = o.recent.filter(r => r.status === "ended");
    const auto = o.config.autoTrigger;
    const last = history.reduce((best, r) => {
        const d = new Date(r.endedAt ?? r.startedAt);
        return !best || d > best ? d : best;
    }, null);
    const strip = (0, moduleKit_1.summaryStrip)([
        { label: "Status", value: "", html: a ? (0, moduleKit_1.pill)("Active", "bad") : (0, moduleKit_1.pill)("Standing by", "ok"), hint: a ? "Channels are changed" : "Nothing changed" },
        { label: "Auto-trigger", value: auto.enabled ? "On" : "Off", tone: auto.enabled ? "ok" : "off", hint: auto.enabled ? `${auto.joins} joins in ${auto.seconds}s` : "Start it by hand" },
        { label: "Past incidents", value: history.length, hint: "Kept 90 days" },
        { label: "Last one", value: "—", html: last ? (0, layout_1.relTime)(last) : undefined },
    ], "Incident Mode summary");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "incident",
        title: "Incident Mode",
        lead: "Raid protection in one switch: slowmode, lockdown, a join gate for new accounts and paused invites, all undone exactly when it ends. Same as <code class=\"inline\">/incident</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${strip}
  ${activeCard}
  <section class="panel-card" aria-labelledby="inc-def-h">
    <h2 id="inc-def-h">Defaults and auto-trigger</h2>
    <p class="muted">Used by <code class="inline">/incident start</code> when an option is left blank, and by the auto-trigger.</p>
    ${(0, parts_1.errorSummary)(o.settingsState?.errors ?? {}, "f-incd-")}
    <form class="dash-form" method="post" action="${base}/settings" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      <fieldset><legend>Auto-trigger</legend>
        ${defaults.checkbox("autoEnabled", "Start Incident Mode on its own when many accounts join at once", "Off by default. Uses the defaults below.")}
        <div class="field-row two">
          ${defaults.number("autoJoins", "Joins", 3, 500)}
          ${defaults.number("autoSeconds", "Within (seconds)", 5, 600)}
        </div>
      </fieldset>
      ${optionFields(defaults, o.channels, o.hidden)}
      <button class="btn" type="submit" data-save-button>Save defaults</button>
    </form>
  </section>
  <h2>Past incidents</h2>
  ${history.length ? `${history.length > 1 ? (0, moduleKit_1.listTools)("inc-history", {
            search: "Filter by reason",
            sorts: [{ value: "joins:desc", label: "Most joins" }, { value: "gated:desc", label: "Most gated" }, { value: "length:desc", label: "Longest" }, { value: "started:asc", label: "Oldest first" }],
        }) : ""}<div class="table-wrap"><table class="case-table" id="inc-history"${(0, moduleKit_1.pagedTable)(10)}>
    <caption class="visually-hidden">Past incidents</caption>
    <thead><tr><th scope="col">Started</th><th scope="col">Length</th><th scope="col">Reason</th><th scope="col">Joins</th><th scope="col">Gated</th><th scope="col">Report</th></tr></thead>
    <tbody>${history.map(r => `<tr${(0, moduleKit_1.rowAttrs)(r.trigger === "auto" ? "auto" : "manual", { joins: r.counts.joins, gated: r.counts.gated, started: new Date(r.startedAt).getTime(), length: (r.endedAt ? new Date(r.endedAt).getTime() : Date.now()) - new Date(r.startedAt).getTime() })}>
      <td data-label="Started">${(0, layout_1.relTime)(new Date(r.startedAt))}</td>
      <td data-label="Length">${(0, pages_1.escapeHtml)((0, incidentLogic_1.formatMinutes)(((r.endedAt ? new Date(r.endedAt).getTime() : Date.now()) - new Date(r.startedAt).getTime()) / 60_000))}</td>
      <td data-label="Reason">${(0, pages_1.escapeHtml)(r.reason.slice(0, 80))}${r.trigger === "auto" ? ` ${(0, moduleKit_1.pill)("auto", "info")}` : ""}</td>
      <td data-label="Joins">${r.counts.joins}</td><td data-label="Gated">${r.counts.gated}</td>
      <td data-label="Report"><a class="btn sm ghost" href="${base}/${(0, pages_1.escapeHtml)(r.id)}">View report</a></td></tr>`).join("")}</tbody></table></div>${history.length > 1 ? (0, moduleKit_1.listFoot)("inc-history") : ""}`
            : (0, layout_1.emptyState)("No past incidents.", "Reports are kept for 90 days after an incident ends.")}`,
    });
}
function renderIncidentReport(cfg, ctx, rec) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/incident`;
    const changes = rec.changes.length
        ? `<ul>${rec.changes.map(c => `<li>#${(0, pages_1.escapeHtml)(c.name)}: ${[c.slowmode ? `slowmode ${c.slowmode.from}s → ${c.slowmode.to}s` : "", c.lock ? `locked (was ${c.lock.previous})` : ""].filter(Boolean).join(", ")}</li>`).join("")}</ul>`
        : `<p class="muted">No channels were changed.</p>`;
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "incident",
        title: `Incident report`,
        lead: `${rec.status === "ended" ? "Ended" : "Active"} · started ${(0, layout_1.relTime)(new Date(rec.startedAt))}${rec.endedAt ? ` · ended ${(0, layout_1.relTime)(new Date(rec.endedAt))}` : ""} · ${(0, layout_1.idCode)(rec.id, "Copy incident ID")}`,
        path: `${base}/${(0, pages_1.escapeHtml)(rec.id)}`,
        body: `<p><a href="${base}">← Incident Mode</a></p>
  <section class="panel-card"><h2>Summary</h2>
    <p><strong>Reason:</strong> ${(0, pages_1.escapeHtml)(rec.reason)}${rec.endReason ? ` · <strong>Ended:</strong> ${(0, pages_1.escapeHtml)(rec.endReason)}` : ""}</p>
    ${summary(rec)}
    ${rec.caseIds.length ? `<p>Cases: ${rec.caseIds.slice(0, 50).map(id => `<a href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/cases/${(0, pages_1.escapeHtml)(id)}"><code class="inline">${(0, pages_1.escapeHtml)(id.slice(-8))}</code></a> ${(0, layout_1.copyId)(id, "Copy case ID")}`).join(" ")}</p>` : ""}
  </section>
  <section class="panel-card"><h2>What changed</h2>${changes}</section>
  <section class="panel-card"><h2>Timeline</h2>${timeline(rec, ctx, 500)}</section>`,
    });
}
