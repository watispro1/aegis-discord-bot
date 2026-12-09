import { escapeHtml as esc, type SiteConfig } from "../../pages";
import type { OAuthGuild } from "../permissions";
import { guildIconUrl, isDiscordCdnUrl } from "../cdn";
import { fmtNum, statStrip } from "../../pages/shared";
import { type Viewer, csrfField, fmtDate, head, notice, shell } from "./layout";
import { loginHref, safeReturnPath } from "../returnTo";

/* Public pages */

export function renderNotConfigured(cfg: SiteConfig): string {
  return shell(cfg, {
    title: "Dashboard not configured",
    path: "/dashboard",
    scripts: false,
    body: `${head("The dashboard is not configured", "This copy of Thalor has the web dashboard turned off. Every setting is still available through slash commands in Discord.")}
  <ul class="notes">
    <li>Server owners: run <code class="inline">/config</code>, <code class="inline">/logging</code> or <code class="inline">/automod</code> in your server.</li>
    <li>Running your own copy? The setup steps are in <code class="inline">DEPLOYMENT.md</code> under Web dashboard.</li>
    <li><a href="/commands">Browse every command</a></li>
  </ul>`,
  });
}

export function renderLanding(cfg: SiteConfig, error: string | null, next: string | null = null): string {
  const errors: Record<string, string> = {
    denied: "Discord login was cancelled. Nothing was shared.",
    state: "That login link expired or was opened in a different browser. Try again from this page.",
    discord: "Discord did not complete the login. Try again in a minute.",
  };
  const message = error && errors[error] ? `<div class="notice bad" role="alert"><p>${esc(errors[error])}</p></div>` : "";
  // Came from a dashboard link while signed out (or the session ended): say so, and come back there after login.
  const back = safeReturnPath(next);
  const resume = back && !message
    ? `<div class="notice" role="status" data-login-resume><p>Log in to continue. You'll go straight back to the page you were opening.</p></div>`
    : "";
  const facts: Array<[string, string, string]> = [
    ["◎", "Only what it needs", `Your Discord username and the list of servers you are in. Thalor asks for the <code class="inline">identify</code> and <code class="inline">guilds</code> scopes only. It cannot read your messages or act as you.`],
    ["◷", "Seven-day sessions", "A session cookie keeps you signed in for up to 7 days. Logging out deletes the session."],
    ["⛨", "Checked on every page", "Every page checks that you have Manage Server or Administrator in that server, using a server list re-read from Discord at least every 10 minutes."],
    ["⟲", "Every change is logged", "Changes you make are recorded on the server's Activity page for 180 days."],
  ];
  const steps: Array<[string, string]> = [
    ["Log in with Discord", "Discord shows what Thalor asks for before you agree. Nothing is posted as you."],
    ["Pick a server", "Servers where you have Manage Server or Administrator and Thalor is a member are listed first; the rest can add Thalor."],
    ["Review and change", "Cases, appeals, automod, logging, welcome messages and the other modules, each on its own page with an on/off switch where the bot supports one."],
  ];
  return shell(cfg, {
    title: "Dashboard",
    path: "/dashboard",
    scripts: false,
    body: `<section class="dash-landing dash-landing-v2">
    <div class="dash-landing-text">
      <span class="eyebrow">Thalor dashboard</span>
      <h1>Manage your server from the web</h1>
      <p class="lead">See every warning and ban, and change Thalor settings without typing commands. Log in with Discord. You need the Manage Server permission in that server.</p>
      ${message}${resume}
      <div class="btn-row"><a class="btn" href="${esc(loginHref(back))}">Log in with Discord</a><a class="btn ghost" href="/docs">Read the guides</a></div>
      <p class="faint landing-fine">Details are in the <a href="/privacy#discord-login">privacy policy</a>. By logging in you accept the <a href="/terms">terms</a>.</p>
    </div>
    <ol class="landing-steps" aria-label="How it works">
      ${steps.map(([title, text], i) => `<li class="landing-step"><span class="landing-step-n" aria-hidden="true">${i + 1}</span><span class="landing-step-text"><strong>${esc(title)}</strong><span>${text}</span></span></li>`).join("\n      ")}
    </ol>
  </section>
  <section class="landing-facts" aria-labelledby="landing-facts-h">
    <h2 class="section-title" id="landing-facts-h">What it can see</h2>
    <ul class="notes dash-facts">
      ${facts.map(([icon, title, text]) => `<li class="dash-fact"><span class="dash-fact-icon" aria-hidden="true">${icon}</span><strong>${esc(title)}</strong><span>${text}</span></li>`).join("\n      ")}
    </ul>
  </section>`,
  });
}

