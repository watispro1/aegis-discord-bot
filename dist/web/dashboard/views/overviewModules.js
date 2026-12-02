"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.moduleReadiness = moduleReadiness;
exports.moduleCards = moduleCards;
exports.moduleStates = moduleStates;
exports.moduleTotals = moduleTotals;
exports.moduleGrid = moduleGrid;
/**
 * The overview's module model: each module's on/off state, readiness and
 * catalog facts, and the filterable module grid (also used on Settings).
 */
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
const icons_1 = require("./icons");
const automod_1 = require("../../../services/automod");
const moduleDataCatalog_1 = require("../moduleDataCatalog");
/**
 * Readiness from the same facts the setup checklist reads: a saved channel
 * Aegis can't see (or a missing role permission) is a problem; a switched-on
 * module with nothing to post to needs setup; a switched-off one is not in use.
 */
function moduleReadiness(st, m) {
    const s = m.snapshot;
    const hidden = m.hidden ?? new Set();
    const missing = m.missingBotPermissions ?? [];
    if (!s)
        return { readiness: st.on === false ? "off" : "ready", note: "" };
    const channelOf = {
        logging: s.guild.loggingChannelId,
        welcome: s.guild.welcomeChannelId,
        goodbye: s.guild.goodbyeChannelId,
        tickets: s.tickets.logChannelId,
        starboard: s.starboard.channelId,
        verification: s.verification?.channelId,
        suggestions: s.guild.suggestionsChannelId,
    };
    const ch = channelOf[st.key];
    if (ch && hidden.has(ch))
        return { readiness: "problem", note: "Aegis can't see its channel" };
    if (st.key === "logging" && Object.values(s.guild.logChannels ?? {}).some(id => id && hidden.has(id))) {
        return { readiness: "problem", note: "A log channel is hidden from Aegis" };
    }
    const needsRoles = st.key === "verification" || st.key === "panels" || (st.key === "welcome" && Boolean(s.guild.welcomeRoleId));
    if (needsRoles && st.on !== false && missing.some(p => /manage roles/i.test(p)))
        return { readiness: "problem", note: "Aegis is missing Manage Roles" };
    if (st.key === "verification" && !s.verification)
        return { readiness: "setup", note: "Post the verification panel" };
    if (st.on === false)
        return { readiness: "off", note: "" };
    const needsChannel = {
        logging: "Pick a log channel", welcome: "Pick a welcome channel", goodbye: "Pick a goodbye channel", starboard: "Pick a starboard channel",
    };
    if (needsChannel[st.key] && !ch)
        return { readiness: "setup", note: needsChannel[st.key] };
    if (st.key === "tickets" && s.tickets.transcriptLogging && !s.tickets.logChannelId)
        return { readiness: "setup", note: "Pick a transcript channel" };
    if (st.key === "panels" && !m.rolePanels)
        return { readiness: "setup", note: "No panels posted yet" };
    if (st.key === "moderation" && !s.guild.escalation.thresholds.length)
        return { readiness: "setup", note: "Add an escalation step" };
    return { readiness: "ready", note: "" };
}
function moduleCards(guildId, data, m) {
    return moduleStates(guildId, data, m).map(st => {
        const meta = (0, moduleDataCatalog_1.moduleMeta)(st.key);
        return { ...st, icon: meta.icon, description: meta.description, category: meta.category, ...moduleReadiness(st, m) };
    });
}
function moduleStates(guildId, data, m) {
    const s = m.snapshot;
    const x = m.extras;
    const b = `/dashboard/${guildId}`;
    if (!s)
        return [];
    const rules = (0, automod_1.enabledAutomodRules)(s.automod).length;
    // Module switches from the Modules & backup page (absent means on).
    const sw = (key) => s.guild.modules?.[key] !== false;
    const auto = s.guild.incident?.autoTrigger;
    return [
        { key: "incident", label: "Incident Mode", href: `${b}/incident`, on: null, detail: auto?.enabled ? `Auto-trigger: ${auto.joins} joins / ${auto.seconds}s` : "Ready; auto-trigger off" },
        { key: "moderation", label: "Moderation", href: `${b}/settings/escalation`, on: s.guild.escalation.enabled, detail: s.guild.escalation.enabled ? `${s.guild.escalation.thresholds.length} escalation step${s.guild.escalation.thresholds.length === 1 ? "" : "s"}` : "Escalation off" },
        { key: "automod", label: "Automod", href: `${b}/settings/automod`, on: rules > 0, detail: `${rules} of ${automod_1.AUTOMOD_RULE_KEYS.length} rules on` },
        { key: "logging", label: "Logging", href: `${b}/settings/logging`, on: s.guild.loggingEnabled && Boolean(s.guild.loggingChannelId), detail: s.guild.loggingChannelId ? "Log channel set" : "No log channel" },
        { key: "welcome", label: "Welcome", href: `${b}/settings/welcome`, on: s.guild.welcomeEnabled, detail: s.guild.welcomeEmbed ? "Message and embed" : "Message" },
        { key: "goodbye", label: "Goodbye", href: `${b}/settings/goodbye`, on: s.guild.goodbyeEnabled === true, detail: s.guild.goodbyeChannelId ? "Channel set" : "No channel" },
        { key: "verification", label: "Verification", href: `${b}/settings/verification`, on: s.verification?.enabled ?? false, detail: s.verification ? s.verification.type : "Not set up" },
        { key: "panels", label: "Role panels", href: `${b}/panels`, on: null, detail: `${m.rolePanels ?? 0} panel${m.rolePanels === 1 ? "" : "s"}` },
        { key: "tickets", label: "Tickets", href: `${b}/settings/tickets`, on: sw("tickets"), detail: `${data.openTicketCount} open` },
        { key: "starboard", label: "Starboard", href: `${b}/settings/starboard`, on: s.starboard.enabled && Boolean(s.starboard.channelId), detail: `${s.starboard.threshold} × ${s.starboard.emoji}` },
        { key: "suggestions", label: "Suggestions", href: `${b}/suggestions`, on: Boolean(s.guild.suggestionsChannelId), detail: x ? `${x.openSuggestions} open` : "" },
        { key: "giveaways", label: "Giveaways", href: `${b}/giveaways`, on: sw("giveaways"), detail: x ? `${x.activeGiveaways} running` : "" },
        { key: "autoresponders", label: "Autoresponders", href: `${b}/autoresponders`, on: s.guild.autorespondersEnabled !== false, detail: x ? `${x.autoresponders} saved` : "" },
        { key: "automations", label: "Scheduled messages", href: `${b}/automations`, on: sw("scheduled"), detail: x ? `${x.scheduled} pending` : "" },
        { key: "appeals", label: "Appeals", href: `${b}/appeals`, on: sw("appeals"), detail: `${data.pendingAppeals} pending` },
    ];
}
function moduleCardHtml(c) {
    const pill = c.on === null ? `<span class="status-pill neutral">Available</span>` : (0, layout_1.moduleStatus)(c.on, c.on ? "On" : "Off");
    const filterText = [c.label, c.description, c.category, moduleDataCatalog_1.READINESS_LABEL[c.readiness]].join(" ").toLowerCase();
    return `<li class="module-card mod-card" data-filter-text="${(0, pages_1.escapeHtml)(filterText)}" data-module-key="${(0, pages_1.escapeHtml)(c.key)}" data-readiness="${c.readiness}">
      <div class="mod-card-top"><span class="mod-icon" aria-hidden="true">${(0, icons_1.hasIcon)(c.key) ? (0, icons_1.icon)(c.key) : (0, pages_1.escapeHtml)(c.icon)}</span><h3 class="module-name">${(0, pages_1.escapeHtml)(c.label)}</h3>${pill}</div>
      ${c.description ? `<p class="mod-desc">${(0, pages_1.escapeHtml)(c.description)}</p>` : ""}
      <p class="mod-state ${c.readiness}"><span class="mod-state-dot" aria-hidden="true"></span><span class="mod-state-label">${(0, pages_1.escapeHtml)(moduleDataCatalog_1.READINESS_LABEL[c.readiness])}</span>${c.note ? `<span class="mod-state-note">${(0, pages_1.escapeHtml)(c.note)}</span>` : ""}</p>
      ${c.detail ? `<p class="module-detail">${(0, pages_1.escapeHtml)(c.detail)}</p>` : ""}
      <a class="mod-configure" href="${(0, pages_1.escapeHtml)(c.href)}">Configure<span class="visually-hidden"> ${(0, pages_1.escapeHtml)(c.label)}</span>&nbsp;<span aria-hidden="true">&rarr;</span></a>
    </li>`;
}
/** Totals for the summary line above the grid. */
function moduleTotals(cards) {
    const t = { ready: 0, setup: 0, problem: 0, off: 0, on: 0 };
    for (const c of cards) {
        t[c.readiness]++;
        if (c.on === true)
            t.on++;
    }
    return t;
}
/**
 * The overview's module grid: cards grouped by category, each with its own
 * on/off pill, readiness and Configure link. A search box and category /
 * readiness buttons (clientModules.ts) filter it; without JavaScript the
 * toolbar stays hidden and every card shows.
 */
