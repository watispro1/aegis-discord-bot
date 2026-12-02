"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveCommandRef = resolveCommandRef;
exports.featureCommandRefs = featureCommandRefs;
exports.renderFeatures = renderFeatures;
/**
 * Public /features page: headline hero, in-page nav, one section per category
 * with feature cards (icon, description, linked commands, dashboard badge), a
 * "why Aegis" comparison and calls to action. No inline styles or scripts:
 * icons are an in-page SVG sprite referenced with <use href="#...">.
 */
const catalog_1 = require("../catalog");
const commands_1 = require("./commands");
const featuresData_1 = require("./featuresData");
const featuresExamples_1 = require("./featuresExamples");
const botReplies_1 = require("./botReplies");
const icons_1 = require("./icons");
const shared_1 = require("./shared");
/** Resolves "case view" to its catalog entry; null when the command or subcommand does not exist. */
function resolveCommandRef(ref) {
    const [name, ...rest] = ref.trim().split(/\s+/);
    const path = rest.join(" ");
    const cmd = (0, catalog_1.getCommand)(name);
    if (!cmd)
        return null;
    if (path && !cmd.subcommands.some(s => s.path === path))
        return null;
    return { label: `/${cmd.name}${path ? ` ${path}` : ""}`, href: `/commands#${(0, commands_1.commandAnchor)(cmd.name, path)}` };
}
/** Every command path the page references, for the drift test. */
function featureCommandRefs() {
    return featuresData_1.FEATURE_CATEGORIES.flatMap(c => c.cards.flatMap(card => card.commands));
}
const sprite = () => (0, icons_1.iconSprite)();
function commandList(refs) {
    const items = refs.map(ref => {
        const hit = resolveCommandRef(ref);
        // Commands load at startup; before that (or if one were removed) the name is shown unlinked.
        return hit ? `<li><a href="${(0, shared_1.escapeHtml)(hit.href)}"><code>${(0, shared_1.escapeHtml)(hit.label)}</code></a></li>` : `<li><code>/${(0, shared_1.escapeHtml)(ref)}</code></li>`;
    });
    return `<ul class="f-cmds" aria-label="Related commands">${items.join("")}</ul>`;
}
function renderFeatures(cfg) {
    const nav = featuresData_1.FEATURE_CATEGORIES.map(c => `<li><a href="#${c.id}">${(0, shared_1.escapeHtml)(c.title)}</a></li>`).join("");
    const hero = featuresData_1.HEADLINE.map(h => `<li class="f-hero-card"><a href="${h.href}">${(0, icons_1.icon)(h.icon, "f-icon lg")}<strong>${(0, shared_1.escapeHtml)(h.title)}</strong><span>${(0, shared_1.escapeHtml)(h.text)}</span></a></li>`).join("");
    const sections = featuresData_1.FEATURE_CATEGORIES.map(c => `<section class="f-cat" id="${c.id}" aria-labelledby="${c.id}-title">
    <h2 id="${c.id}-title"><a class="group-anchor" href="#${c.id}">${(0, shared_1.escapeHtml)(c.title)}</a></h2>
    <p class="f-lead">${(0, shared_1.escapeHtml)(c.lead)}</p>
    <ul class="f-grid">${c.cards.map(card => `<li class="f-card" id="${card.id}">
      <div class="f-card-head">${(0, icons_1.icon)(card.icon)}<h3>${(0, shared_1.escapeHtml)(card.title)}</h3>${card.dashboard ? `<span class="f-badge" title="Also on the dashboard">On the dashboard: ${(0, shared_1.escapeHtml)(card.dashboard)}</span>` : ""}</div>
      <p>${(0, shared_1.escapeHtml)(card.text)}</p>
      ${commandList(card.commands)}
    </li>`).join("")}</ul>
  </section>`).join("\n");
    const why = `<section class="f-cat" id="why" aria-labelledby="why-title">
    <h2 id="why-title"><a class="group-anchor" href="#why">Why Aegis</a></h2>
    <div class="table-wrap"><table class="f-why"><caption class="visually-hidden">Aegis compared with doing it by hand or other bots</caption>
      <thead><tr><th scope="col">What matters</th><th scope="col">Aegis</th><th scope="col">Elsewhere</th></tr></thead>
      <tbody>${featuresData_1.WHY_ROWS.map(([a, b, c]) => `<tr><th scope="row">${(0, shared_1.escapeHtml)(a)}</th><td>${(0, shared_1.escapeHtml)(b)}</td><td>${(0, shared_1.escapeHtml)(c)}</td></tr>`).join("")}</tbody></table></div>
    <p><a class="text-link" href="/why">More on why Aegis &rarr;</a></p>
  </section>`;
    const body = `${sprite()}
<div class="wrap">
  ${(0, shared_1.breadcrumb)("Features")}
  <div class="page-head f-head">
    <h1>Features</h1>
    <p class="lead">Everything Aegis can do for your server, grouped by job. Each command links to its full details.</p>
    <div class="btn-row">
      <a class="btn" href="/invite">Add to Discord</a>
      <a class="btn ghost" href="/dashboard">Open the dashboard</a>
    </div>
  </div>
  <ul class="f-hero" aria-label="Headline features">${hero}</ul>
  <nav class="f-nav" aria-label="Feature categories"><ul>${nav}<li><a href="#replies">Replies</a></li><li><a href="#examples">Examples</a></li><li><a href="#why">Why Aegis</a></li></ul></nav>
  ${sections}
  ${(0, botReplies_1.botShowcase)({ id: "replies", title: "What the replies look like", lead: "Two replies recreated from the real bot. The names are made up; the wording, fields and Trust Score maths are the bot's own." })}
  ${(0, featuresExamples_1.dashboardExamples)()}
  ${why}
  <div class="end-note">
    <p>Ready to try it? It works on a test server too.</p>
    <div class="btn-row">
      <a class="btn" href="/invite">Add to Discord</a>
      <a class="btn ghost" href="/dashboard">Open the dashboard</a>
      <a class="btn ghost" href="/commands">All commands</a>
      ${cfg.supportUrl ? `<a class="btn ghost" href="${(0, shared_1.safeUrl)(cfg.supportUrl)}" rel="noopener noreferrer">Support server</a>` : ""}
    </div>
  </div>
</div>`;
    return (0, shared_1.page)(cfg, {
        title: "Features | Aegis",
        description: "Moderation and cases, automod, Incident Mode, Trust Score, tickets and appeals, community tools, a web dashboard and a public status page in the Aegis Discord bot.",
        path: "/features",
        body,
    });
}