/** What usually causes an error page's status, and what to try. Shown under the message. */
export function errorHints(status: number): { label: string; hints: string[] } {
  switch (status) {
    case 400: return { label: "Bad request", hints: ["Go back and send the form again without editing the address.", "If you pasted a link, open the page from the menu instead."] };
    case 401: return { label: "Signed out", hints: ["Sessions last 7 days, and logging out anywhere ends this one.", "Log in again; anything you had typed was not saved."] };
    case 403: return { label: "No access", hints: ["You need Manage Server or Administrator in the server, or to own it.", "Roles changed in Discord can take a minute to reach the dashboard; reload after that.", "A form open for a long time expires: reload the page, then save again."] };
    case 404: return { label: "Not found", hints: ["The server, case or item may have been removed.", "Check that Thalor is still in the server, then refresh your server list."] };
    case 429: return { label: "Slow down", hints: ["The dashboard limits how fast pages and saves can be sent.", "Wait for the time above, then try again. Nothing is lost by waiting."] };
    case 503: return { label: "Temporarily unavailable", hints: ["Thalor could not reach its database or Discord just now.", "Your settings are safe. Try again in a minute, and check the status page if it continues."] };
    default: return status >= 500
      ? { label: "Something went wrong", hints: ["This one is on our side. Try again in a minute.", "If it keeps happening, the status page shows whether Thalor is having trouble."] }
      : { label: "Error", hints: [] };
  }
}

export function renderError(
  cfg: SiteConfig,
  o: {
    status: number; title: string; message: string; viewer?: Viewer; action?: { label: string; href: string; external?: boolean };
    /** Same page again, for errors a second try may fix (a dashboard path only). */
    retryHref?: string;
    /** The server's overview, when the error happened inside one. */
    serverHref?: string;
    /** The page a refused form was sent from. */
    backHref?: string;
    /** When the error happened, shown so it can be quoted to support. Defaults to now. */
    at?: Date;
  },
): string {
  const action = o.action
    ? `<a class="btn" href="${esc(o.action.href)}"${o.action.external ? ' rel="noopener noreferrer" target="_blank"' : ""}>${esc(o.action.label)}</a>`
    : "";
  const retryPath = safeReturnPath(o.retryHref);
  const retry = retryPath ? `<a class="btn${action ? " ghost" : ""}" href="${esc(retryPath)}" data-error-retry>Try again</a>` : "";
  const backPath = safeReturnPath(o.backHref);
  const back = backPath ? `<a class="btn${action || retry ? " ghost" : ""}" href="${esc(backPath)}" data-error-back>Back to the form</a>` : "";
  const serverPath = safeReturnPath(o.serverHref);
  const server = serverPath ? `<a class="btn ghost" href="${esc(serverPath)}" data-error-server>Back to this server</a>` : "";
  const support = o.status >= 500 && cfg.supportUrl && /^https:\/\//.test(cfg.supportUrl)
    ? `<a class="btn ghost" href="${esc(cfg.supportUrl)}" rel="noopener noreferrer" data-error-support>Ask in the support server</a>`
    : "";
  const when = o.status >= 500 ? `<p class="faint dash-error-time" data-error-time>Error time: ${esc(fmtDate(o.at ?? new Date()))}. Mention it if you ask for help.</p>` : "";
  const info = errorHints(o.status);
  const status = Number.isInteger(o.status) && o.status >= 100 && o.status <= 599 ? String(o.status) : "";
  const hints = info.hints.length
    ? `<div class="dash-error-hints"><h2>What to try</h2><ul>${info.hints.map(h => `<li>${esc(h)}</li>`).join("")}</ul></div>`
    : "";
  return shell(cfg, {
    title: o.title,
    path: "/dashboard",
    viewer: o.viewer,
    scripts: false,
    body: `<section class="dash-error" data-status="${esc(status)}">
    <div class="dash-error-code" aria-hidden="true"><span>${esc(status || "!")}</span><small>${esc(info.label)}</small></div>
    <div class="dash-error-body">
      ${head(o.title, esc(o.message))}
      <div class="btn-row">${action}${retry}${back}${server}<a class="btn ghost" href="/dashboard">Back to your servers</a><a class="btn ghost" href="/status">Service status</a>${support}</div>
      ${when}
      ${hints}
    </div>
  </section>`,
  });
}

/* Server picker */

