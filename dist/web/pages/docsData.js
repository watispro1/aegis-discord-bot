"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SUBCOMMAND_CHECKS = exports.DOC_GROUPS = void 0;
exports.docAnchors = docAnchors;
exports.permissionTable = permissionTable;
exports.botPermissionTable = botPermissionTable;
exports.docHeading = docHeading;
exports.linkCommandsInHtml = linkCommandsInHtml;
exports.docToc = docToc;
const catalog_1 = require("../catalog");
const catalog_2 = require("../catalog");
const botPermissionGuide_1 = require("../../permissions/botPermissionGuide");
const shared_1 = require("./shared");
/** The docs table of contents, in page order. Every id is a heading on the page. */
exports.DOC_GROUPS = [
    {
        title: "Getting started",
        sections: [
            { id: "quickstart", label: "Set up Aegis" },
            { id: "dashboard", label: "Web dashboard" },
        ],
    },
    {
        title: "Guides",
        sections: [
            { id: "moderation", label: "Moderation and cases", children: [
                    { id: "cases", label: "Cases and warnings" },
                    { id: "escalation", label: "Escalation" },
                    { id: "channel-tools", label: "Purge, lock, slowmode" },
                ] },
            { id: "automod", label: "Automod" },
            { id: "trustscore", label: "Trust score" },
            { id: "modmail", label: "ModMail" },
            { id: "digest", label: "Weekly staff digest" },
            { id: "appeal", label: "Ban appeals" },
            { id: "watchlist", label: "Watchlist" },
            { id: "modreport", label: "Mod reports" },
            { id: "logging", label: "Logging" },
            { id: "tickets", label: "Tickets" },
            { id: "verification", label: "Verification" },
            { id: "community", label: "Community tools", children: [
                    { id: "starboard", label: "Starboard" },
                    { id: "polls-giveaways", label: "Polls and giveaways" },
                    { id: "suggestions", label: "Suggestions" },
                    { id: "welcome", label: "Welcome messages" },
                    { id: "role-panels", label: "Role panels" },
                    { id: "autoresponder", label: "Auto-responder" },
                    { id: "economy", label: "Economy" },
                ] },
            { id: "automation", label: "Reminders and schedules" },
        ],
    },
    {
        title: "Reference",
        sections: [
            { id: "permissions", label: "Permissions" },
            { id: "hidden-channels", label: "Hidden channels" },
            { id: "configuration", label: "Configuration and presets" },
            { id: "self-hosting", label: "Self-hosting" },
            { id: "data", label: "Data and storage" },
        ],
    },
    {
        title: "Help",
        sections: [
            { id: "faq", label: "FAQ" },
            { id: "troubleshooting", label: "Troubleshooting" },
        ],
    },
];
/** Every anchor the docs table of contents links to. */
function docAnchors() {
    return exports.DOC_GROUPS.flatMap(g => g.sections.flatMap(s => [s.id, ...(s.children ?? []).map(c => c.id)]));
}
const PERMISSION_WHY = {
    "Ban Members": "Banning and unbanning, and approving appeals.",
    "Kick Members": "Removing a member without a ban.",
    "Moderate Members": "Applying and lifting timeouts; most staff-only views.",
    "Manage Messages": "Bulk deletes, automod deletes and panel messages.",
    "Manage Channels": "Running /lock and /slowmode, and setting up ticket panels.",
    "Manage Roles": "Verification roles and role panels.",
    "Manage Server": "Server-wide settings and automod rules.",
    "Manage Nicknames": "Changing member nicknames.",
};
/** Member permissions checked inside a subcommand, on top of the command's own. Kept in step with the code by tests. */
exports.SUBCOMMAND_CHECKS = [
    { command: "/case delete", permission: "Administrator" },
    { command: "/case export", permission: "Manage Server" },
    { command: "/preset apply", permission: "Administrator" },
    { command: "/note clear", permission: "Manage Server" },
    { command: "/appeal list, view, review", permission: "Ban Members" },
    { command: "/ticket setup", permission: "Manage Channels" },
    { command: "/ticket settings (changing a value)", permission: "Manage Channels" },
    { command: "/rolepanel create, delete", permission: "Manage Roles" },
    { command: "/verify user", permission: "Manage Roles" },
    { command: "/verify autokick", permission: "Kick Members" },
    { command: "/suggest setup, approve, deny, consider", permission: "Manage Server" },
    { command: "/autoresponder add, create, remove, delete, toggle", permission: "Manage Server" },
    { command: "/giveaway reroll", permission: "Manage Server, or the giveaway's host" },
];
function permissionTable() {
    const rows = (0, catalog_2.permissionMatrix)();
    return `<div class="table-wrap">
    <table>
      <thead><tr><th>Permission</th><th>Commands</th><th>Why</th></tr></thead>
      <tbody>
        ${rows.map(r => `<tr>
          <td><strong>${(0, shared_1.escapeHtml)(r.permission)}</strong></td>
          <td>${r.commands.map(c => `<a class="cmd-link" href="/commands#cmd-${(0, shared_1.escapeHtml)(c.slice(1))}"><code class="inline">${(0, shared_1.escapeHtml)(c)}</code></a>`).join(" ")}</td>
          <td>${PERMISSION_WHY[r.permission] ?? "Needed to carry out the command."}</td>
        </tr>`).join("\n        ")}
      </tbody>
    </table>
  </div>`;
}
function botPermissionTable() {
    const rows = (0, catalog_2.botPermissionRows)();
    return `<div class="table-wrap">
    <table>
      <thead><tr><th>Aegis needs</th><th>Why</th><th>Used by</th></tr></thead>
      <tbody>
        ${rows.map(r => `<tr>
          <td><strong>${(0, shared_1.escapeHtml)(r.permission)}</strong></td>
          <td>${(0, shared_1.escapeHtml)(r.why)}</td>
          <td>${r.commands.length ? r.commands.map(c => `<code class="inline">${(0, shared_1.escapeHtml)(c)}</code>`).join(" ") : "Reading and posting in the channels Aegis works in"}</td>
        </tr>`).join("\n        ")}
      </tbody>
    </table>
  </div>
  ${botPermissionGuide_1.OPTIONAL_BOT_PERMISSIONS.length ? `<p>Not requested, optional: ${botPermissionGuide_1.OPTIONAL_BOT_PERMISSIONS.map(o => `<strong>${(0, shared_1.escapeHtml)(o.name)}</strong> (${(0, shared_1.escapeHtml)(o.why)})`).join("; ")}</p>` : ""}
  <p>Administrator and View Audit Log are never requested.</p>`;
}
/** An h2 with a copyable # link, so every section can be shared. */
function docHeading(id, label, level = 2) {
    const safeLabel = (0, shared_1.escapeHtml)(label);
    return `<h${level} id="${id}" class="doc-h">${safeLabel} <span class="h-actions"><a class="h-anchor" href="#${id}" aria-label="Link to ${safeLabel}">#</a><button class="h-copy" type="button" data-copy-link="#${id}" aria-label="Copy a link to ${safeLabel}">Copy link</button></span></h${level}>`;
}
/**
 * Turn `<code>/command</code>` mentions in the docs prose into links to the
 * command reference. Code that is already inside a "cmd-link" anchor is left
 * alone, and so is a command block (a <pre> of copyable lines).
 */
