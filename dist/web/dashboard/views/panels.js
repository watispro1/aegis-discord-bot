"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PANEL_DEFAULTS = void 0;
exports.panelPreview = panelPreview;
exports.renderPanels = renderPanels;
const pages_1 = require("../../pages");
const validation_1 = require("../validation");
const verificationLogic_1 = require("../../../services/verificationLogic");
const layout_1 = require("./layout");
const form_1 = require("./form");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
/* The bot's defaults (ticketService / verificationService), shown in the preview when a field is blank. */
exports.PANEL_DEFAULTS = {
    ticket: { title: "🎫 Support Tickets", description: "Need assistance? Click the button below to open a private support ticket with our team.", button: "Create Ticket" },
    verification: { title: "🛡️ Server Verification Required", description: "Click the button below to verify your account and gain access to the rest of the server.", button: "Verify Account", captcha: "Verify with CAPTCHA" },
};
/** A Discord-style preview of a ticket or verification panel, kept live by dashboard.js as the fields change. */
function panelPreview(which, values) {
    const d = exports.PANEL_DEFAULTS[which];
    const title = values.title?.trim() || d.title;
    const description = values.description?.trim() || d.description;
    const button = which === "verification" && values.type === "captcha" ? exports.PANEL_DEFAULTS.verification.captcha : d.button;
    return `<figure class="panel-preview" data-panel-preview="${which}-"${which === "verification" ? ` data-pp-captcha="${(0, pages_1.escapeHtml)(exports.PANEL_DEFAULTS.verification.captcha)}"` : ""}>
    <figcaption class="faint">Preview</figcaption>
    <div class="pp-embed"><strong class="pp-title" data-pp-title data-pp-default="${(0, pages_1.escapeHtml)(d.title)}">${(0, pages_1.escapeHtml)(title)}</strong>
      <p class="pp-desc" data-pp-desc data-pp-default="${(0, pages_1.escapeHtml)(d.description)}">${(0, pages_1.escapeHtml)(description)}</p></div>
    <span class="pp-button" data-pp-button data-pp-default="${(0, pages_1.escapeHtml)(d.button)}">${(0, pages_1.escapeHtml)(button)}</span>
  </figure>`;
}
function renderPanels(cfg, ctx, o) {
    const hidden = o.hiddenChannelIds ?? new Set();
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}/panels`;
    const state = o.state ?? { form: null, values: {}, errors: {} };
    const formFor = (which, defaults) => new form_1.Form(state.form === which ? { values: state.values, errors: state.errors } : { values: defaults, errors: {} }, `${which}-`);
    const t = formFor("ticket", {});
    const v = formFor("verification", { type: "button", kickUnverifiedMinutes: "0" });
    const anyRole = [{ value: "", label: "No staff role" }].concat(o.roles.map(r => ({ value: r.id, label: `@${r.name}` })));
    const summaryFor = (which) => (state.form === which ? (0, parts_1.errorSummary)(state.errors, `f-${which}-`) : "");
    const channelName = (id) => o.channels.find(c => c.id === id)?.name;
    const aboveViewer = new Set(o.roles.filter(r => r.aboveViewer).map(r => r.id));
    const rolePanels = o.rolePanels.length
        ? `<ul class="panel-list">${o.rolePanels.map(p => {
            const blocked = (p.roleIds ?? []).some(id => aboveViewer.has(id));
            const noteId = `rp-blocked-${(0, pages_1.escapeHtml)(p.id)}`;
            return `<li class="panel-item">
        <div class="panel-meta"><strong>${(0, pages_1.escapeHtml)(p.title)}</strong> ${(0, layout_1.copyId)(p.id, "Copy role panel ID")}
          <span class="faint">${p.roleCount} role${p.roleCount === 1 ? "" : "s"}, ${(0, pages_1.escapeHtml)(p.style)}, in ${channelName(p.channelId) ? `#${(0, pages_1.escapeHtml)(channelName(p.channelId))}` : `<code class="inline">${(0, pages_1.escapeHtml)(p.channelId)}</code>`} ${(0, layout_1.copyId)(p.channelId, "Copy channel ID")} · created ${(0, layout_1.relTime)(p.createdAt)}</span></div>
        ${hidden.has(p.channelId) ? (0, form_1.hiddenChannelNote)(p.channelId, "role panel channel") : ""}
        ${blocked ? `<p class="callout warn" id="${noteId}" data-rolepanel-blocked>This panel hands out a role equal to or above your highest role, so only someone above it (or the server owner) can re-post it.</p>` : ""}
        <form class="panel-repost" method="post" action="${base}/roles/${(0, pages_1.escapeHtml)(p.id)}" novalidate>
          ${(0, layout_1.csrfField)(ctx.viewer)}
          <div class="field"><label for="f-rp-${(0, pages_1.escapeHtml)(p.id)}">Post to</label>
            <select id="f-rp-${(0, pages_1.escapeHtml)(p.id)}" name="channelId"${blocked ? " disabled" : ""}>${(0, form_1.channelOptions)(o.channels, "Pick a channel").map(c => `<option value="${(0, pages_1.escapeHtml)(c.value)}"${c.value === p.channelId ? " selected" : ""}>${(0, pages_1.escapeHtml)(c.label)}</option>`).join("")}</select></div>
          <button class="btn ghost" type="submit"${blocked ? ` disabled aria-describedby="${noteId}"` : ""}>Re-post</button>
        </form>
      </li>`;
        }).join("")}</ul>`
        : (0, layout_1.emptyState)("No role panels yet.", "Create one with <code class=\"inline\">/rolepanel create</code> in Discord; it will show up here to re-post.", undefined, { icon: "▦" });
    const valuesFor = (which) => (state.form === which ? { title: String(state.values.title ?? ""), description: String(state.values.description ?? ""), type: String(state.values.type ?? "") } : {});
    return (0, layout_1.shell)(cfg, {
        title: `Panels in ${g.name}`,
        path: `/dashboard/${g.id}/panels`,
        viewer: ctx.viewer,
        guild: ctx,
        active: "panels",
        body: `${(0, layout_1.head)("Panels", "Post the messages members click: the ticket button, the verification button and role panels. Each uses the same code as its slash command.", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Panels", null]])}
  ${(0, layout_1.notice)(o.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Ticket panel", value: "Post or move", href: "#tickets", hint: o.missing.tickets ? `Needs ${o.missing.tickets}` : "Ready" },
            { label: "Verification", value: "", html: o.verificationSetUp ? (0, moduleKit_1.pill)("Set up", "ok") : (0, moduleKit_1.pill)("Not set up", "off"), href: "#verification" },
            { label: "Role panels", value: o.rolePanels.length, href: "#roles", hint: o.rolePanels.length ? "Re-post below" : "Make one in Discord" },
        ], "Panels summary")}
  ${(0, moduleKit_1.sectionJump)([["tickets", "Ticket panel"], ["verification", "Verification panel"], ["roles", "Role panels"]])}
  ${(0, form_1.channelPickerEmptyNote)(o.channels, hidden)}
  <section class="panel-card" id="tickets" aria-labelledby="tickets-h"><h2 id="tickets-h">Ticket panel</h2>
  <p class="muted">Same as <code class="inline">/ticket setup</code>. Earlier Aegis ticket panels in the channel are removed first.</p>
  ${(0, parts_1.permissionNote)(o.missing.tickets)}
  ${summaryFor("ticket")}
  <div class="panel-compose">
  <form class="dash-form" method="post" action="${base}/tickets" novalidate>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    <fieldset><legend>Ticket panel</legend>
      ${t.select("channelId", "Channel", (0, form_1.channelOptions)(o.channels, "Pick a channel"))}
      ${t.select("staffRoleId", "Staff role to notify", anyRole, "Optional. Members of this role are added to each new ticket.")}
      ${t.text("title", "Title", validation_1.PANEL_TITLE_MAX, "Optional. Default: 🎫 Support Tickets")}
      ${t.textarea("description", "Description", validation_1.TICKET_PANEL_DESCRIPTION_MAX, "Optional. Default: Need assistance? Click the button below…")}
    </fieldset>
    <button class="btn" type="submit" data-confirm-button="Post the ticket panel? Earlier Aegis ticket panels in that channel are removed first.">Post ticket panel</button>
  </form>
  ${panelPreview("ticket", valuesFor("ticket"))}
  </div>
  </section>

  <section class="panel-card" id="verification" aria-labelledby="verification-h"><h2 id="verification-h">Verification panel</h2>
  <p class="muted">Same as <code class="inline">/verify setup</code>. ${o.verificationSetUp
            ? "Verification is set up; posting again moves the panel or changes its text and turns verification on."
            : "<strong>Verification is not set up yet.</strong> Posting the panel turns it on."} Earlier Aegis verification panels in the channel are removed first.</p>
  ${(0, parts_1.permissionNote)(o.missing.roles)}
  ${summaryFor("verification")}
  ${(0, moduleKit_1.helpPanel)("Button or captcha?", [
            ["Button", "One click gives the role. Stops most join bots that never touch the server."],
            ["Captcha", "The member solves a short sum first. A little slower for people, harder for scripted accounts."],
            ["Auto-kick", "Members who haven't verified after the minutes you set are kicked. 0 turns auto-kick off."],
        ])}
  <div class="panel-compose">
  <form class="dash-form" method="post" action="${base}/verification" novalidate>
    ${(0, layout_1.csrfField)(ctx.viewer)}
    <fieldset><legend>Verification panel</legend>
      ${v.select("channelId", "Channel", (0, form_1.channelOptions)(o.channels, "Pick a channel"))}
      ${(0, form_1.rolePickerEmptyNote)(o.roles)}
      ${v.select("verifiedRoleId", "Role given after verifying", (0, form_1.roleOptions)(o.roles, null), form_1.ROLE_PICKER_HELP)}
      ${v.select("type", "Challenge", [
            { value: "button", label: "Button: one click" },
            { value: "captcha", label: "Captcha: a short sum to solve" },
        ])}
      ${v.number("kickUnverifiedMinutes", "Kick members who have not verified after (minutes)", 0, verificationLogic_1.MAX_KICK_UNVERIFIED_MINUTES, "0 turns auto-kick off.")}
      ${v.text("title", "Title", validation_1.PANEL_TITLE_MAX, "Optional. Default: 🛡️ Server Verification Required")}
      ${v.textarea("description", "Description", validation_1.VERIFY_PANEL_DESCRIPTION_MAX, "Optional. Default: Click the button below to verify your account…")}
    </fieldset>
    <button class="btn" type="submit" data-confirm-button="Post the verification panel? Earlier Aegis verification panels in that channel are removed first, and verification is turned on.">Post verification panel</button>
  </form>
  ${panelPreview("verification", { type: "button", ...valuesFor("verification") })}
  </div>
  </section>

  <section class="panel-card" id="roles" aria-labelledby="roles-h"><h2 id="roles-h">Role panels</h2>
  <p class="muted">Re-post a panel made with <code class="inline">/rolepanel create</code>, in the same channel or another one. The new message replaces the old one; the roles and options stay the same.</p>
  ${(0, parts_1.permissionNote)(o.missing.roles)}
  ${rolePanels}
  </section>`,
    });
}
