import { type SiteConfig, breadcrumb, endNote, escapeHtml, page, statStrip } from "./shared";
import { needHelp, sideHelp, supportHref } from "./helpBlock";
import { MESSAGE_CACHE_PER_CHANNEL, MESSAGE_LIFETIME_SECONDS } from "../../bot/cacheOptions";
import { PREMIUM_PRICE_LABEL } from "../../config/premium";
import { WEB_REFUND_DAYS } from "./billingCopy";

const cacheMinutes = Math.round(MESSAGE_LIFETIME_SECONDS / 60);

/* Troubleshooting */

const ISSUES: { group: string; id: string; items: { q: string; a: string }[] }[] = [
  {
    group: "Permissions and role order",
    id: "cat-hierarchy",
    items: [
      {
        q: "Ban, timeout or role changes fail with “Missing Permissions”",
        a: `<p>Almost always role order. Discord does not let a bot act on a member whose highest role is equal to or above the bot's.</p>
        <ol>
          <li>Open <strong>Server Settings &rarr; Roles</strong>.</li>
          <li>Drag the Thalor role above every role it should moderate or assign.</li>
          <li>Check that the moderator running the command also outranks the target.</li>
          <li>Run <code>/diagnostics</code> to confirm.</li>
        </ol>`,
      },
      {
        q: "“Thalor can't see this channel” or a channel shows as ___hidden___",
        a: `<p>Thalor is missing <strong>View Channel</strong> there, so Discord hides the channel from it. Thalor will not post to it, change its permissions or close tickets in it until it can see it.</p>
        <ol>
          <li>Open the channel's (or its category's) <strong>Edit Channel &rarr; Permissions</strong>.</li>
          <li>Add the Thalor role and allow View Channel, plus Send Messages and Embed Links where Thalor posts.</li>
          <li>Run <code>/diagnostics</code> to confirm. More in the <a href="/docs#hidden-channels">hidden channels guide</a>.</li>
        </ol>`,
      },
      {
        q: "“Interaction failed” when pressing a button",
        a: `<p>Discord gives a bot three seconds to answer a button press. Confirmation buttons also expire after a short window.</p>
        <ol>
          <li>Run the command again to get fresh buttons.</li>
          <li>Check the <a href="/status">status page</a> for high latency.</li>
          <li>For old ticket or verification panels, run the setup command again to replace them.</li>
        </ol>`,
      },
    ],
  },
  {
    group: "Commands",
    id: "cat-commands",
    items: [
      {
        q: "Slash commands do not appear",
        a: `<ol>
          <li>Restart Discord (<kbd>Ctrl</kbd> + <kbd>R</kbd> on desktop).</li>
          <li>Re-invite Thalor with the <a href="/">Add to Discord</a> link; the <code>applications.commands</code> scope must be ticked.</li>
          <li>Check <strong>Server Settings &rarr; Integrations &rarr; Thalor</strong> for channel or role restrictions.</li>
        </ol>`,
      },
      {
        q: "Commands show up twice",
        a: `<p>Only relevant if you host your own copy: commands were registered both globally and for a test server. Set <code>DISCORD_CLEAR_GUILD_IDS</code> to the server ID, start the bot once, then remove the variable.</p>`,
      },
    ],
  },
  {
    group: "Automod",
    id: "cat-automod",
    items: [
      {
        q: "Automod is not deleting messages",
        a: `<ol>
          <li>Thalor needs <strong>Manage Messages</strong> and <strong>Read Message History</strong> in that channel.</li>
          <li>Run <code>/automod status</code> and check the filter is on.</li>
          <li>Check the author's roles and the channel against the exemptions in the same output.</li>
        </ol>`,
      },
      {
        q: "Automod keeps catching staff",
        a: `<p>Exempt the staff role, or the channel:</p><p><code>/automod exempt addrole role:@Staff</code><br><code>/automod exempt addchannel channel:#staff</code></p>`,
      },
    ],
  },
  {
    group: "Tickets and verification",
    id: "cat-tickets",
    items: [
      {
        q: "Tickets will not open",
        a: `<ol>
          <li>Thalor needs <strong>Manage Channels</strong> and <strong>Manage Roles</strong> in the ticket category.</li>
          <li>Discord caps a server at 500 channels; check you are under it.</li>
          <li>The member may already have an open ticket.</li>
        </ol>`,
      },
      {
        q: "Verification does not give the role",
        a: `<p>The Thalor role must be above the verified role, and Thalor needs <strong>Manage Roles</strong>. Run <code>/verify info</code> to see the current setup.</p>`,
      },
    ],
  },
  {
    group: "Reminders and welcome messages",
    id: "cat-automation",
    items: [
      {
        q: "Welcome messages or reminders do not arrive",
        a: `<ol>
          <li>Check the channel still exists with <code>/welcome status</code> or <code>/automation list</code>.</li>
          <li>Run <code>/welcome preview</code> to test delivery.</li>
          <li>Self-hosting: enable the Server Members and Message Content intents in the Discord Developer Portal.</li>
        </ol>`,
      },
    ],
  },
  {
    group: "Logging",
    id: "cat-logging",
    items: [
      {
        q: "A deleted or edited message is logged without its old text",
        a: `<p>Thalor only remembers recent messages: the last ${MESSAGE_CACHE_PER_CHANNEL} in each channel, for about ${cacheMinutes} minutes. Discord does not send the old text of anything older, so the log entry says the message was not cached and shows what Discord did send (author, channel and time). This keeps Thalor fast and light; nothing is wrong with your setup.</p>`,
      },
      {
        q: "Nothing shows up in the log channel",
        a: `<ol>
          <li>Run <code>/logging status</code> and check logging is on and points at the right channel.</li>
          <li>Thalor needs <strong>View Channel</strong>, <strong>Send Messages</strong> and <strong>Embed Links</strong> in that channel.</li>
          <li>Run <code>/logging test</code>. If the test arrives but real events don't, run <code>/diagnostics</code>.</li>
        </ol>`,
      },
    ],
  },
  {
    group: "Thalor Premium and billing",
    id: "cat-premium",
    items: [
      {
        q: "There is no “Pay on the website” button for my server",
        a: `<ol>
          <li>Check the top of the server's Premium page on the dashboard: if it says the server already has Premium (bought in Discord, on the website, or an early-access grant), there is nothing more to buy.</li>
          <li>Thalor has to be in the server. Add it first, then open the server's Premium page again.</li>
          <li>Log out of the dashboard and back in so it sees servers you joined recently.</li>
          <li>You can always subscribe in Discord instead: run <code>/premium</code> and press <strong>Subscribe</strong>.</li>
        </ol>`,
      },
      {
        q: "I paid, but the server doesn't show Premium yet",
        a: `<ol>
          <li>Give it a minute, then reload the server's Premium page or run <code>/premium</code>. Payments usually show up within seconds.</li>
          <li>Make sure you paid for the right server: the Premium page and <code>/premium</code> name the server it is on.</li>
          <li>Still nothing after 10 minutes? Ask in the support server with your receipt (from Stripe's email or Discord's) so we can match the payment.</li>
        </ol>`,
      },
      {
        q: "How do I cancel, change my card or get a refund?",
        a: `<p>Premium is ${PREMIUM_PRICE_LABEL} per server, and how you manage it depends on where you bought it.</p>
        <ul>
          <li><strong>Bought on the website:</strong> open the server's Premium page on the dashboard and press <strong>Manage billing</strong> or <strong>Cancel subscription</strong>. Premium stays on until the end of the month you paid for. For a refund within ${WEB_REFUND_DAYS} days of a payment, ask in the support server.</li>
          <li><strong>Bought in Discord:</strong> open Discord's <strong>User Settings &rarr; Subscriptions</strong>. Discord handles cancellations and refunds under its own policy.</li>
        </ul>
        <p>More on the <a href="/premium">Premium page</a> and in the <a href="/refunds">refund policy</a>.</p>`,
      },
    ],
  },
  {
    group: "Self-hosting",
    id: "cat-hosting",
    items: [
      {
        q: "The bot crashes on start with MongoServerSelectionError",
        a: `<ol>
          <li>In MongoDB Atlas, allow your host's IP under <strong>Network Access</strong>. Hosts with changing IPs (FadeHost and similar) need <code>0.0.0.0/0</code>.</li>
          <li>URL-encode special characters such as <code>@</code>, <code>#</code> and <code>/</code> in the password.</li>
          <li>Check the connection string starts with <code>mongodb+srv://</code>.</li>
        </ol>`,
      },
      {
        q: "The bot runs out of memory on a small host",
        a: `<ol>
          <li>Start Thalor with <code>npm start</code> (or the Docker image): both cap the heap at 192 MB, about three quarters of a 256 MB plan, so Node cleans up before the host stops the process. Starting <code>node dist/main.js</code> directly needs <code>--max-old-space-size=192</code> (or <code>NODE_OPTIONS</code>); the startup log suggests the right number when it is missing.</li>
          <li>Open <code>/health</code>: <code>memoryMb</code> is what the host counts, and <code>heap.usedMb</code> is what Thalor really holds. A large gap is memory Node has reserved, not a leak.</li>
          <li>Turn off the Presence intent in the Developer Portal; Thalor does not need it.</li>
          <li>Check memory on the host's dashboard after a restart before raising the plan.</li>
        </ol>`,
      },
    ],
  },
];

