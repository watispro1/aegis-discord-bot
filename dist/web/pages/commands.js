"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.parseCommandFilter = exports.matchesFilter = exports.commandSearchText = exports.commandAccess = void 0;
exports.commandAnchor = commandAnchor;
exports.renderCommands = renderCommands;
const links_1 = require("../../config/links");
const catalog_1 = require("../catalog");
const commandExamples_1 = require("../commandExamples");
const commandFilter_1 = require("./commandFilter");
const shared_1 = require("./shared");
/* Commands */
function optHint(o) {
    return `${o.name}:${o.type.toLowerCase()}`;
}
/** One usage line per subcommand (or one for the command), optional options in brackets. */
function usageLine(prefix, opts) {
    return [
        (0, shared_1.escapeHtml)(prefix),
        ...opts.map(o => (o.required ? (0, shared_1.escapeHtml)(optHint(o)) : `<span class="opt">[${(0, shared_1.escapeHtml)(optHint(o))}]</span>`)),
    ].join(" ");
}
/** Plain text of a usage line, for the copy button: required options as `name:`. */
function usageCopy(prefix, opts) {
    return [prefix, ...opts.filter(o => o.required).map(o => `${o.name}:`)].join(" ");
}
function synopsis(cmd) {
    const lines = cmd.subcommands.length
        ? cmd.subcommands.map(s => ({ html: usageLine(`/${cmd.name} ${s.path}`, s.options), copy: usageCopy(`/${cmd.name} ${s.path}`, s.options) }))
        : [{ html: usageLine(`/${cmd.name}`, cmd.options), copy: usageCopy(`/${cmd.name}`, cmd.options) }];
    return `<ul class="usage" aria-label="Usage">
      ${lines.map(l => `<li><pre class="synopsis">${l.html}</pre><button class="copy-btn usage-copy" type="button" data-js-only data-copy="${(0, shared_1.escapeHtml)(l.copy)}" aria-label="Copy ${(0, shared_1.escapeHtml)(l.copy)}">Copy</button></li>`).join("\n      ")}
    </ul>`;
}
/** Anchor for a command or one of its subcommands: #cmd-ban, #cmd-automod-words-add. */
function commandAnchor(name, path = "") {
    return `cmd-${[name, ...path.split(" ").filter(Boolean)].join("-")}`;
}
/** Choices, autocomplete, numeric range and text length, read from the option definition. */
function optionExtras(o) {
    const notes = [];
    if (o.choices.length)
        notes.push(`Choices: ${o.choices.map(shared_1.escapeHtml).join(", ")}`);
    if (o.autocomplete)
        notes.push("Suggests values as you type.");
    if (o.min !== undefined && o.max !== undefined)
        notes.push(`From ${o.min} to ${o.max}.`);
    else if (o.min !== undefined)
        notes.push(`At least ${o.min}.`);
    else if (o.max !== undefined)
        notes.push(`At most ${o.max}.`);
    if (o.maxLength !== undefined)
        notes.push(`Up to ${o.maxLength} characters.`);
    return notes.map(n => `<br><span class="faint">${n}</span>`).join("");
}
function optionsTable(options) {
    if (options.length === 0)
        return `<p class="faint">No options.</p>`;
    // Required options first, as Discord lists them.
    const sorted = [...options.filter(o => o.required), ...options.filter(o => !o.required)];
    return `<div class="table-wrap">
    <table class="opt-table">
      <thead><tr><th>Option</th><th>Type</th><th>Required</th><th>Description</th></tr></thead>
      <tbody>
        ${sorted.map(o => `<tr>
          <td><code>${(0, shared_1.escapeHtml)(o.name)}</code></td>
          <td>${(0, shared_1.escapeHtml)(o.type)}</td>
          <td>${o.required ? `<span class="opt-req">yes</span>` : `<span class="opt-opt">no</span>`}</td>
          <td>${(0, shared_1.escapeHtml)(o.description)}${optionExtras(o)}</td>
        </tr>`).join("\n        ")}
      </tbody>
    </table>
  </div>`;
}
function exampleList(examples) {
    if (examples.length === 0)
        return "";
    return `<ul class="examples">
      ${examples.map(e => `<li><code>${(0, shared_1.escapeHtml)(e)}</code><button class="copy-btn" type="button" data-copy="${(0, shared_1.escapeHtml)(e)}" aria-label="Copy example: ${(0, shared_1.escapeHtml)(e)}">Copy</button></li>`).join("\n      ")}
    </ul>`;
}
/** Who can run it, what Aegis needs, cooldown and where it works, as a short definition list. */
function commandFacts(cmd) {
    const perms = [...new Set([...cmd.declaredPermissions, ...cmd.enforcedPermissions])];
    const cooldown = cmd.cooldownSeconds > 0
        ? `${Number.isInteger(cmd.cooldownSeconds) ? cmd.cooldownSeconds : cmd.cooldownSeconds.toFixed(1)}s per member`
        : "None";
    return `<dl class="cmd-facts">
      <div><dt>Who can run it</dt><dd>${perms.length ? perms.map(p => `<strong>${(0, shared_1.escapeHtml)(p)}</strong>`).join(", ") : "Anyone in the server"}${cmd.declaredPermissions.length ? `<span class="faint"> · hidden in Discord from members without it</span>` : ""}</dd></div>
      <div><dt>Aegis needs</dt><dd>${cmd.botPermissions.length ? cmd.botPermissions.map(shared_1.escapeHtml).join(", ") : `<span class="faint">None checked before it runs</span>`}</dd></div>${cmd.featurePermissions.length ? `
      <div><dt>Some parts use</dt><dd>${cmd.featurePermissions.map(shared_1.escapeHtml).join(", ")}<span class="faint"> · checked when that part runs</span></dd></div>` : ""}
      <div><dt>Cooldown</dt><dd>${cooldown}</dd></div>
      <div><dt>Where</dt><dd>${cmd.guildOnly ? "Servers only, not in DMs" : "Servers and DMs"}</dd></div>
    </dl>`;
}
function subcommandBlocks(cmd, examples) {
    const name = (0, shared_1.escapeHtml)(cmd.name);
    const groups = [];
    for (const sub of cmd.subcommands) {
        const last = groups[groups.length - 1];
        if (last && last.group === sub.group)
            last.subs.push(sub);
        else
            groups.push({ group: sub.group, subs: [sub] });
    }
    return groups.map(g => `<div class="sub-group">
      ${g.group ? `<div class="cmd-section-title">${name} ${(0, shared_1.escapeHtml)(g.group)}</div>` : ""}
      ${g.subs.map(s => {
        const anchor = commandAnchor(cmd.name, s.path);
        return `<section class="cmd-sub" id="${anchor}" data-sub-path="${(0, shared_1.escapeHtml)(s.path)}">
        <h3 class="cmd-sub-title"><a class="sub-anchor" href="#${anchor}" aria-label="Link to /${name} ${(0, shared_1.escapeHtml)(s.path)}">#</a> <code>/${name} ${(0, shared_1.escapeHtml)(s.path)}</code></h3>
        <p class="cmd-sub-desc">${(0, shared_1.escapeHtml)(s.description)}</p>
        ${optionsTable(s.options)}
        ${exampleList((0, commandExamples_1.examplesForPath)(examples, cmd.name, s.path))}
      </section>`;
    }).join("\n      ")}
    </div>`).join("\n    ");
}
const ACCESS_LABEL = { everyone: "Everyone", moderator: "Moderator", admin: "Admin" };
var commandFilter_2 = require("./commandFilter");
Object.defineProperty(exports, "commandAccess", { enumerable: true, get: function () { return commandFilter_2.commandAccess; } });
Object.defineProperty(exports, "commandSearchText", { enumerable: true, get: function () { return commandFilter_2.commandSearchText; } });
Object.defineProperty(exports, "matchesFilter", { enumerable: true, get: function () { return commandFilter_2.matchesFilter; } });
Object.defineProperty(exports, "parseCommandFilter", { enumerable: true, get: function () { return commandFilter_2.parseCommandFilter; } });
const current = (on) => (on ? ` aria-current="true"` : "");
function permBadge(cmd) {
    const perms = [...new Set([...cmd.declaredPermissions, ...cmd.enforcedPermissions])];
    const access = (0, commandFilter_1.commandAccess)(cmd);
    const title = perms.length ? `Needs ${perms.join(", ")}` : "No permission needed";
    return `<span class="perm-badge perm-${access}" title="${(0, shared_1.escapeHtml)(title)}"><span class="perm-level">${ACCESS_LABEL[access]}</span>${perms.length ? `<span class="perm-name">${(0, shared_1.escapeHtml)(perms[0])}${perms.length > 1 ? ` +${perms.length - 1}` : ""}</span>` : ""}</span>`;
}
function commandCard(cmd, catalog, hidden) {
    const examples = (0, commandExamples_1.examplesFor)(cmd, catalog);
    const anchor = commandAnchor(cmd.name);
    const name = (0, shared_1.escapeHtml)(cmd.name);
    const auto = (0, commandFilter_1.hasAutocomplete)(cmd);
    const topLevelExamples = cmd.subcommands.length ? [] : examples;
    const access = (0, commandFilter_1.commandAccess)(cmd);
    return `<details class="cmd-card" id="${anchor}" data-category="${(0, shared_1.escapeHtml)(cmd.category)}" data-name="${name}" data-access="${access}" data-subs="${cmd.subcommands.length ? "1" : "0"}" data-autocomplete="${auto ? "1" : "0"}" data-search="${(0, shared_1.escapeHtml)((0, commandFilter_1.commandSearchText)(cmd))}"${hidden ? " hidden" : ""}>
  <summary>
    <a class="cmd-anchor" href="#${anchor}" aria-label="Link to /${name}">#</a>
    <span class="cmd-slash" data-cmd-name>/${name}</span>
    <span class="cmd-summary-text"><span class="cmd-desc">${(0, shared_1.escapeHtml)(cmd.description)}</span></span>
    <span class="cmd-meta">
      ${permBadge(cmd)}
      ${cmd.subcommands.length ? `<span class="tag">${cmd.subcommands.length} sub</span>` : ""}
      ${auto ? `<span class="tag">autocomplete</span>` : ""}
    </span>
    <button class="cmd-pin" type="button" data-pin="${name}" data-js-only aria-pressed="false" aria-label="Pin /${name}" title="Pin to the top of this page">★</button>
    <span class="cmd-chevron" aria-hidden="true"></span>
  </summary>
  <div class="cmd-body">
    ${commandFacts(cmd)}
    <div>
      <div class="cmd-section-title">Usage</div>
      ${synopsis(cmd)}
      <p class="usage-legend faint">Options in <span class="opt">[brackets]</span> are optional.</p>
    </div>
    <div class="cmd-run">
      <button class="copy-btn" type="button" data-js-only data-copy="/${name}" aria-label="Copy /${name}">Copy /${name}</button>
      <button class="copy-btn" type="button" data-js-only data-copy-link="#${anchor}" aria-label="Copy a link to /${name}">Copy link</button>
      <a class="copy-btn" href="/api/commands/${encodeURIComponent(cmd.name)}">JSON</a>
    </div>
    ${cmd.subcommands.length ? `<div>
      <div class="cmd-section-title">Subcommands</div>
      ${subcommandBlocks(cmd, examples)}
    </div>` : `<div>
      <div class="cmd-section-title">Options</div>
      ${optionsTable(cmd.options)}
    </div>
    ${topLevelExamples.length ? `<div>
      <div class="cmd-section-title">Examples</div>
      ${exampleList(topLevelExamples)}
    </div>` : ""}`}
  </div>
</details>`;
}
const searchIcon = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>`;
function renderCommands(cfg, query) {
    const catalog = (0, catalog_1.buildCatalog)();
    const cat = (0, catalog_1.groupByCategory)(catalog);
    const s = (0, catalog_1.catalogStats)();
    const f = (0, commandFilter_1.parseCommandFilter)(query, cat.map(g => g.category));
    const filtering = f.q !== "" || f.cat !== "all" || f.access !== "all" || f.subs || f.auto;
    const shown = new Set(catalog.filter(c => (0, commandFilter_1.matchesFilter)(c, f)).map(c => c.name));
    const accessCount = (a) => catalog.filter(c => (0, commandFilter_1.commandAccess)(c) === a).length;
    const filterChips = [
        `<a class="tab" href="${(0, commandFilter_1.filterHref)({ ...f, cat: "all" })}" data-cat="all"${current(f.cat === "all")}>All<span class="n">${s.commands}</span></a>`,
        ...cat.map(g => `<a class="tab" href="${(0, commandFilter_1.filterHref)({ ...f, cat: g.category })}" data-cat="${(0, shared_1.escapeHtml)(g.category)}"${current(f.cat === g.category)}>${(0, shared_1.escapeHtml)(g.label)}<span class="n">${g.commands.length}</span></a>`),
    ].join("\n      ");
    const accessChips = [
        ["all", "Any access", ""],
        ["everyone", "Everyone", "Commands without a required permission"],
        ["moderator", "Moderator", "Commands that need Ban Members, Kick Members, Moderate Members, Manage Messages, Manage Channels, Manage Roles or Manage Nicknames"],
        ["admin", "Admin", "Commands that need Administrator or Manage Server"],
    ].map(([value, label, title]) => `<a class="tab${value === "all" ? "" : ` access-${value}`}" href="${(0, commandFilter_1.filterHref)({ ...f, access: value })}" data-access="${value}"${current(f.access === value)}${title ? ` title="${title}"` : ""}>${value === "all" ? "" : `<span class="perm-dot" aria-hidden="true"></span>`}${label}${value === "all" ? "" : `<span class="n">${accessCount(value)}</span>`}</a>`).join("\n      ");
    const sideNav = cat.map(g => `<li><a href="#${(0, shared_1.escapeHtml)(g.category)}"><span>${(0, shared_1.escapeHtml)(g.label)}</span><span class="toc-d">${g.commands.length}</span></a></li>`).join("\n        ");
    const jumpNav = cat.map(g => `<li><a href="#${(0, shared_1.escapeHtml)(g.category)}">${(0, shared_1.escapeHtml)(g.label)}</a> <span class="faint">${g.commands.length}</span></li>`).join("\n      ");
    const groups = cat.map(g => {
        const visible = g.commands.filter(c => shown.has(c.name)).length;
        return `<section class="cmd-group" data-cmd-group="${(0, shared_1.escapeHtml)(g.category)}" id="${(0, shared_1.escapeHtml)(g.category)}" aria-labelledby="${(0, shared_1.escapeHtml)(g.category)}-title"${visible ? "" : " hidden"}>
  <div class="cmd-group-head">
    <h2 id="${(0, shared_1.escapeHtml)(g.category)}-title"><a class="group-anchor" href="#${(0, shared_1.escapeHtml)(g.category)}">${(0, shared_1.escapeHtml)(g.label)}</a></h2>
    <span class="blurb">${(0, shared_1.escapeHtml)(g.blurb)}</span>
    <span class="n">${g.commands.length}</span>
  </div>
  ${g.commands.map(c => commandCard(c, catalog, !shown.has(c.name))).join("\n  ")}
