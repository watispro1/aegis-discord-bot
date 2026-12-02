"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TEST_SAMPLES = exports.AUTOMOD_TEST_MAX = void 0;
exports.automodTestPanel = automodTestPanel;
/** The "Test a message" panel on the Automod settings page. Nothing is saved or posted. */
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
/** Longest message the preview accepts (Discord's own message limit). */
exports.AUTOMOD_TEST_MAX = 2000;
const ACTION_TEXT = { delete: "deletes the message", warn: "deletes it and warns the member", timeout: "deletes it and times the member out" };
/** One-click examples that fill the box (dashboard.js); the test still runs on the server. */
exports.TEST_SAMPLES = [
    ["Invite link", "Join my server: discord.gg/example"],
    ["Shouting", "THIS IS THE BEST SERVER EVER JOIN NOW"],
    ["Mass mentions", "<@100000000000000001> <@100000000000000002> <@100000000000000003> <@100000000000000004> <@100000000000000005> <@100000000000000006>"],
    ["Link", "Free stuff at https://example.com/gift"],
];
function resultBlock(r) {
    const verdict = r.acting
        ? `<p class="status-pill off">Would be caught</p><p>Automod ${(0, pages_1.escapeHtml)(ACTION_TEXT[r.acting.action] ?? r.acting.action)} (<strong>${(0, pages_1.escapeHtml)(r.acting.label)}</strong>: ${(0, pages_1.escapeHtml)(r.acting.detail)}).</p>`
        : `<p class="status-pill on">Would pass</p><p>No enabled rule matches this message.</p>`;
    const all = r.hits.length > 1
        ? `<p class="muted">Also matches: ${r.hits.slice(1).map(h => `${(0, pages_1.escapeHtml)(h.label)} (${(0, pages_1.escapeHtml)(h.detail)})`).join(", ")}. Automod acts on the first rule only.</p>`
        : "";
    const off = r.offButWouldMatch.length
        ? `<p class="muted">Would match if switched on: ${r.offButWouldMatch.map(pages_1.escapeHtml).join(", ")}.</p>`
        : "";
    return `<div class="preview" role="status" aria-live="polite">${verdict}${all}${off}</div>`;
}
function automodTestPanel(ctx, state) {
    const action = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/settings/automod/test`;
    const content = state?.content ?? "";
    return `<section class="panel-card" aria-labelledby="am-test-h" id="automod-test">
    <h2 id="am-test-h">Test a message</h2>
    <p class="muted">Checks text against the <strong>saved</strong> rules, as if a member without an exempt role posted it in a channel that isn't exempt. Nothing is posted or stored. Message spam and duplicate messages depend on what was posted before, so they can't be tested here, and your server's own vanity invite is treated like any other invite. Server staff with Manage Server are always exempt.</p>
    <form class="dash-form" method="post" action="${action}" novalidate>
      ${(0, layout_1.csrfField)(ctx.viewer)}
      <div class="field">
        <label for="f-am-test">Message</label>
        <textarea id="f-am-test" name="content" maxlength="${exports.AUTOMOD_TEST_MAX}" rows="3" spellcheck="false" data-count-max="${exports.AUTOMOD_TEST_MAX}"${state?.error ? ' aria-invalid="true" aria-describedby="f-am-test-err"' : ""}>${(0, pages_1.escapeHtml)(content)}</textarea>
        ${state?.error ? `<p class="field-error" id="f-am-test-err">${(0, pages_1.escapeHtml)(state.error)}</p>` : ""}
      </div>
      <div class="btn-row">
        <button class="btn ghost" type="submit">Test message</button>
        <span class="test-samples" role="group" aria-label="Try an example">${exports.TEST_SAMPLES.map(([label, text]) => `<button type="button" class="chip" data-fill-target="f-am-test" data-fill-text="${(0, pages_1.escapeHtml)(text)}">${(0, pages_1.escapeHtml)(label)}</button>`).join("")}</span>
      </div>
    </form>
    ${state?.result ? resultBlock(state.result) : ""}
  </section>`;
}
