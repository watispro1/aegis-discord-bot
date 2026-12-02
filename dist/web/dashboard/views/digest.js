"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.digestValues = digestValues;
exports.digestPreview = digestPreview;
exports.renderDigest = renderDigest;
/** Staff digest page (/:guildId/digest) with a live preview. No inline styles or scripts. */
const pages_1 = require("../../pages");
const digestLogic_1 = require("../../../services/digestLogic");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const communityKit_1 = require("./communityKit");
function digestValues(c) {
    return { enabled: c.enabled, channelId: c.channelId ?? "", day: String(c.day), hour: String(c.hour), timezone: c.timezone };
}
/** Discord's <t:…> and <@…> tokens shown readably in the HTML preview. */
function previewText(text, ctx) {
    return (0, pages_1.escapeHtml)(text)
        .replace(/&lt;t:(\d+):[a-zA-Z]&gt;/g, (_m, s) => new Date(Number(s) * 1000).toISOString().slice(0, 10))
        .replace(/&lt;@(\d{17,20})&gt;/g, (_m, id) => `@${(0, pages_1.escapeHtml)(ctx.nameOf(id) ?? id)}`)
        .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
        .replace(/\n/g, "<br>");
}
function digestPreview(d, ctx) {
    if (!d)
        return (0, layout_1.emptyState)("No preview available.", "Aegis needs to be in the server, with its database reachable.");
    return `<div class="embed-preview"><div class="embed-card">
    <p class="embed-title"><strong>${(0, pages_1.escapeHtml)(d.title)}</strong></p>
    <p>${previewText(d.description, ctx)}</p>
    <dl class="embed-fields-preview">${d.fields.map(f => `<div class="${f.inline ? "inline" : ""}"><dt>${(0, pages_1.escapeHtml)(f.name)}</dt><dd>${previewText(f.value, ctx)}</dd></div>`).join("")}</dl>
    <p class="faint">${(0, pages_1.escapeHtml)(d.footer.text)}</p></div></div>`;
}
function renderDigest(cfg, ctx, o) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/digest`;
    const f = new form_1.Form(o.state ?? { values: digestValues(o.config), errors: {} }, "dg-");
    const c = o.config;
    const chan = c.channelId ? o.channels.find(x => x.id === c.channelId)?.name : null;
    const stats = (0, moduleKit_1.summaryStrip)([
        { label: "Status", value: "", html: (0, moduleKit_1.pill)(c.enabled ? "On" : "Off", c.enabled ? "ok" : "off") },
        { label: "Posts", value: c.enabled ? ((0, communityKit_1.scheduleLine)(c.day, c.hour, c.timezone, digestLogic_1.DAY_NAMES) ?? (0, digestLogic_1.describeSchedule)(c)) : "Not scheduled", tone: c.enabled ? undefined : "off" },
        { label: "Channel", value: c.channelId ? (chan ? `#${chan}` : "Hidden or deleted") : "Mod log channel", tone: c.channelId && !chan ? "warn" : undefined, hint: c.channelId && !chan ? "Pick another channel below" : undefined },
    ], "Digest summary");
    const line = c.enabled ? `Will post ${(0, digestLogic_1.describeSchedule)(c)}.` : "Off: nothing will be posted.";
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "digest",
        title: "Staff digest",
        lead: "One post a week for your staff: cases by type and moderator, joins and leaves, automod hits, incidents, trust changes and what's still open. Same as <code class=\"inline\">/digest</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}${stats}
  ${(0, moduleKit_1.helpPanel)("What the digest covers", [
            ["Cases", "New cases in the past 7 days, by type and by moderator."],
            ["Members", "Joins and leaves, plus Trust Score averages and the lowest scores."],
            ["Automod and incidents", "Automod hits and any Incident Mode runs."],
            ["Still open", "Open tickets, appeals and ModMail threads waiting for staff."],
            ["Privacy", "Members are named but never pinged. Post it in a staff-only channel."],
        ])}
  <section class="panel-card" aria-labelledby="dg-cfg-h"><h2 id="dg-cfg-h">Schedule</h2>
    <p class="muted">${o.config.enabled ? `On: posts ${(0, pages_1.escapeHtml)((0, digestLogic_1.describeSchedule)(o.config))}.` : "Off."}</p>
    ${(0, parts_1.errorSummary)(o.state?.errors ?? {}, "f-dg-")}
    <form class="dash-form" method="post" action="${base}/settings" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      ${f.checkbox("enabled", "Post a weekly staff digest")}
      ${f.select("channelId", "Channel", (0, form_1.channelOptions)(o.channels, "The mod log channel"), "Keep it staff-only. Members are named but never pinged.")}
      <div class="field-row two">
        ${f.select("day", "Day", digestLogic_1.DAY_NAMES.map((d, i) => ({ value: String(i), label: d })))}
        ${f.number("hour", "Hour (0–23)", 0, 23)}
      </div>
      ${f.text("timezone", "Time zone", 64, "IANA name such as UTC, America/Chicago or Europe/London.", ' spellcheck="false" autocapitalize="off" list="dg-zones"')}
      <datalist id="dg-zones">${["UTC", "America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Tokyo", "Australia/Sydney"].map(z => `<option value="${z}">`).join("")}</datalist>
      <p class="schedule-line" data-schedule-preview="dg-" data-days="${(0, pages_1.escapeHtml)(digestLogic_1.DAY_NAMES.join(","))}" aria-live="polite">${(0, pages_1.escapeHtml)(line)}</p>
      <button class="btn" type="submit" data-save-button>Save digest settings</button>
    </form></section>
  <section class="panel-card" aria-labelledby="dg-prev-h"><h2 id="dg-prev-h">Preview (last 7 days)</h2><p class="muted">What the next digest would look like if it posted now.</p>${digestPreview(o.preview, ctx)}</section>`,
    });
}
