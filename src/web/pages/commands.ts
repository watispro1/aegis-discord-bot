/**
 * Public /commands reference, generated from the live command registry
 * (`buildCatalog()`), so a new command, subcommand or option shows up here
 * the moment it is registered. Grouped by category, filterable without
 * JavaScript (query string) and instantly with it (client/commands.ts).
 *
 * Anchors are part of the public contract: the bot links to
 * `/commands#cmd-<name>` and `/commands#cmd-<name>-<sub path>`.
 */
import { siteBaseUrl } from "../../config/links";
import { buildCatalog, groupByCategory, catalogStats, type CommandInfo, type OptionInfo, type SubcommandInfo } from "../catalog";
import { examplesFor, examplesForPath } from "../commandExamples";
import { getChangelog } from "../changelog";
import { newCommandVersions } from "./changelogCommands";
import { type CommandAccess, commandAccess, hasAutocomplete, hasPremiumLimit, matchesFilter, parseCommandFilter, premiumNotes } from "./commandFilter";
import { type SiteConfig, breadcrumb, endNote, escapeHtml as esc, fmtNum, jsonLd, page, statStrip } from "./shared";

export { commandAccess, commandSearchText, hasPremiumLimit, matchesFilter, parseCommandFilter, premiumNotes, type CommandAccess, type CommandFilter } from "./commandFilter";

/** Anchor for a command or one of its subcommands: #cmd-ban, #cmd-automod-words-add. */
export function commandAnchor(name: string, path = ""): string {
  return `cmd-${[name, ...path.split(" ").filter(Boolean)].join("-")}`;
}

export const ACCESS_LABEL: Record<CommandAccess, string> = { everyone: "Everyone", moderator: "Moderators", admin: "Admins" };

const ACCESS_HELP: Record<CommandAccess, string> = {
  everyone: "No permission needed",
  moderator: "Needs a moderation permission",
  admin: "Needs Manage Server or Administrator",
};

/** Every permission a member needs, declared (hidden in Discord) or checked when it runs. */
function memberPerms(cmd: CommandInfo): string[] {
  return [...new Set([...cmd.declaredPermissions, ...cmd.enforcedPermissions])];
}

function accessBadge(cmd: CommandInfo): string {
  const a = commandAccess(cmd);
  const perms = memberPerms(cmd);
  return `<span class="cref-access cref-access-${a}" title="${esc(perms.length ? `Needs ${perms.join(", ")}` : ACCESS_HELP[a])}">${ACCESS_LABEL[a]}</span>`;
}

/* Usage lines */

/** `/ban user:<User> [reason:<Text>]`, required options first, as Discord lists them. */
function sortedOptions(opts: OptionInfo[]): OptionInfo[] {
  return [...opts.filter(o => o.required), ...opts.filter(o => !o.required)];
}

function usage(prefix: string, opts: OptionInfo[]): string {
  const sorted = sortedOptions(opts);
  const html = [esc(prefix), ...sorted.map(o => {
    const part = `${esc(o.name)}:<i>${esc(o.type.toLowerCase())}</i>`;
    return o.required ? part : `<span class="cref-optional">[${part}]</span>`;
  })].join(" ");
  const copy = [prefix, ...sorted.filter(o => o.required).map(o => `${o.name}:`)].join(" ");
  return `<p class="cref-usage"><code>${html}</code><button class="copy-btn" type="button" data-js-only data-copy="${esc(copy)}" aria-label="Copy ${esc(copy)}">Copy</button></p>`;
}

/** Choices, autocomplete, numeric range and text length, read from the option definition. */
function optionNotes(o: OptionInfo): string[] {
  const notes: string[] = [];
  if (o.choices.length) notes.push(`Choices: ${o.choices.join(", ")}`);
  if (o.autocomplete) notes.push("Suggests values as you type");
  if (o.min !== undefined && o.max !== undefined) notes.push(`${o.min} to ${o.max}`);
  else if (o.min !== undefined) notes.push(`At least ${o.min}`);
  else if (o.max !== undefined) notes.push(`At most ${o.max}`);
  if (o.maxLength !== undefined) notes.push(`Up to ${o.maxLength} characters`);
  return notes;
}

function optionList(opts: OptionInfo[]): string {
  if (!opts.length) return `<p class="cref-none">No options.</p>`;
  return `<ul class="cref-opts" aria-label="Options">${sortedOptions(opts).map(o => {
    const notes = optionNotes(o);
    return `<li><code>${esc(o.name)}</code> <span class="cref-type">${esc(o.type)}</span>${o.required ? ` <span class="cref-req">Required</span>` : ""}<span class="cref-odesc">${esc(o.description)}${notes.length ? ` <span class="cref-note">${esc(notes.join(". "))}.</span>` : ""}</span></li>`;
  }).join("")}</ul>`;
}

