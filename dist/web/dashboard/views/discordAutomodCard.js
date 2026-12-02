"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.discordAutomodCard = discordAutomodCard;
/**
 * The "Discord AutoMod" card on the Automod settings page: whether Aegis has
 * made Discord-native rules here, with Set up, Sync and Remove. Plain
 * CSRF-protected form posts; Remove needs its tick box, checked again on the
 * server. No inline scripts or styles.
 */
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
const moduleKit_1 = require("./moduleKit");
const MANAGE_SERVER_STEPS = "Aegis needs the Manage Server permission to create Discord AutoMod rules; Discord's Auto Moderation API requires it. The invite asks for it, so it is missing only if Aegis was added before the invite included it or someone removed it. Give Aegis's role Manage Server in Server Settings → Roles (or open the invite again), then reload this page.";
function button(action, ctx, label, style) {
    return `<form method="post" action="${(0, pages_1.escapeHtml)(action)}">${(0, layout_1.csrfField)(ctx.viewer)}<button class="btn ${style}" type="submit">${(0, pages_1.escapeHtml)(label)}</button></form>`;
}
function discordAutomodCard(ctx, s) {
    if (!s)
        return "";
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}/settings/automod/discord`;
    const state = !s.botCanManage ? (0, moduleKit_1.pill)("Needs Manage Server", "warn")
        : s.active ? (0, moduleKit_1.pill)(`${s.ruleCount} rule${s.ruleCount === 1 ? "" : "s"} active`, "ok") : (0, moduleKit_1.pill)("Not set up", "info");
    const result = s.result
        ? `<div class="notice${s.result.ok ? "" : " bad"}" role="status"><p>${s.result.lines.map(pages_1.escapeHtml).join("<br>")}</p></div>`
        : "";
    const details = s.active
        ? `<p>Turned on: ${s.kinds.map(pages_1.escapeHtml).join("; ") || "none"}.</p>
      <p class="muted">Last change ${(0, layout_1.relTime)(s.lastSyncAt)}.${s.lastError ? ` Last problem: ${(0, pages_1.escapeHtml)(s.lastError)}` : ""}</p>`
        : `<p>Set up creates Discord's spam filter, the profanity, sexual content and slur lists, a mention-spam rule with raid protection, an invite-link rule that lets your own invites through, and a rule for your blocked words if you have any. Each blocks the message and alerts your log channel; rules whose automod action is a timeout also time the member out.</p>`;
    const actions = !s.botCanManage
        ? `<p class="field-error">${(0, pages_1.escapeHtml)(MANAGE_SERVER_STEPS)}</p>`
        : `<div class="btn-row">
        ${button(`${base}/setup`, ctx, s.active ? "Set up again" : "Set up Discord AutoMod", "")}
        ${s.active ? button(`${base}/sync`, ctx, "Sync with these settings", "ghost") : ""}
      </div>
      ${s.active || s.ruleCount ? `<details class="cancel-gw"><summary class="btn sm ghost">Remove…</summary>
        <form class="confirm-form" method="post" action="${(0, pages_1.escapeHtml)(`${base}/remove`)}">
          ${(0, layout_1.csrfField)(ctx.viewer)}
          <label><input type="checkbox" name="confirm" value="yes" required> Delete the Discord AutoMod rules Aegis made. Rules made by people or other apps stay, and Aegis's own automod keeps running.</label>
          <button class="btn sm danger" type="submit">Remove Aegis's rules</button>
        </form>
      </details>` : ""}`;
    return `<section class="panel-card" aria-labelledby="discord-am-h" id="discord-automod" data-discord-automod>
    <h2 id="discord-am-h">Discord AutoMod ${state}</h2>
    <p class="muted">Aegis can also create Discord's own AutoMod rules from the settings on this page. They run inside Discord, so they keep blocking messages even when Aegis is offline. Once they are set up, saving a setting above updates them automatically after a few seconds; Sync does it right away.</p>
    ${result}
    ${details}
    ${actions}
  </section>`;
}