function linkCommandsInHtml(html) {
    const names = new Set((0, catalog_1.buildCatalog)().map((c) => c.name));
    const saved = [];
    // Park links that already point at the command reference.
    let out = html.replace(/<a [^>]*class="cmd-link"[^>]*><code[^>]*>\/[a-z][\w-]*<\/code><\/a>/g, (match) => {
        saved.push(match);
        return `\u0000${saved.length - 1}\u0000`;
    });
    out = out.replace(/(?<!<pre class="block">)<code( class="inline")?>(\/[a-z][\w-]*)<\/code>/g, (match, cls, cmd) => {
        const name = cmd.slice(1);
        if (!names.has(name))
            return match;
        return `<a class="cmd-link" href="/commands#cmd-${name}"><code${cls ?? ""}>${cmd}</code></a>`;
    });
    return out.replace(/\u0000(\d+)\u0000/g, (_match, index) => saved[Number(index)]);
}
function docToc() {
    return exports.DOC_GROUPS.map(g => `<p class="side-title">${(0, shared_1.escapeHtml)(g.title)}</p>
      <ul>
        ${g.sections.map(s => `<li><a href="#${s.id}">${(0, shared_1.escapeHtml)(s.label)}</a>${s.children ? `
          <ul class="toc-sub">
            ${s.children.map(c => `<li><a href="#${c.id}">${(0, shared_1.escapeHtml)(c.label)}</a></li>`).join("\n            ")}
          </ul>` : ""}</li>`).join("\n        ")}
      </ul>`).join("\n      ");
}
