"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.renderNotConfigured = renderNotConfigured;
exports.renderLanding = renderLanding;
exports.errorHints = errorHints;
exports.renderError = renderError;
exports.renderPicker = renderPicker;
exports.isAdministrator = isAdministrator;
const pages_1 = require("../../pages");
const cdn_1 = require("../cdn");
const shared_1 = require("../../pages/shared");
const layout_1 = require("./layout");
/* Public pages */
function renderNotConfigured(cfg) {
    return (0, layout_1.shell)(cfg, {
        title: "Dashboard not configured",
        path: "/dashboard",
        scripts: false,
        body: `${(0, layout_1.head)("The dashboard is not configured", "This copy of Aegis has the web dashboard turned off. Every setting is still available through slash commands in Discord.")}
  <ul class="notes">
    <li>Server owners: run <code class="inline">/config</code>, <code class="inline">/logging</code> or <code class="inline">/automod</code> in your server.</li>
    <li>Running your own copy? The setup steps are in <code class="inline">DEPLOYMENT.md</code> under Web dashboard.</li>
    <li><a href="/commands">Browse every command</a></li>
  </ul>`,
    });
}
function renderLanding(cfg, error) {
    const errors = {
        denied: "Discord login was cancelled. Nothing was shared.",
        state: "That login link expired or was opened in a different browser. Try again from this page.",
        discord: "Discord did not complete the login. Try again in a minute.",
    };
    const message = error && errors[error] ? `<div class="notice bad" role="alert"><p>${(0, pages_1.escapeHtml)(errors[error])}</p></div>` : "";
    const facts = [
        ["◎", "Only what it needs", `Your Discord username and the list of servers you are in. Aegis asks for the <code class="inline">identify</code> and <code class="inline">guilds</code> scopes only. It cannot read your messages or act as you.`],
        ["◷", "Seven-day sessions", "A session cookie keeps you signed in for up to 7 days. Logging out deletes the session."],
        ["⛨", "Checked on every page", "Every page checks that you have Manage Server or Administrator in that server, using a server list re-read from Discord at least every 10 minutes."],
        ["⟲", "Every change is logged", "Changes you make are recorded on the server's Activity page for 180 days."],
    ];
    const steps = [
        ["Log in with Discord", "Discord shows what Aegis asks for before you agree. Nothing is posted as you."],
        ["Pick a server", "Servers where you have Manage Server or Administrator and Aegis is a member are listed first; the rest can add Aegis."],
        ["Review and change", "Cases, appeals, automod, logging, welcome messages and the other modules, each on its own page with an on/off switch where the bot supports one."],
    ];
    return (0, layout_1.shell)(cfg, {
        title: "Dashboard",
        path: "/dashboard",
        scripts: false,
        body: `<section class="dash-landing dash-landing-v2">
    <div class="dash-landing-text">
      <span class="eyebrow">Aegis dashboard</span>
      <h1>Manage your server from the web</h1>
      <p class="lead">See every warning and ban, and change Aegis settings without typing commands. Log in with Discord. You need the Manage Server permission in that server.</p>
      ${message}
      <div class="btn-row"><a class="btn" href="/dashboard/login">Log in with Discord</a><a class="btn ghost" href="/docs">Read the guides</a></div>
      <p class="faint landing-fine">Details are in the <a href="/privacy#discord-login">privacy policy</a>. By logging in you accept the <a href="/terms">terms</a>.</p>
    </div>
    <ol class="landing-steps" aria-label="How it works">
      ${steps.map(([title, text], i) => `<li class="landing-step"><span class="landing-step-n" aria-hidden="true">${i + 1}</span><span class="landing-step-text"><strong>${(0, pages_1.escapeHtml)(title)}</strong><span>${text}</span></span></li>`).join("\n      ")}
    </ol>
  </section>
  <section class="landing-facts" aria-labelledby="landing-facts-h">
    <h2 class="section-title" id="landing-facts-h">What it can see</h2>
    <ul class="notes dash-facts">
      ${facts.map(([icon, title, text]) => `<li class="dash-fact"><span class="dash-fact-icon" aria-hidden="true">${icon}</span><strong>${(0, pages_1.escapeHtml)(title)}</strong><span>${text}</span></li>`).join("\n      ")}
    </ul>
  </section>`,
    });
}
/** What usually causes an error page's status, and what to try. Shown under the message. */
function errorHints(status) {
    switch (status) {
        case 400: return { label: "Bad request", hints: ["Go back and send the form again without editing the address.", "If you pasted a link, open the page from the menu instead."] };
        case 401: return { label: "Signed out", hints: ["Sessions last 7 days, and logging out anywhere ends this one.", "Log in again; anything you had typed was not saved."] };
        case 403: return { label: "No access", hints: ["You need Manage Server or Administrator in the server, or to own it.", "Roles changed in Discord can take a minute to reach the dashboard; reload after that.", "A form open for a long time expires: reload the page, then save again."] };
        case 404: return { label: "Not found", hints: ["The server, case or item may have been removed.", "Check that Aegis is still in the server, then refresh your server list."] };
        case 429: return { label: "Slow down", hints: ["The dashboard limits how fast pages and saves can be sent.", "Wait for the time above, then try again. Nothing is lost by waiting."] };
        case 503: return { label: "Temporarily unavailable", hints: ["Aegis could not reach its database or Discord just now.", "Your settings are safe. Try again in a minute, and check the status page if it continues."] };
        default: return status >= 500
            ? { label: "Something went wrong", hints: ["This one is on our side. Try again in a minute.", "If it keeps happening, the status page shows whether Aegis is having trouble."] }
            : { label: "Error", hints: [] };
    }
}
function renderError(cfg, o) {
    const action = o.action
        ? `<a class="btn" href="${(0, pages_1.escapeHtml)(o.action.href)}"${o.action.external ? ' rel="noopener noreferrer" target="_blank"' : ""}>${(0, pages_1.escapeHtml)(o.action.label)}</a>`
        : "";
    const info = errorHints(o.status);
    const status = Number.isInteger(o.status) && o.status >= 100 && o.status <= 599 ? String(o.status) : "";
    const hints = info.hints.length
        ? `<div class="dash-error-hints"><h2>What to try</h2><ul>${info.hints.map(h => `<li>${(0, pages_1.escapeHtml)(h)}</li>`).join("")}</ul></div>`
        : "";
    return (0, layout_1.shell)(cfg, {
        title: o.title,
        path: "/dashboard",
        viewer: o.viewer,
        scripts: false,
        body: `<section class="dash-error" data-status="${(0, pages_1.escapeHtml)(status)}">
    <div class="dash-error-code" aria-hidden="true"><span>${(0, pages_1.escapeHtml)(status || "!")}</span><small>${(0, pages_1.escapeHtml)(info.label)}</small></div>
    <div class="dash-error-body">
      ${(0, layout_1.head)(o.title, (0, pages_1.escapeHtml)(o.message))}
      <div class="btn-row">${action}<a class="btn ghost" href="/dashboard">Back to your servers</a><a class="btn ghost" href="/status">Service status</a></div>
      ${hints}
    </div>
  </section>`,
    });
}
/* Server picker */
function renderPicker(cfg, viewer, manageable, invitable, noticeCode, lastGuildId = null) {
    // The last server opened goes first, tagged, when the viewer still manages it.
    const ordered = lastGuildId && manageable.some(g => g.id === lastGuildId)
        ? [...manageable.filter(g => g.id === lastGuildId), ...manageable.filter(g => g.id !== lastGuildId)]
        : manageable;
    const role = (g) => (g.owner ? "Owner" : isAdministrator(g.permissions) ? "Administrator" : "Manage Server");
    const filter = manageable.length > 6
        ? `<div class="table-tools picker-tools" data-js-only><label class="visually-hidden" for="picker-q">Find a server</label>
    <input class="table-search" type="search" id="picker-q" placeholder="Find a server…" data-list-filter="picker-list" autocomplete="off">
    <span class="faint" data-list-filter-count="picker-list" aria-live="polite"></span></div>`
        : "";
    const list = manageable.length
        ? `${filter}<ul class="guild-list" id="picker-list">${ordered
            .map(g => `<li data-filter-text="${(0, pages_1.escapeHtml)(g.name.toLowerCase())}"><a class="guild-item${g.id === lastGuildId ? " last-used" : ""}" href="/dashboard/${(0, pages_1.escapeHtml)(g.id)}">${pickerIcon(g)}<span class="guild-text"><span class="name">${(0, pages_1.escapeHtml)(g.name)}</span><span class="guild-role">${(0, pages_1.escapeHtml)(role(g))}</span></span>${g.id === lastGuildId ? `<span class="tag">Last opened</span>` : ""}<span class="guild-go" aria-hidden="true">&rarr;</span></a></li>`)
            .join("")}</ul>
  <p class="empty-state" data-list-filter-empty="picker-list" hidden>No server matches that name.</p>`
        : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">∅</span><div class="empty-body"><strong>No servers to manage yet.</strong> Aegis is not in any server where you have Manage Server or Administrator.${cfg.inviteUrl && /^https:\/\//.test(cfg.inviteUrl) ? ` <a class="text-link" href="${(0, pages_1.escapeHtml)(cfg.inviteUrl)}" rel="noopener noreferrer">Add Aegis to a server</a>` : ""}</div></div>`;
    const invites = invitable.length
        ? `<h2 class="section-title">Servers without Aegis</h2>
  <p class="muted">You manage these, but Aegis is not in them.</p>
  <ul class="guild-list guild-list-invite">${invitable
            .map(({ guild, inviteUrl }) => `<li><div class="guild-item">${pickerIcon(guild)}<span class="guild-text"><span class="name">${(0, pages_1.escapeHtml)(guild.name)}</span></span>${inviteUrl
            ? `<span class="guild-actions"><a class="btn ghost sm" href="${(0, pages_1.escapeHtml)(inviteUrl)}" rel="noopener noreferrer">Add Aegis<span class="visually-hidden"> to ${(0, pages_1.escapeHtml)(guild.name)}</span></a> <button class="copy-btn" type="button" data-copy="${(0, pages_1.escapeHtml)(inviteUrl)}" aria-label="Copy the invite link for ${(0, pages_1.escapeHtml)(guild.name)}">Copy link</button></span>`
            : ""}</div></li>`)
            .join("")}</ul>
  <p class="muted invite-help">The button opens Discord's own page in your browser, where you pick the permissions and confirm. Discord may offer to open its app; if that stalls, choose to continue in the browser, or copy the link and open it in a browser where you are signed in to discord.com. When you are done, come back and refresh the list below.</p>`
        : "";
    const strip = (0, shared_1.statStrip)([
        { label: "Ready to manage", value: (0, shared_1.fmtNum)(manageable.length), note: manageable.length === 1 ? "server" : "servers" },
        { label: "Without Aegis", value: (0, shared_1.fmtNum)(invitable.length), note: invitable.length ? "add it below" : "" },
    ], "Your servers at a glance");
    return (0, layout_1.shell)(cfg, {
        title: "Your servers",
        path: "/dashboard",
        viewer,
        body: `${(0, layout_1.head)("Your servers", "Servers where you have Manage Server or Administrator and Aegis is a member.", [], { eyebrow: "Dashboard", actions: `<form class="dash-action picker-refresh" method="post" action="/dashboard/refresh">
    ${(0, layout_1.csrfField)(viewer)}
    <button class="btn ghost sm" type="submit" title="Added Aegis somewhere or got a new role? Re-read your servers from Discord">↻ Refresh the list</button>
  </form>` })}
  ${(0, layout_1.notice)(noticeCode)}
  ${manageable.length + invitable.length > 0 ? strip : ""}
  <section class="picker-section" aria-labelledby="picker-manage-h">
    <h2 class="section-title" id="picker-manage-h">Ready to manage</h2>
    ${list}
  </section>
  ${invites ? `<section class="picker-section picker-invite" aria-label="Servers without Aegis">${invites}</section>` : ""}
  <p class="muted picker-foot">Added Aegis somewhere or got a new role? Use <strong>Refresh the list</strong> at the top; the dashboard also re-reads it from Discord at least every 10 minutes.</p>`,
    });
}
/** True when a Discord permission bitfield (decimal string) holds Administrator. */
function isAdministrator(permissions) {
    return typeof permissions === "string" && /^\d{1,30}$/.test(permissions) && (BigInt(permissions) & 8n) !== 0n;
}
/** A server icon from Discord's CDN for the picker, else its initial. */
function pickerIcon(g) {
    const url = (0, cdn_1.guildIconUrl)(g.id, g.icon ?? null, 96);
    if (url && (0, cdn_1.isDiscordCdnUrl)(url))
        return `<img class="g-icon picker-icon has-img" src="${(0, pages_1.escapeHtml)(url)}" alt="" width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
    const ch = Array.from(g.name.trim())[0] ?? "?";
    return `<span class="g-icon picker-icon" aria-hidden="true">${(0, pages_1.escapeHtml)(ch.toUpperCase())}</span>`;
}