/** Stable fragment for one issue: #cat-commands-1. */
export function issueAnchor(groupId: string, index: number): string {
  return `${groupId}-${index + 1}`;
}

export function troubleshootingIssues(): typeof ISSUES {
  return ISSUES;
}

export function renderTroubleshooting(cfg: SiteConfig): string {
  const total = ISSUES.reduce((n, g) => n + g.items.length, 0);
  const groups = ISSUES.map(g => `<section class="issue-group" aria-labelledby="${g.id}">
      <h2 id="${g.id}"><a class="group-anchor" href="#${g.id}">${escapeHtml(g.group)}</a> <span class="issue-n">${g.items.length}</span></h2>
      ${g.items.map((i, n) => {
        const id = issueAnchor(g.id, n);
        return `<details class="issue" id="${id}">
        <summary><span class="issue-q">${escapeHtml(i.q)}</span></summary>
        <div class="issue-body">${i.a}
          <p class="issue-link"><a class="text-link" href="#${id}">Link to this fix</a> <button class="copy-btn sm-copy" type="button" data-js-only data-copy-link="#${id}" aria-label="Copy a link to this fix">Copy link</button></p>
        </div>
      </details>`;
      }).join("\n      ")}
    </section>`).join("\n\n    ");

  const side = ISSUES.map(g => `<li><a href="#${g.id}"><span>${escapeHtml(g.group)}</span><span class="toc-d">${g.items.length}</span></a></li>`).join("\n        ");

  const body = `
<div class="wrap">
  ${breadcrumb("Troubleshooting")}
  <header class="cl-head ph-head">
    <div class="cl-head-text">
      <h1>Fix a problem</h1>
      <p class="lead">Start with <code class="inline">/diagnostics</code> in your server. It checks permissions, configured channels and role order, and usually names the problem. The fixes below cover the rest.</p>
    </div>
  </header>
  ${statStrip([
    { label: "Known problems", value: String(total), note: `in ${ISSUES.length} groups` },
    { label: "First step", value: `<a href="/commands#cmd-diagnostics">/diagnostics</a>`, note: "names most problems" },
    { label: "Bot status", value: `<a href="/status">Check</a>`, note: "is it us or you?" },
  ], "Troubleshooting at a glance")}

  <details class="toc-mobile">
    <summary>Problem groups</summary>
    <nav aria-label="Problem groups (mobile)">
      <ul>
        ${side}
      </ul>
    </nav>
  </details>

  <div class="split help-split">
    <aside class="toc" aria-label="Problem groups">
      <p class="side-title">Problem groups</p>
      <ul>
        ${side}
      </ul>
      ${sideHelp(cfg)}
      <p class="side-title">Elsewhere</p>
      <ul>
        <li><a href="/docs#permissions">Permissions</a></li>
        <li><a href="/docs#hidden-channels">Hidden channels</a></li>
        <li><a href="/commands">Commands</a></li>
      </ul>
    </aside>

    <div class="help-main">
      <section class="help-hierarchy" aria-labelledby="role-order">
        <h2 id="role-order">Role order, the usual culprit</h2>
        <p class="muted">Discord only lets a role act on roles below it. That applies to bots even with every permission ticked.</p>
        <div class="hierarchy">
          <div class="bad">
            <span class="hierarchy-label">✕ Does not work</span>
            <ol><li>Owner</li><li>Moderator</li><li><strong>Thalor</strong> (cannot touch moderators)</li><li>Member</li></ol>
          </div>
          <div class="good">
            <span class="hierarchy-label">✓ Works</span>
            <ol><li>Owner</li><li><strong>Thalor</strong></li><li>Moderator</li><li>Member</li></ol>
          </div>
        </div>
      </section>

      <div class="help-toolbar" data-js-only>
        <div class="search help-search">
          <span class="icon" aria-hidden="true">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>
          </span>
          <label class="visually-hidden" for="help-search">Filter problems</label>
          <input id="help-search" type="search" placeholder="Filter: permissions, automod, Premium…" autocomplete="off" spellcheck="false" maxlength="100" aria-describedby="help-count">
        </div>
        <span class="cmd-count" id="help-count" role="status" aria-live="polite"></span>
      </div>

      <div id="help-issue-list">
    ${groups}
      </div>
      <div id="help-empty" class="empty-state" hidden>
        <strong>Nothing matches.</strong>
        <button class="linklike" type="button" data-help-clear>Clear the filter</button>, try the <a href="/docs">guides</a>, or ask in the <a href="${supportHref(cfg)}" rel="noopener noreferrer">support server</a> and include the output of /diagnostics.
      </div>

      <section class="help-ask" aria-labelledby="ask-title">
        <h2 id="ask-title">Before you ask for help</h2>
        <ol>
          <li>Run <code class="inline">/diagnostics</code> and copy its output.</li>
          <li>Note the exact command you ran and the reply you got.</li>
          <li>Check the <a href="/status">status page</a> and the <a href="/changelog">changelog</a> for anything recent.</li>
        </ol>
      </section>
      ${needHelp(cfg, "Then ask in the support server. Paste the /diagnostics output with the command and reply, and someone can usually point at the fix.")}
    </div>
  </div>

  ${endNote(cfg, "Still stuck? The support server is the fastest way to reach a person.")}
</div>`;

  return page(cfg, {
    title: "Troubleshooting | Thalor",
    description: "Fixes for common Thalor problems: missing permissions, role order, missing slash commands, automod, tickets, logging, Premium and billing, and self-hosting.",
    path: "/troubleshooting",
    body,
  });
}