</section>`;
    }).join("\n\n");
    const hidden = (name, value, on) => (on ? `<input type="hidden" name="${name}" value="${(0, shared_1.escapeHtml)(value)}">` : "");
    const countText = shown.size === 1 ? "1 command" : `${shown.size} commands`;
    const body = `
<div class="wrap">
  ${(0, shared_1.breadcrumb)("Commands")}
  <header class="cl-head ph-head">
    <div class="cl-head-text">
      <h1>Commands</h1>
      <p class="lead">Every slash command Aegis has. Type <code class="inline">/</code> in Discord to use one. Click a command to see who can use it, what each option does, and examples you can copy.</p>
    </div>
  </header>
  ${(0, shared_1.statStrip)([
        { label: "Commands", value: (0, shared_1.fmtNum)(s.commands), note: `in ${s.categories} categories` },
        { label: "Subcommands", value: (0, shared_1.fmtNum)(s.subcommands) },
        { label: "Options", value: (0, shared_1.fmtNum)(s.options) },
        { label: "Open to everyone", value: (0, shared_1.fmtNum)(accessCount("everyone")), note: `${accessCount("moderator")} for moderators, ${accessCount("admin")} for admins` },
    ], "Command reference in numbers")}

  <nav class="cmd-jump" aria-label="Command categories">
    <p class="side-title">Jump to</p>
    <ul>
      ${jumpNav}
    </ul>
  </nav>

  <div class="split cmd-split">
    <aside class="toc cmd-side" aria-label="Command categories (sidebar)">
      <p class="side-title">Categories</p>
      <ul>
        ${sideNav}
      </ul>
      <p class="side-title">Who can run it</p>
      <ul class="perm-legend">
        <li><span class="perm-badge perm-everyone"><span class="perm-level">Everyone</span></span> no permission needed</li>
        <li><span class="perm-badge perm-moderator"><span class="perm-level">Moderator</span></span> a moderation permission</li>
        <li><span class="perm-badge perm-admin"><span class="perm-level">Admin</span></span> Manage Server or Administrator</li>
      </ul>
      <p class="side-title">Also</p>
      <ul>
        <li><a href="/docs#permissions">Permissions guide</a></li>
        <li><a href="/api/commands">All commands as JSON</a></li>
        <li><a href="/troubleshooting#cat-commands">Commands missing?</a></li>
      </ul>
    </aside>

    <div class="cmd-main">
      <div class="cmd-sticky">
        <form class="cmd-toolbar" id="cmd-form" role="search" action="/commands" method="get">
          <div class="search">
            <span class="icon" aria-hidden="true">${searchIcon}</span>
            <label class="visually-hidden" for="cmd-search">Search commands</label>
            <input id="cmd-search" name="q" type="search" value="${(0, shared_1.escapeHtml)(f.q)}" placeholder="Filter by name, option or permission" autocomplete="off" spellcheck="false" maxlength="100" aria-describedby="cmd-keys" aria-controls="cmd-list">
            <span class="hint" aria-hidden="true" data-js-only><kbd>/</kbd></span>
          </div>
          ${hidden("cat", f.cat, f.cat !== "all")}${hidden("access", f.access, f.access !== "all")}${hidden("subs", "1", f.subs)}${hidden("auto", "1", f.auto)}
          <button class="btn sm nojs-only" type="submit">Search</button>
          <span class="cmd-count" id="cmd-count" role="status" aria-live="polite">${countText}</span>
          <button class="copy-btn" type="button" id="cmd-expand" data-js-only aria-pressed="false">Expand all</button>
        </form>
        <p class="visually-hidden" id="cmd-keys">Press Enter to open the first match, the down arrow to move through results, and Escape to clear.</p>

        <nav class="tabs" id="cmd-filter" aria-label="Filter by category">
      ${filterChips}
        </nav>

        <nav class="tabs cmd-tabs-secondary" id="cmd-access" aria-label="Filter by access and features">
      ${accessChips}
          <span class="tabs-sep" aria-hidden="true"></span>
          <a class="tab" href="${(0, commandFilter_1.filterHref)(f)}" data-flag="pinned" data-js-only>★ Pinned</a>
          <a class="tab" href="${(0, commandFilter_1.filterHref)({ ...f, subs: !f.subs })}" data-flag="subs"${current(f.subs)}>Has subcommands</a>
          <a class="tab" href="${(0, commandFilter_1.filterHref)({ ...f, auto: !f.auto })}" data-flag="autocomplete"${current(f.auto)}>Autocomplete</a>
        </nav>
      </div>

      <div id="cmd-empty" class="empty-state"${shown.size === 0 ? "" : " hidden"}>
        <strong>No commands match.</strong>
        <span id="cmd-didyoumean">Try a shorter word, or set the filter back to All.</span>
        <div class="btn-row"><a class="copy-btn" href="/commands" data-cmd-clear>Clear search and filter</a></div>
      </div>
      ${filtering ? `<p class="cmd-filtered nojs-only">Showing ${countText} for this filter. <a href="/commands">Show all ${s.commands}</a>.</p>` : ""}

      <div id="cmd-list">
      ${groups}
      </div>

      <p class="faint">Each command is also available as JSON at <code class="inline">/api/commands/ban</code> (swap in any name), and the full list at <a href="/api/commands">/api/commands</a>. Setup guides are in the <a href="/docs">docs</a>. Release notes are in the <a href="/changelog.xml">Atom feed</a>.</p>
    </div>
  </div>
  ${(0, shared_1.endNote)(cfg, "In Discord, type <code class=\"inline\">/</code> to see the same list with autocomplete.")}
</div>`;
    return (0, shared_1.page)(cfg, {
        title: "Commands | Aegis",
        description: "Searchable reference for every Aegis slash command: usage, subcommands, options, permissions, cooldowns and examples.",
        path: "/commands",
        body,
        noindex: filtering,
        headExtra: (0, shared_1.jsonLd)({
            "@context": "https://schema.org",
            "@type": "TechArticle",
            headline: "Aegis command reference",
            description: "Searchable reference for every Aegis slash command, including subcommands, options, required permissions and examples.",
            url: `${(0, links_1.siteBaseUrl)()}/commands`,
            softwareVersion: cfg.version,
        }),
    });
}
