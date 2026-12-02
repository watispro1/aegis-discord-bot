"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.transcriptKeepText = transcriptKeepText;
exports.modmailValues = modmailValues;
exports.renderModmail = renderModmail;
exports.renderTranscript = renderTranscript;
/** ModMail page (/:guildId/modmail) and the transcript viewer. No inline styles or scripts. */
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
const form_1 = require("./form");
const embedBuilder_1 = require("./embedBuilder");
const parts_1 = require("./parts");
const moduleKit_1 = require("./moduleKit");
const premium_1 = require("../../../config/premium");
/** How long closed transcripts are kept here, with the Premium length on a free server. */
function transcriptKeepText(ctx) {
    const days = (0, premium_1.limitValue)("modmailTranscriptDays", ctx.premium === true);
    const more = ctx.premium === true ? "" : ` <a href="/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/premium">Premium keeps them ${premium_1.PREMIUM_LIMITS.modmailTranscriptDays.premium} days</a>.`;
    return `Kept for ${days} days after a conversation closes; the length is set when it closes.${more}`;
}
function modmailValues(c) {
    return {
        enabled: c.enabled, channelId: c.channelId ?? "", staffRoleId: c.staffRoleId ?? "", pingStaff: c.pingStaff,
        relayPrefix: c.relayPrefix, anonymousByDefault: c.anonymousByDefault,
        mg_on: Boolean(c.greeting), mc_on: Boolean(c.closeMessage),
        ...(0, embedBuilder_1.embedValues)(c.greeting, "mg_"), ...(0, embedBuilder_1.embedValues)(c.closeMessage, "mc_"),
    };
}
function ticketTable(ctx, id, rows, closed) {
    const g = (0, pages_1.escapeHtml)(ctx.guild.id);
    const tools = rows.length > 1 ? (0, moduleKit_1.listTools)(id, {
        search: closed ? "Filter transcripts by member or reason" : "Filter open conversations",
        sorts: closed
            ? [{ value: "when:desc", label: "Closed most recently" }, { value: "when:asc", label: "Closed longest ago" }, { value: "messages:desc", label: "Most messages" }]
            : [{ value: "when:asc", label: "Waiting longest" }, { value: "when:desc", label: "Newest first" }, { value: "messages:desc", label: "Most messages" }],
    }) : "";
    return `${tools}<div class="table-wrap"><table class="case-table" id="${id}"${(0, moduleKit_1.pagedTable)(15)}><caption class="visually-hidden">${closed ? "Closed conversations" : "Open conversations"}</caption>
    <thead><tr><th scope="col">Member</th><th scope="col">${closed ? "Closed" : "Opened"}</th><th scope="col">Messages</th><th scope="col">${closed ? "Reason" : "Thread"}</th><th scope="col"><span class="visually-hidden">Actions</span></th></tr></thead>
    <tbody>${rows.map(r => `<tr${(0, moduleKit_1.rowAttrs)(null, { when: (closed ? r.closedAt ?? r.createdAt : r.createdAt).getTime(), messages: r.messageCount })}>
      <td data-label="Member">${(0, layout_1.person)(ctx, r.userId)} ${(0, layout_1.copyId)(r.userId)}</td>
      <td data-label="${closed ? "Closed" : "Opened"}">${(0, layout_1.relTime)(closed ? r.closedAt : r.createdAt)}</td>
      <td data-label="Messages">${r.messageCount}</td>
      <td data-label="${closed ? "Reason" : "Thread"}">${closed ? (0, pages_1.escapeHtml)(r.closeReason ?? "—") : `<a href="https://discord.com/channels/${g}/${(0, pages_1.escapeHtml)(r.threadId)}" rel="noopener">Open in Discord</a>`}</td>
      <td data-label="Actions" class="cell-actions-td"><a class="btn sm ghost" href="/dashboard/${g}/modmail/${(0, pages_1.escapeHtml)(r.id)}">${closed ? "Transcript" : "Read so far"}</a></td></tr>`).join("")}</tbody></table></div>${rows.length > 1 ? (0, moduleKit_1.listFoot)(id) : ""}`;
}
function renderModmail(cfg, ctx, o) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/modmail`;
    const ov = o.overview;
    const f = new form_1.Form(o.state ?? { values: modmailValues(ov.config), errors: {} }, "mm-");
    const live = Boolean(ov.config.enabled && ov.config.channelId);
    const sample = { user: `@${ctx.viewer.username}`, username: ctx.viewer.username, server: ctx.guild.name, memberCount: ctx.guild.memberCount ?? 0 };
    const blocked = ov.config.blockedUserIds.length
        ? `<ul class="plain-list">${ov.config.blockedUserIds.map(id => `<li>${(0, layout_1.person)(ctx, id)} ${(0, layout_1.copyId)(id)} ${(0, parts_1.actionButton)(`${base}/unblock`, ctx.viewer.csrf, "Unblock", { fields: { userId: id }, confirm: "Unblock this member? They can open ModMail conversations again." })}</li>`).join("")}</ul>`
        : (0, layout_1.emptyState)("Nobody is blocked.", "Block a member here or with <code class=\"inline\">/modmail block</code>.");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "modmail",
        title: "ModMail",
        lead: "Members DM Aegis and staff answer from a private thread (or forum post). Same as <code class=\"inline\">/modmail</code>.",
        path: base,
        body: `${(0, layout_1.notice)(o.noticeCode)}
  ${(0, moduleKit_1.summaryStrip)([
            { label: "Status", value: live ? "On" : "Off", tone: live ? "ok" : ov.config.enabled ? "warn" : "off", hint: live ? "Members can DM Aegis" : ov.config.enabled ? "Pick a staff channel" : "Turned off" },
            { label: "Open", value: ov.open.length, tone: ov.open.length ? "warn" : undefined, hint: ov.open.length ? "Waiting for staff" : "Nothing waiting" },
            { label: "Transcripts", value: ov.closed.length, hint: `Kept ${(0, premium_1.limitValue)("modmailTranscriptDays", ctx.premium === true)} days` },
            { label: "Blocked", value: ov.config.blockedUserIds.length },
        ], "ModMail summary")}
  ${(0, moduleKit_1.sectionJump)([["mm-open-h", "Open"], ["mm-closed-h", "Transcripts"], ["mm-cfg-h", "Settings"], ["mm-block-h", "Blocked"]])}
  ${ov.config.enabled && !ov.config.channelId ? `<p class="callout warn">ModMail is on but has no staff channel, so DMs can't reach staff. <a href="#f-mm-channelId">Pick one in Settings</a>.</p>` : ""}
  <section class="panel-card" aria-labelledby="mm-open-h"><h2 id="mm-open-h">Open conversations ${ov.open.length ? (0, moduleKit_1.pill)(`${ov.open.length} waiting`, "warn") : ""}</h2>
    ${ov.open.length ? ticketTable(ctx, "mm-open", ov.open, false) : live ? (0, layout_1.emptyState)("No open conversations.", "New DMs to Aegis show up here.") : (0, layout_1.emptyState)("No open conversations.", "ModMail is off, so members can't open one yet.", { label: "Set up ModMail", href: "#mm-cfg-h" })}</section>
  <section class="panel-card" aria-labelledby="mm-closed-h"><h2 id="mm-closed-h">Transcripts</h2>
    <p class="faint">${transcriptKeepText(ctx)}</p>
    ${ov.closed.length ? ticketTable(ctx, "mm-closed", ov.closed, true) : (0, layout_1.emptyState)("No transcripts yet.", "They appear when a conversation is closed.")}</section>
  <section class="panel-card" aria-labelledby="mm-cfg-h"><h2 id="mm-cfg-h">Settings</h2>
    ${(0, moduleKit_1.helpPanel)("How ModMail works", [
            ["Staff channel", "Each conversation opens as a private thread here (or a post, if you set a forum with <code class=\"inline\">/modmail setup</code>). Keep it staff-only."],
            ["Replying", "Staff reply with <code class=\"inline\">/modmail reply</code>, or by starting a thread message with the reply prefix. Other thread messages stay internal."],
            ["Anonymous replies", "The member sees “Staff” instead of the moderator's name. Staff can still choose per reply."],
            ["Greeting and close message", "Optional embeds the member gets when a conversation opens or closes. Off uses Aegis's short default text."],
        ])}
    ${(0, parts_1.errorSummary)(o.state?.errors ?? {}, "f-mm-")}
    <form class="dash-form" method="post" action="${base}/settings" novalidate data-track-changes>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      ${f.checkbox("enabled", "Turn on ModMail", "Members who share this server with Aegis can DM it to reach staff.")}
      <div class="field-row two">
        ${f.select("channelId", "Staff channel", (0, form_1.channelOptions)(o.channels, "Pick a channel"), "Private threads open here. Keep it staff-only. Use /modmail setup to pick a forum instead.")}
        ${f.select("staffRoleId", "Staff role", (0, form_1.roleOptions)(o.roles, "Manage Server only"), "Members with this role can answer and close.")}
      </div>
      ${f.checkbox("pingStaff", "Ping the staff role when a new conversation opens", "The only ping ModMail ever sends.")}
      ${f.checkbox("anonymousByDefault", "Reply anonymously by default")}
      ${f.text("relayPrefix", "Thread reply prefix", 8, "Staff messages in a thread starting with this are sent to the member. Blank turns it off.", ' spellcheck="false" autocapitalize="off"')}
      ${f.checkbox("mg_on", "Custom greeting (sent when a conversation opens)")}
      ${(0, embedBuilder_1.embedBuilder)(f, "mg_", { legend: "Greeting", sample })}
      ${f.checkbox("mc_on", "Custom close message")}
      ${(0, embedBuilder_1.embedBuilder)(f, "mc_", { legend: "Close message", sample })}
      <button class="btn" type="submit" data-save-button>Save ModMail settings</button>
    </form>
  </section>
  <section class="panel-card" aria-labelledby="mm-block-h"><h2 id="mm-block-h">Blocked members</h2>
    ${blocked}
    <form class="dash-form inline-form" method="post" action="${base}/block" data-confirm="Block this user from ModMail? Their DMs to Aegis are ignored until unblocked.">${(0, layout_1.csrfField)(ctx.viewer)}
      <label for="mm-block-id">User ID</label> <input id="mm-block-id" name="userId" inputmode="numeric" pattern="\\d{17,20}" maxlength="20" autocomplete="off">
      <button class="btn sm danger" type="submit">Block</button></form>
  </section>`,
    });
}
function renderTranscript(cfg, ctx, t) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/modmail`;
    const lines = t.lines.length
        ? `<ol class="transcript">${t.lines.map(l => `<li class="${l.fromStaff ? "staff" : "member"}"><span class="faint">${(0, layout_1.relTime)(l.at)}</span> <strong>${(0, pages_1.escapeHtml)(l.authorTag)}</strong>${l.fromStaff ? ` <span class="tag">${l.anonymous ? "staff, anonymous" : "staff"}</span>` : ""}<p>${(0, pages_1.escapeHtml)(l.content)}</p></li>`).join("")}</ol>`
        : (0, layout_1.emptyState)("No messages.", "This conversation has no saved messages.");
    return (0, parts_1.modulePage)(cfg, ctx, {
        active: "modmail",
        title: "ModMail transcript",
        lead: `${(0, layout_1.person)(ctx, t.userId)} · opened ${(0, layout_1.relTime)(t.createdAt)}${t.closedAt ? ` · closed ${(0, layout_1.relTime)(t.closedAt)}` : " · still open"}${t.closeReason ? ` · ${(0, pages_1.escapeHtml)(t.closeReason)}` : ""}`,
        path: `${base}/${(0, pages_1.escapeHtml)(t.id)}`,
        body: `<p><a href="${base}">← Back to ModMail</a></p><section class="panel-card">${lines}</section>`,
    });
}