function exampleList(examples: string[]): string {
  if (!examples.length) return "";
  return `<ul class="cref-examples" aria-label="Examples">${examples.map(e => `<li><code>${esc(e)}</code><button class="copy-btn" type="button" data-js-only data-copy="${esc(e)}" aria-label="Copy example: ${esc(e)}">Copy</button></li>`).join("")}</ul>`;
}

/* One command */

function facts(cmd: CommandInfo): string {
  const perms = memberPerms(cmd);
  const cd = cmd.cooldownSeconds;
  const row = (dt: string, dd: string) => `<div><dt>${dt}</dt><dd>${dd}</dd></div>`;
  return `<dl class="cref-facts">${[
    row("Who can use it", perms.length
      ? `${perms.map(p => `<strong>${esc(p)}</strong>`).join(", ")}${cmd.declaredPermissions.length ? ` <span class="cref-note">Hidden in Discord from members without it.</span>` : ""}`
      : "Anyone in the server"),
    row("Thalor needs", cmd.botPermissions.length ? cmd.botPermissions.map(esc).join(", ") : "Nothing extra"),
    ...(cmd.featurePermissions.length ? [row("Some parts use", `${cmd.featurePermissions.map(esc).join(", ")} <span class="cref-note">Checked when that part runs.</span>`)] : []),
    row("Cooldown", cd > 0 ? `${Number.isInteger(cd) ? cd : cd.toFixed(1)} s per member` : "None"),
    row("Works in", cmd.guildOnly ? "Servers only" : "Servers and DMs"),
  ].join("")}</dl>`;
}

function subcommand(cmd: CommandInfo, s: SubcommandInfo, examples: string[]): string {
  const anchor = commandAnchor(cmd.name, s.path);
  const label = `/${cmd.name} ${s.path}`;
  return `<div class="cref-sub" id="${anchor}"><h3><a href="#${anchor}" class="cref-self"><code>${esc(label)}</code></a></h3><p>${esc(s.description)}</p>${usage(label, s.options)}${optionList(s.options)}${exampleList(examplesForPath(examples, cmd.name, s.path))}</div>`;
}

function subcommands(cmd: CommandInfo, examples: string[]): string {
  let out = "";
  let group: string | null = null;
  for (const s of cmd.subcommands) {
    if (s.group && s.group !== group) out += `<p class="cref-group-label">/${esc(cmd.name)} ${esc(s.group)}</p>`;
    group = s.group;
    out += subcommand(cmd, s, examples);
  }
  return out;
}

/** Commands people look up most, shown as quick links above the list when they exist. */
export const POPULAR_COMMANDS = ["ban", "warn", "timeout", "purge", "automod", "ticket", "logging", "verify"] as const;

/** New commands by name (version that added them), from CHANGELOG.md; empty when it cannot be read. */
function newCommands(catalog: CommandInfo[]): Map<string, string> {
  try {
    return newCommandVersions(getChangelog().releases, new Set(catalog.map(c => c.name)));
  } catch {
    return new Map();
  }
}

/** The quick-link row above the list: new commands first, then popular ones. */
export function quickLinks(catalog: CommandInfo[], fresh: ReadonlyMap<string, string>): string {
  const names = new Set(catalog.map(c => c.name));
  const link = (name: string, extra = "") => `<li><a class="cref-quick-link" href="#${commandAnchor(name)}">/${esc(name)}${extra}</a></li>`;
  const newItems = [...fresh].filter(([n]) => names.has(n)).map(([n, v]) => link(n, ` <span class="tag tag-new" title="Added in version ${esc(v)}">New</span>`));
  const popular = POPULAR_COMMANDS.filter(n => names.has(n) && !fresh.has(n)).map(n => link(n));
  if (!newItems.length && !popular.length) return "";
  return `<nav class="cref-quick" aria-label="Quick links to commands">
    ${newItems.length ? `<p class="cref-quick-label">New</p><ul>${newItems.join("")}</ul>` : ""}
    ${popular.length ? `<p class="cref-quick-label">Popular</p><ul>${popular.join("")}</ul>` : ""}
  </nav>`;
}

