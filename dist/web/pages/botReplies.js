"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SHOWCASE_NAMES = void 0;
exports.showcaseTrust = showcaseTrust;
exports.showcaseIncidentSummary = showcaseIncidentSummary;
exports.barHtml = barHtml;
exports.trustReply = trustReply;
exports.incidentReply = incidentReply;
exports.botShowcase = botShowcase;
/**
 * Faithful HTML recreations of two real Aegis replies in Discord: /trust user
 * (Trust Score embed) and /incident start (Incident Mode embed). Pure HTML and
 * classes only (no images, inline styles or scripts), so it passes the CSP.
 *
 * The numbers are not typed in by hand: the Trust Score example runs the real
 * scoring engine (computeTrust) on made-up facts, and the incident summary
 * lines come from the real summarizeIncident(), so the wording always matches
 * what the bot sends. Every name, ID and time is fictional.
 */
const trustEngine_1 = require("../../services/trustEngine");
const trustScore_1 = require("../../services/trustScore");
const incidentLogic_1 = require("../../services/incidentLogic");
const shared_1 = require("./shared");
const DAY = 86_400_000;
/** Fixed "now" so the example never changes between renders. */
const NOW = Date.UTC(2026, 0, 15, 20, 14);
/** Made-up people. Never real users, servers or IDs. */
exports.SHOWCASE_NAMES = { moderator: "mod_rowan", member: "pixel_fern", incidentId: "7f3a91c2" };
function showcaseTrust() {
    return (0, trustEngine_1.computeTrust)({
        accountCreatedAt: new Date(NOW - 692 * DAY),
        joinedAt: new Date(NOW - 13 * DAY),
        verified: true,
        messageCount: 44,
        activeDays30: 3,
        lastActiveAt: new Date(NOW - 2 * DAY),
        warnings: [],
        cases: [],
        automodHits30: 0,
        gateFlags: 0,
    }, "balanced", NOW);
}
function showcaseIncidentSummary() {
    const started = new Date(NOW - 6 * 60_000);
    const ch = (name) => ({ channelId: name, name, slowmode: { from: 0, to: 10 } });
    return (0, incidentLogic_1.summarizeIncident)({
        startedAt: started,
        endedAt: new Date(NOW),
        counts: { joins: 23, gated: 19, cases: 19, deleted: 41 },
        changes: [ch("general"), ch("memes"), ch("media"), ch("introductions")],
        invitesPaused: false,
        caseIds: [],
    });
}
/** The 🚨 emoji as a small SVG, so it renders the same without an emoji font. */
const SIREN = `<svg class="dcx-siren" viewBox="0 0 20 20" width="18" height="18" aria-hidden="true" focusable="false"><rect x="3" y="15" width="14" height="3" rx="1" fill="#b9bbbe"/><path d="M5 15V10a5 5 0 0 1 10 0v5z" fill="#ed4245"/><path d="M10 7v5M8 9.5l4 0" stroke="#fff" stroke-width="1.4"/><path d="M10 1v2M3 4l1.4 1.4M17 4l-1.4 1.4" stroke="#ed4245" stroke-width="1.4"/></svg>`;
/**
 * The score bar exactly as the bot sends it: scoreBar() gives ten emoji
 * squares (🟩 80+, 🟦 60+, 🟨 40+, 🟧 20+, 🟥 below, ⬛ empty) in the embed
 * description, outside any code span. Each square is drawn as a small SVG in
 * the Twemoji colour Discord uses, so it looks the same on machines without
 * an emoji font. The emoji text itself stays in the aria-label.
 */