function moduleGrid(states, m = {}) {
    if (!states.length)
        return "";
    const cards = states.map(st => ("readiness" in st ? st : { ...st, ...(0, moduleDataCatalog_1.moduleMeta)(st.key), ...moduleReadiness(st, m) }));
    const t = moduleTotals(cards);
    const groups = moduleDataCatalog_1.MODULE_CATEGORIES.map(cat => [cat, cards.filter(c => c.category === cat)]).filter(([, list]) => list.length);
    const btn = (value, label, n) => `<button class="mod-chip" type="button" data-module-chip="${(0, pages_1.escapeHtml)(value)}" aria-pressed="${value === "all" ? "true" : "false"}">${(0, pages_1.escapeHtml)(label)}${n === undefined ? "" : ` <span class="mod-chip-n">${n}</span>`}</button>`;
    const summary = [`${t.on} on`, t.setup ? `${t.setup} need${t.setup === 1 ? "s" : ""} setup` : "", t.problem ? `${t.problem} with a problem` : ""].filter(Boolean).join(" · ");
    return `<div class="mod-board" data-module-board>
    <div class="mod-board-head"><p class="mod-summary">${(0, pages_1.escapeHtml)(summary)} <span class="faint">of ${cards.length} modules</span></p>
    <div class="mod-tools" data-module-tools hidden>
      <label class="visually-hidden" for="module-filter">Filter modules</label>
      <input class="mod-filter" type="search" id="module-filter" placeholder="Filter modules…" autocomplete="off" data-module-filter>
      <div class="mod-chips" role="group" aria-label="Show">${btn("all", "All")}${groups.map(([cat, list]) => btn(cat, cat, list.length)).join("")}${t.setup || t.problem ? btn("attention", "Needs attention", t.setup + t.problem) : ""}</div>
      <span class="faint mod-count" data-module-count aria-live="polite"></span>
    </div></div>
    ${groups.map(([cat, list]) => `<section class="mod-group" data-module-group="${(0, pages_1.escapeHtml)(cat)}" aria-labelledby="mod-group-${(0, pages_1.escapeHtml)(cat.toLowerCase())}">
      <h3 class="mod-group-title" id="mod-group-${(0, pages_1.escapeHtml)(cat.toLowerCase())}">${(0, pages_1.escapeHtml)(cat)} <span class="faint">${list.length}</span></h3>
      <ul class="module-grid">${list.map(moduleCardHtml).join("")}</ul>
    </section>`).join("")}
    <p class="muted mod-empty" data-module-empty hidden>No modules match.</p>
  </div>`;
}