function commandEntry(cmd: CommandInfo, catalog: CommandInfo[], hidden: boolean, addedIn?: string): string {
  const examples = examplesFor(cmd, catalog);
  const anchor = commandAnchor(cmd.name);
  const name = esc(cmd.name);
  const premium = premiumNotes(cmd.name);
  const subs = cmd.subcommands.length;
  const flags = [subs ? ` data-subs="1"` : "", hasAutocomplete(cmd) ? ` data-auto="1"` : "", premium.length ? ` data-premium="1"` : ""].join("");
  return `<details class="cref-cmd" id="${anchor}" data-name="${name}" data-cat="${esc(cmd.category)}" data-access="${commandAccess(cmd)}"${flags}${hidden ? " hidden" : ""}>
<summary><span class="cref-name">/${name}</span><span class="cref-desc">${esc(cmd.description)}</span><span class="cref-meta">${accessBadge(cmd)}${subs ? `<span class="tag">${subs} subcommand${subs === 1 ? "" : "s"}</span>` : ""}${premium.length ? `<span class="tag tag-premium" title="Thalor Premium raises a limit here">✦ Premium</span>` : ""}${addedIn ? `<span class="tag tag-new" title="Added in version ${esc(addedIn)}">New in ${esc(addedIn)}</span>` : ""}</span></summary>
<div class="cref-body">${facts(cmd)}${premium.length ? `<p class="cref-premium"><strong>With <a href="/pricing">Thalor Premium</a>:</strong> ${premium.map(esc).join("; ")}. Everything else stays free.</p>` : ""}${subs ? subcommands(cmd, examples) : `${usage(`/${cmd.name}`, cmd.options)}${optionList(cmd.options)}${exampleList(examples)}`}
<p class="cref-links"><button class="copy-btn" type="button" data-js-only data-copy-link="#${anchor}" aria-label="Copy a link to /${name}">Copy link</button><a class="copy-btn" href="/changelog/commands?q=${encodeURIComponent(cmd.name)}">History</a><a class="copy-btn" href="/api/commands/${encodeURIComponent(cmd.name)}">JSON</a></p></div>
</details>`;
}

/* Page */

const option = (value: string, label: string, on: boolean) => `<option value="${esc(value)}"${on ? " selected" : ""}>${esc(label)}</option>`;