export function renderPicker(
  cfg: SiteConfig,
  viewer: Viewer,
  manageable: OAuthGuild[],
  invitable: Array<{ guild: OAuthGuild; inviteUrl: string | null }>,
  noticeCode: string | null,
  lastGuildId: string | null = null,
): string {
  // The last server opened goes first, tagged, when the viewer still manages it.
  const ordered = lastGuildId && manageable.some(g => g.id === lastGuildId)
    ? [...manageable.filter(g => g.id === lastGuildId), ...manageable.filter(g => g.id !== lastGuildId)]
    : manageable;
  const role = (g: OAuthGuild) => (g.owner ? "Owner" : isAdministrator(g.permissions) ? "Administrator" : "Manage Server");
  const filter = manageable.length > 6
    ? `<div class="table-tools picker-tools" data-js-only><label class="visually-hidden" for="picker-q">Find a server</label>
    <input class="table-search" type="search" id="picker-q" placeholder="Find a server…" data-list-filter="picker-list" autocomplete="off">
    <span class="faint" data-list-filter-count="picker-list" aria-live="polite"></span></div>`
    : "";
  const list = manageable.length
    ? `${filter}<ul class="guild-list" id="picker-list">${ordered
        .map(g => `<li data-filter-text="${esc(g.name.toLowerCase())}"><a class="guild-item${g.id === lastGuildId ? " last-used" : ""}" href="/dashboard/${esc(g.id)}">${pickerIcon(g)}<span class="guild-text"><span class="name">${esc(g.name)}</span><span class="guild-role">${esc(role(g))}</span></span>${g.id === lastGuildId ? `<span class="tag">Last opened</span>` : ""}<span class="guild-go" aria-hidden="true">&rarr;</span></a></li>`)
        .join("")}</ul>
  <p class="empty-state" data-list-filter-empty="picker-list" hidden>No server matches that name.</p>`
    : `<div class="empty-state"><span class="empty-icon" aria-hidden="true">∅</span><div class="empty-body"><strong>No servers to manage yet.</strong> Thalor is not in any server where you have Manage Server or Administrator.${cfg.inviteUrl && /^https:\/\//.test(cfg.inviteUrl) ? ` <a class="text-link" href="${esc(cfg.inviteUrl)}" rel="noopener noreferrer">Add Thalor to a server</a>` : ""}</div></div>`;

  const invites = invitable.length
    ? `<h2 class="section-title">Servers without Thalor</h2>
  <p class="muted">You manage these, but Thalor is not in them.</p>
  <ul class="guild-list guild-list-invite">${invitable
        .map(({ guild, inviteUrl }) => `<li><div class="guild-item">${pickerIcon(guild)}<span class="guild-text"><span class="name">${esc(guild.name)}</span></span>${
          inviteUrl
            ? `<span class="guild-actions"><a class="btn ghost sm" href="${esc(inviteUrl)}" rel="noopener noreferrer">Add Thalor<span class="visually-hidden"> to ${esc(guild.name)}</span></a> <button class="copy-btn" type="button" data-copy="${esc(inviteUrl)}" aria-label="Copy the invite link for ${esc(guild.name)}">Copy link</button></span>`
            : ""
        }</div></li>`)
        .join("")}</ul>
  <p class="muted invite-help">The button opens Discord's own page in your browser, where you pick the permissions and confirm. Discord may offer to open its app; if that stalls, choose to continue in the browser, or copy the link and open it in a browser where you are signed in to discord.com. When you are done, come back and refresh the list below.</p>`
    : "";

  const strip = statStrip([
    { label: "Ready to manage", value: fmtNum(manageable.length), note: manageable.length === 1 ? "server" : "servers" },
    { label: "Without Thalor", value: fmtNum(invitable.length), note: invitable.length ? "add it below" : "" },
  ], "Your servers at a glance");

  return shell(cfg, {
    title: "Your servers",
    path: "/dashboard",
    viewer,
    body: `${head("Your servers", "Servers where you have Manage Server or Administrator and Thalor is a member.", [], { eyebrow: "Dashboard", actions: `<form class="dash-action picker-refresh" method="post" action="/dashboard/refresh">
    ${csrfField(viewer)}
    <button class="btn ghost sm" type="submit" title="Added Thalor somewhere or got a new role? Re-read your servers from Discord">↻ Refresh the list</button>
  </form>` })}
  ${notice(noticeCode)}
  ${manageable.length + invitable.length > 0 ? strip : ""}
  <section class="picker-section" aria-labelledby="picker-manage-h">
    <h2 class="section-title" id="picker-manage-h">Ready to manage</h2>
    ${list}
  </section>
  ${invites ? `<section class="picker-section picker-invite" aria-label="Servers without Thalor">${invites}</section>` : ""}
  <p class="muted picker-foot">Added Thalor somewhere or got a new role? Use <strong>Refresh the list</strong> at the top; the dashboard also re-reads it from Discord at least every 10 minutes.</p>`,
  });
}

/** True when a Discord permission bitfield (decimal string) holds Administrator. */
export function isAdministrator(permissions: string | null | undefined): boolean {
  return typeof permissions === "string" && /^\d{1,30}$/.test(permissions) && (BigInt(permissions) & 8n) !== 0n;
}

/** A server icon from Discord's CDN for the picker, else its initial. */
function pickerIcon(g: { id: string; name: string; icon?: string | null }): string {
  const url = guildIconUrl(g.id, g.icon ?? null, 96);
  if (url && isDiscordCdnUrl(url)) return `<img class="g-icon picker-icon has-img" src="${esc(url)}" alt="" width="40" height="40" loading="lazy" decoding="async" referrerpolicy="no-referrer">`;
  const ch = Array.from(g.name.trim())[0] ?? "?";
  return `<span class="g-icon picker-icon" aria-hidden="true">${esc(ch.toUpperCase())}</span>`;
}
