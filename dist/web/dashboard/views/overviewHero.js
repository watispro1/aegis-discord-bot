"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.overviewHealth = overviewHealth;
exports.healthTiles = healthTiles;
exports.healthCard = healthCard;
exports.statCard = statCard;
exports.quickActions = quickActions;
exports.ticketsCard = ticketsCard;
/**
 * The top of the redesigned overview: a server health summary worked out
 * from the setup checklist and module readiness, the at-a-glance stat cards,
 * quick actions (plain links to existing pages) and the open tickets list.
 * Pure presentation: nothing here reads the request or changes data.
 */
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
const icons_1 = require("./icons");
const overviewModules_1 = require("./overviewModules");
/**
 * "good" when nothing is flagged, "attention" for setup steps and notes,
 * "problem" for a warning on the checklist or a module Aegis can't run.
 * A module whose problem the checklist already names (the same page, or a
 * missing permission the checklist lists) is counted once, not twice.
 */
function overviewHealth(checks, cards) {
    const t = (0, overviewModules_1.moduleTotals)([...cards]);
    const warnItems = checks.filter(c => c.level === "warn");
    const warns = warnItems.length;
    const warnHrefs = new Set(warnItems.map(c => c.href).filter(Boolean));
    const permissionWarn = warnItems.some(c => /is missing/.test(c.text));
    const extraModuleProblems = cards.filter(c => c.readiness === "problem"
        && !warnHrefs.has(c.href)
        && !(permissionWarn && /missing/i.test(c.note))).length;
    const problems = warns + extraModuleProblems;
    const todo = checks.length - warns + t.setup;
    if (problems > 0) {
        return { level: "problem", title: `${problems} ${problems === 1 ? "problem needs" : "problems need"} fixing`, detail: "Some modules can't do their job until these are fixed. Each one links to the page that fixes it." };
    }
    if (todo > 0) {
        return { level: "attention", title: `${todo} ${todo === 1 ? "thing" : "things"} to finish setting up`, detail: "Aegis is running. A few settings would make it more useful here." };
    }
    return { level: "good", title: "Everything looks good", detail: "Aegis can see its channels, has the permissions it needs and every module that's on is configured." };
}
function tile(o) {
    const link = o.link
        ? `<a class="text-link ov-tile-link" href="${(0, pages_1.escapeHtml)(o.link.href)}"${o.link.external ? ' rel="noopener noreferrer"' : ""}>${(0, pages_1.escapeHtml)(o.link.text)}&nbsp;<span aria-hidden="true">&rarr;</span></a>`
        : "";
    return `<li class="ov-tile" data-tile="${(0, pages_1.escapeHtml)(o.key)}" data-tone="${o.tone}">
      <span class="ov-tile-label"><span class="ov-tile-dot" aria-hidden="true"></span>${(0, pages_1.escapeHtml)(o.label)}</span>
      <strong class="ov-tile-value">${(0, pages_1.escapeHtml)(o.value)}</strong>
      <span class="ov-tile-detail">${o.detail}</span>${o.extra ?? ""}${link}
    </li>`;
}
/** The four health tiles: bot permissions, setup progress, Discord AutoMod and modules. Pure. */
function healthTiles(guildId, model, cards, setup) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(guildId)}`;
    const tiles = [];
    const missing = model.missingBotPermissions ?? [];
    tiles.push(missing.length
        ? tile({
            key: "permissions", tone: "bad", label: "Bot permissions", value: `${missing.length} missing`,
            detail: `Give Aegis's role ${missing.map(m => `<strong>${(0, pages_1.escapeHtml)(m)}</strong>`).join(", ")} in Server Settings → Roles.`,
            link: model.reinviteUrl ? { href: model.reinviteUrl, text: "Approve them on Discord", external: true } : undefined,
        })
        : tile({ key: "permissions", tone: "ok", label: "Bot permissions", value: "All granted", detail: "Aegis has every permission its invite asks for." }));
    if (setup && setup.total > 0) {
        const left = setup.total - setup.done;
        tiles.push(tile({
            key: "setup", tone: left ? "info" : "ok", label: "Setup", value: `${setup.done} of ${setup.total} done`,
            detail: left ? `${left} first-run step${left === 1 ? "" : "s"} left.` : "Every first-run step is done.",
            extra: `<progress class="ov-progress" max="${setup.total}" value="${setup.done}" aria-label="Setup progress">${setup.done} of ${setup.total}</progress>`,
            link: left ? { href: "#checklist-h", text: "See the checklist" } : undefined,
        }));
    }
    const n = model.nativeAutomod;
    if (n !== undefined) {
        const automodHref = `${base}/settings/automod#discord-automod`;
        tiles.push(!n
            ? tile({ key: "native-automod", tone: "info", label: "Discord AutoMod", value: "Unknown", detail: "Its status couldn't be read just now.", link: { href: automodHref, text: "Open Automod" } })
            : !n.botCanManage
                ? tile({ key: "native-automod", tone: "warn", label: "Discord AutoMod", value: "Needs Manage Server", detail: "Discord only lets apps with Manage Server create AutoMod rules.", link: { href: automodHref, text: "How to fix" } })
                : n.active
                    ? tile({ key: "native-automod", tone: "ok", label: "Discord AutoMod", value: `${n.ruleCount} rule${n.ruleCount === 1 ? "" : "s"} active`, detail: "Keeps blocking spam and slurs even while Aegis is offline.", link: { href: automodHref, text: "Manage" } })
                    : tile({ key: "native-automod", tone: "info", label: "Discord AutoMod", value: "Not set up", detail: "Optional rules Discord runs itself, kept in step with your automod.", link: { href: automodHref, text: "Set it up" } }));
    }
    if (cards.length) {
        const t = (0, overviewModules_1.moduleTotals)([...cards]);
        const attention = t.problem + t.setup;
        tiles.push(tile({
            key: "modules", tone: t.problem ? "bad" : t.setup ? "warn" : "ok", label: "Modules", value: `${t.on} of ${cards.length} on`,
            detail: attention ? `${attention} need${attention === 1 ? "s" : ""} attention.` : "Every module that's on is configured.",
            link: attention ? { href: "#modules-h", text: "Review modules" } : undefined,
        }));
    }
    return `<ul class="ov-tiles" aria-label="Health details">${tiles.join("")}</ul>`;
}
/** The health card at the top of the overview. */
function healthCard(ctx, data, model, h, cards, setup = null) {
    const base = `/dashboard/${(0, pages_1.escapeHtml)(ctx.guild.id)}`;
    const facts = [];
    if (model.pingMs !== undefined && model.pingMs !== null && model.pingMs >= 0)
        facts.push(`<li><strong>${Math.round(model.pingMs).toLocaleString("en-US")} ms</strong> bot latency</li>`);
    facts.push(`<li><strong>${data.openTicketCount.toLocaleString("en-US")}</strong> open ticket${data.openTicketCount === 1 ? "" : "s"}</li>`);
    facts.push(`<li><strong>${data.pendingAppeals.toLocaleString("en-US")}</strong> pending appeal${data.pendingAppeals === 1 ? "" : "s"}</li>`);
    const glyph = h.level === "good" ? (0, icons_1.icon)("check") : (0, icons_1.icon)("alert");
    const cta = h.level === "good"
        ? `<a class="btn ghost sm" href="${base}/settings">Review settings</a>`
        : `<a class="btn sm" href="#checklist-h">See what to fix</a>`;
    return `<section class="ov-health" data-health="${h.level}" aria-labelledby="health-h">
    <span class="ov-health-badge" aria-hidden="true">${glyph}</span>
    <div class="ov-health-text">
      <p class="ov-health-kicker">Server health</p>
      <h2 id="health-h">${(0, pages_1.escapeHtml)(h.title)}</h2>
      <p class="ov-health-detail">${(0, pages_1.escapeHtml)(h.detail)}</p>
      <ul class="ov-health-facts">${facts.join("")}</ul>
    </div>
    <div class="ov-health-actions">${cta}<a class="btn ghost sm" href="${base}/cases">Open cases</a></div>
    ${healthTiles(ctx.guild.id, model, cards, setup)}
  </section>`;
}
/** One stat card: icon, label, value, optional note and link. */
function statCard(label, value, o = {}) {
    const inner = `<dt title="${(0, pages_1.escapeHtml)(label)}">${o.icon ? `<span class="stat-ico" aria-hidden="true">${(0, icons_1.icon)(o.icon)}</span>` : ""}${(0, pages_1.escapeHtml)(label)}</dt><dd>${value.toLocaleString("en-US")}${o.note ? ` <small>${(0, pages_1.escapeHtml)(o.note)}</small>` : ""}</dd>`;
    return `<div class="stat"${o.tone ? ` data-tone="${o.tone}"` : ""}>${o.href ? `<a class="stat-link" href="${(0, pages_1.escapeHtml)(o.href)}">${inner}</a>` : inner}</div>`;
}
/** Shortcuts to the jobs moderators do most, as links to the existing pages. */
function quickActions(guildId, data) {
    const b = `/dashboard/${(0, pages_1.escapeHtml)(guildId)}`;
    const actions = [
        { icon: "search", label: "Find a case", detail: "Filter by member, action or moderator", href: `${b}/cases` },
        { icon: "appeals", label: "Review appeals", detail: "Accept or deny ban appeals", href: `${b}/appeals`, badge: data.pendingAppeals },
        { icon: "incident", label: "Incident Mode", detail: "Lock the server down during a raid", href: `${b}/incident` },
        { icon: "announce", label: "Post an announcement", detail: "Send an embed to a channel", href: `${b}/announce` },
        { icon: "members", label: "Look up a member", detail: "History, notes and Trust Score", href: `${b}/members` },
        { icon: "backup", label: "Back up settings", detail: "Export or import this server's setup", href: `${b}/tools` },
    ];
    return `<section class="panel-card ov-actions" aria-labelledby="quick-actions-list-h">
    <h2 id="quick-actions-list-h">Quick actions</h2>
    <ul class="qa-list">${actions.map(a => `<li><a class="qa-item" href="${(0, pages_1.escapeHtml)(a.href)}"><span class="qa-ico" aria-hidden="true">${(0, icons_1.icon)(a.icon)}</span><span class="qa-text"><span class="qa-label">${(0, pages_1.escapeHtml)(a.label)}</span><span class="qa-detail">${(0, pages_1.escapeHtml)(a.detail)}</span></span>${a.badge ? `<span class="count-badge qa-badge">${a.badge.toLocaleString("en-US")}<span class="visually-hidden"> pending</span></span>` : `<span class="qa-arrow" aria-hidden="true">${(0, icons_1.icon)("arrow")}</span>`}</a></li>`).join("")}</ul>
  </section>`;
}
/** Open tickets, newest first, with who claimed them. */
function ticketsCard(ctx, data) {
    const body = data.openTickets.length
        ? `<ul class="feed ov-tickets">${data.openTickets
            .map(t => `<li class="ov-ticket"><span class="ov-ticket-main"><strong>#${(0, pages_1.escapeHtml)(t.id)}</strong> opened by ${(0, layout_1.personId)(ctx, t.userId)}</span><span class="ov-ticket-meta">${(0, layout_1.relTime)(t.createdAt)} · ${t.claimedBy ? `claimed by ${(0, layout_1.person)(ctx, t.claimedBy)}` : `<span class="tag warn">unclaimed</span>`}</span></li>`)
            .join("")}</ul>${data.openTicketCount > data.openTickets.length ? `<p class="muted">Showing the newest ${data.openTickets.length} of ${data.openTicketCount}.</p>` : ""}`
        : data.openTicketCount > 0
            // The count and the list are separate reads; never claim "none" next to a non-zero count.
            ? `<p class="muted">${data.openTicketCount.toLocaleString("en-US")} open ticket${data.openTicketCount === 1 ? "" : "s"}, but none could be listed just now. Reload to try again, or see them in Discord.</p>`
            : (0, layout_1.emptyState)("No open tickets.", "New tickets show up here as members open them.", undefined, { icon: "✉" });
    return `<section class="panel-card" aria-labelledby="tickets-h">
    <div class="card-head"><h2 id="tickets-h">Open tickets</h2><span class="count-badge">${data.openTicketCount.toLocaleString("en-US")}</span></div>
    ${body}
  </section>`;
}