export function renderCommands(cfg: SiteConfig, query?: Record<string, unknown>): string {
  const catalog = buildCatalog();
  const groups = groupByCategory(catalog);
  const s = catalogStats();
  const f = parseCommandFilter(query, groups.map(g => g.category));
  const filtering = f.q !== "" || f.cat !== "all" || f.access !== "all" || f.subs || f.auto || f.premium;
  const shown = new Set(catalog.filter(c => matchesFilter(c, f)).map(c => c.name));
  const count = (a: CommandAccess) => catalog.filter(c => commandAccess(c) === a).length;
  const countText = shown.size === 1 ? "1 command" : `${fmtNum(shown.size)} commands`;
  const hidden = (name: string, on: boolean) => (on ? `<input type="hidden" name="${name}" value="1">` : "");
  const fresh = newCommands(catalog);

  const sections = groups.map(g => {
    const id = esc(g.category);
    const visible = g.commands.some(c => shown.has(c.name));
    return `<section class="cref-group" id="${id}" data-cmd-group="${id}" aria-labelledby="${id}-h"${visible ? "" : " hidden"}>
<h2 id="${id}-h"><a href="#${id}" class="cref-self">${esc(g.label)}</a> <span class="cref-n">${g.commands.length}</span></h2>
${g.blurb ? `<p class="cref-blurb">${esc(g.blurb)}</p>` : ""}
${g.commands.map(c => commandEntry(c, catalog, !shown.has(c.name), fresh.get(c.name))).join("\n")}
</section>`;
  }).join("\n");

  const body = `
<div class="wrap cref">
  ${breadcrumb("Commands")}
  <header class="cref-head">
    <h1>Commands</h1>
    <p class="lead">Every slash command Thalor has right now, read straight from the bot. Type <code class="inline">/</code> in Discord to use one. Open a command to see who can use it, every subcommand and option, and examples you can copy.</p>
  </header>
  ${statStrip([
    { label: "Commands", value: fmtNum(s.commands), note: `in ${s.categories} categories` },
    { label: "Subcommands", value: fmtNum(s.subcommands) },
    { label: "Options", value: fmtNum(s.options) },
    { label: "Open to everyone", value: fmtNum(count("everyone")), note: `${count("moderator")} for moderators, ${count("admin")} for admins` },
  ], "Command reference in numbers")}

  <form class="cref-bar" id="cmd-form" role="search" action="/commands" method="get" aria-label="Filter commands">
    <div class="cref-field cref-search">
      <label for="cmd-search">Search</label>
      <input id="cmd-search" name="q" type="search" value="${esc(f.q)}" placeholder="Name, option or permission" autocomplete="off" spellcheck="false" maxlength="100" aria-describedby="cmd-keys" aria-controls="cmd-list" aria-keyshortcuts="/">
    </div>
    <div class="cref-field">
      <label for="cmdf-cat">Category</label>
      <select id="cmdf-cat" name="cat" aria-controls="cmd-list">${option("all", `All categories (${s.commands})`, f.cat === "all")}${groups.map(g => option(g.category, `${g.label} (${g.commands.length})`, f.cat === g.category)).join("")}</select>
    </div>
    <div class="cref-field">
      <label for="cmdf-access">Who can use it</label>
      <select id="cmdf-access" name="access" aria-controls="cmd-list">${option("all", "Anyone", f.access === "all")}${(["everyone", "moderator", "admin"] as const).map(a => option(a, `${ACCESS_LABEL[a]} (${count(a)})`, f.access === a)).join("")}</select>
    </div>
    ${hidden("subs", f.subs)}${hidden("auto", f.auto)}
    <div class="cref-actions">
      <label class="check cref-check" for="cmdf-premium"><input type="checkbox" id="cmdf-premium" name="premium" value="1"${f.premium ? " checked" : ""} aria-controls="cmd-list"> <span>Only limits Premium raises (${catalog.filter(hasPremiumLimit).length})</span></label>
      <button class="btn sm nojs-only" type="submit">Filter</button>
      <button class="copy-btn" type="button" id="cmd-expand" data-js-only aria-pressed="false">Expand all</button>
      <span class="cref-count" id="cmd-count" role="status" aria-live="polite">${countText}</span>
    </div>
    <p class="visually-hidden" id="cmd-keys">Results update as you type. Press Enter to open the first match, the down arrow to move through the results, and Escape to clear. Press slash anywhere on the page to jump here.</p>
  </form>

  ${filtering ? "" : quickLinks(catalog, fresh)}

  <nav class="cref-cats" aria-label="Jump to a category"><ul>${groups.map(g => `<li><a href="#${esc(g.category)}">${esc(g.label)} <span class="cref-n">${g.commands.length}</span></a></li>`).join("")}</ul></nav>

  <div id="cmd-empty" class="empty-state"${shown.size ? " hidden" : ""}>
    <strong>No commands match.</strong>
    <span id="cmd-didyoumean">Try a shorter word, or set the filters back to All.</span>
    <div class="btn-row"><a class="copy-btn" href="/commands" data-cmd-clear>Clear search and filters</a></div>
  </div>
  ${filtering ? `<p class="cref-filtered nojs-only">Showing ${countText} for this filter. <a href="/commands">Show all ${s.commands}</a>.</p>` : ""}

  <div id="cmd-list">
${sections}
  </div>

  <aside class="cref-foot" aria-label="More about commands">
    <p><strong>Who can use it:</strong> <span class="cref-access cref-access-everyone">${ACCESS_LABEL.everyone}</span> ${ACCESS_HELP.everyone.toLowerCase()}, <span class="cref-access cref-access-moderator">${ACCESS_LABEL.moderator}</span> ${ACCESS_HELP.moderator.toLowerCase()}, <span class="cref-access cref-access-admin">${ACCESS_LABEL.admin}</span> ${ACCESS_HELP.admin.toLowerCase().replace("needs ", "need ")}.</p>
    <p>Every command is also JSON at <code class="inline">/api/commands/ban</code> (swap in any name), and the full list is at <a href="/api/commands">/api/commands</a>. A command missing in Discord? See <a href="/troubleshooting#cat-commands">Troubleshooting</a>. Setup guides are in the <a href="/docs">docs</a> and the <a href="/docs#permissions">permissions guide</a>.</p>
  </aside>
  ${endNote(cfg, `In Discord, type <code class="inline">/</code> to see the same list with autocomplete.`)}
</div>`;

  return page(cfg, {
    title: "Commands | Thalor",
    description: "Searchable reference for every Thalor slash command, by category: subcommands, options, permissions, cooldowns and examples.",
    path: "/commands",
    body,
    noindex: filtering,
    headExtra: jsonLd({
      "@context": "https://schema.org",
      "@type": "TechArticle",
      headline: "Thalor command reference",
      description: "Every Thalor slash command with its subcommands, options, required permissions and examples.",
      url: `${siteBaseUrl()}/commands`,
      softwareVersion: cfg.version,
    }),
  });
}