const SQUARE_FILL = {
    "🟩": "#78b159", "🟦": "#55acee", "🟨": "#fdcb58", "🟧": "#f4900c", "🟥": "#dd2e44", "⬛": "#31373d",
};
function barHtml(score) {
    const bar = (0, trustScore_1.scoreBar)(score);
    const squares = [...bar].map(ch => {
        const fill = SQUARE_FILL[ch] ?? SQUARE_FILL["⬛"];
        return `<svg class="dcx-sq" viewBox="0 0 36 36" width="18" height="18" aria-hidden="true" focusable="false"><rect x="1" y="1" width="34" height="34" rx="4" fill="${fill}"/></svg>`;
    }).join("");
    return `<div class="dcx-bar" role="img" aria-label="Score bar ${(0, shared_1.escapeHtml)(bar)}, ${score} out of 100">${squares}</div>`;
}
const BAND_CLASS = {
    trusted: "green", established: "blurple", neutral: "yellow", low: "orange", "high-risk": "red",
};
/** Discord's light markdown: `code` and **bold**, on already-escaped text. */
function md(text) {
    return (0, shared_1.escapeHtml)(text)
        .replace(/`([^`]+)`/g, '<code class="dcx-code">$1</code>')
        .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
}
function frame(command, time, content, embed, label) {
    return `<div class="dc dcx" role="group" aria-label="${(0, shared_1.escapeHtml)(label)}">
      <div class="dcx-reply"><span class="dcx-reply-line" aria-hidden="true"></span><span class="dcx-mini-av" aria-hidden="true"></span><b>${(0, shared_1.escapeHtml)(exports.SHOWCASE_NAMES.moderator)}</b> used <span class="dcx-cmdref">${(0, shared_1.escapeHtml)(command)}</span></div>
      <div class="dc-msg dcx-msg">
        <div class="dc-avatar bot dcx-av" aria-hidden="true"><svg viewBox="0 0 24 24" width="20" height="20" focusable="false"><path d="M12 3 19 6v6c0 4.4-3 7.6-7 9-4-1.4-7-4.6-7-9V6l7-3Z" fill="none" stroke="currentColor" stroke-width="2"/></svg></div>
        <div class="dcx-main">
          <div class="dc-name">Aegis<span class="dc-tag">APP</span><small>Today at ${(0, shared_1.escapeHtml)(time)}</small></div>
          ${content ? `<div class="dcx-content">${content}</div>` : ""}
          ${embed}
          <div class="dcx-eph"><span aria-hidden="true">◉</span> Only you can see this · <span class="dcx-link">Dismiss message</span></div>
        </div>
      </div>
    </div>`;
}
function trustReply() {
    const r = showcaseTrust();
    const rows = r.factors.map(f => `<li><code class="dcx-pts">${(0, shared_1.escapeHtml)((0, trustEngine_1.formatPoints)(f.points))}</code><span><strong>${(0, shared_1.escapeHtml)(f.label)}</strong> · ${(0, shared_1.escapeHtml)(f.detail)}</span></li>`).join("");
    const embed = `<div class="dc-embed dcx-embed ${BAND_CLASS[r.band]}">
            <div class="dcx-author"><span class="dcx-mini-av alt" aria-hidden="true"></span>Trust Score — ${(0, shared_1.escapeHtml)(exports.SHOWCASE_NAMES.member)}</div>
            <div class="dcx-title">${r.score}/100 · ${(0, shared_1.escapeHtml)(r.bandLabel)}</div>
            ${barHtml(r.score)}
            <div class="dcx-field-name">Why</div>
            <ul class="dcx-factors">${rows}</ul>
            <div class="dcx-footer">Preset: ${(0, shared_1.escapeHtml)(r.preset)} · counts and dates only, never message content</div>
          </div>`;
    return frame("/trust user", "20:14", "", embed, `Example Trust Score reply for ${exports.SHOWCASE_NAMES.member}`);
}
function incidentReply() {
    const summary = showcaseIncidentSummary().map(l => `<div>${(0, shared_1.escapeHtml)(l)}</div>`).join("");
    const content = `${SIREN}Incident Mode is on. Staff were alerted in the mod log (no pings).<br>Live timeline: <span class="dcx-link">aegis-d7af.fadehost.app/dashboard/…/incident</span>`;
    const embed = `<div class="dc-embed dcx-embed red">
            <div class="dcx-title">${SIREN}Incident Mode is on</div>
            <div class="dcx-desc"><strong>Reason:</strong> Raid of brand-new accounts in #general<br>Ends <span class="dcx-ts">in an hour</span> (<span class="dcx-ts">21:20</span>) or with ${md("`/incident end`")}.</div>
            <div class="dcx-field-name">Summary</div>
            <div class="dcx-field-val">${summary}</div>
            <div class="dcx-inline">
              <div><div class="dcx-field-name">Join gate</div><div class="dcx-field-val">Time out (${(0, shared_1.escapeHtml)((0, incidentLogic_1.formatMinutes)(60))}) accounts under 7 day(s)</div></div>
              <div><div class="dcx-field-name">Slowmode</div><div class="dcx-field-val">10s</div></div>
            </div>
            <div class="dcx-footer">Incident ${(0, shared_1.escapeHtml)(exports.SHOWCASE_NAMES.incidentId)} · started by ${(0, shared_1.escapeHtml)(exports.SHOWCASE_NAMES.moderator)}</div>
          </div>`;
    return frame("/incident start", "20:20", content, embed, "Example Incident Mode reply");
}
/**
 * The two replies side by side (stacked on narrow screens). `headingId` lets
 * each page give the section its own heading level and id.
 */
function botShowcase(opts) {
    const h = `h${opts.level ?? 2}`;
    return `<section class="showcase" id="${(0, shared_1.escapeHtml)(opts.id)}" aria-labelledby="${(0, shared_1.escapeHtml)(opts.id)}-title">
  <div class="section-head">
    <${h} id="${(0, shared_1.escapeHtml)(opts.id)}-title">${(0, shared_1.escapeHtml)(opts.title)}</${h}>
    <p>${opts.lead}</p>
  </div>
  <div class="showcase-grid">
    <figure class="showcase-item">
      <figcaption><strong>Trust Score</strong> <span class="showcase-cmd">/trust user</span> <span class="f-badge">Example — names are made up</span></figcaption>
      ${trustReply()}
      <p class="showcase-note">Every point is explained. The numbers come from the real scoring rules.</p>
    </figure>
    <figure class="showcase-item">
      <figcaption><strong>Incident Mode</strong> <span class="showcase-cmd">/incident start</span> <span class="f-badge">Example — names are made up</span></figcaption>
      ${incidentReply()}
      <p class="showcase-note">One command slows channels and gates new accounts. Ending it restores each channel exactly.</p>
    </figure>
  </div>
</section>`;
}
