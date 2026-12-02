"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.overviewHealth = exports.moduleTotals = exports.moduleStates = exports.moduleReadiness = exports.moduleGrid = exports.moduleCards = exports.quickSettings = exports.setupChecklist = exports.casesChart = exports.caseTable = void 0;
exports.renderOverview = renderOverview;
const pages_1 = require("../../pages");
const layout_1 = require("./layout");
const gettingStarted_1 = require("./gettingStarted");
const overviewParts_1 = require("./overviewParts");
const overviewModules_1 = require("./overviewModules");
const overviewHero_1 = require("./overviewHero");
const icons_1 = require("./icons");
/* The overview's pieces live in overviewModules / overviewParts / overviewHero;
   these re-exports keep the old import paths working. */
var overviewParts_2 = require("./overviewParts");
Object.defineProperty(exports, "caseTable", { enumerable: true, get: function () { return overviewParts_2.caseTable; } });
Object.defineProperty(exports, "casesChart", { enumerable: true, get: function () { return overviewParts_2.casesChart; } });
Object.defineProperty(exports, "setupChecklist", { enumerable: true, get: function () { return overviewParts_2.setupChecklist; } });
Object.defineProperty(exports, "quickSettings", { enumerable: true, get: function () { return overviewParts_2.quickSettings; } });
var overviewModules_2 = require("./overviewModules");
Object.defineProperty(exports, "moduleCards", { enumerable: true, get: function () { return overviewModules_2.moduleCards; } });
Object.defineProperty(exports, "moduleGrid", { enumerable: true, get: function () { return overviewModules_2.moduleGrid; } });
Object.defineProperty(exports, "moduleReadiness", { enumerable: true, get: function () { return overviewModules_2.moduleReadiness; } });
Object.defineProperty(exports, "moduleStates", { enumerable: true, get: function () { return overviewModules_2.moduleStates; } });
Object.defineProperty(exports, "moduleTotals", { enumerable: true, get: function () { return overviewModules_2.moduleTotals; } });
var overviewHero_2 = require("./overviewHero");
Object.defineProperty(exports, "overviewHealth", { enumerable: true, get: function () { return overviewHero_2.overviewHealth; } });
/**
 * A server's overview, top to bottom: health summary, at-a-glance stats,
 * Common settings, then two columns (recent cases, the chart and open
 * tickets on the left; quick actions, the setup checklist and recent
 * activity on the right) and the full module board last.
 */
function renderOverview(cfg, ctx, data, model = {}) {
    const g = ctx.guild;
    const base = `/dashboard/${(0, pages_1.escapeHtml)(g.id)}`;
    const x = model.extras;
    const cards = (0, overviewModules_1.moduleCards)(g.id, data, model);
    const checks = (0, overviewParts_1.setupChecklist)(g.id, model);
    const health = (0, overviewHero_1.overviewHealth)(checks, cards);
    const steps = model.snapshot ? (0, gettingStarted_1.onboardingSteps)(g.id, model.snapshot, model.audit ?? [], ctx.viewer.userId) : [];
    const gettingStarted = (0, gettingStarted_1.showGettingStarted)(model.snapshot, data, steps) ? (0, gettingStarted_1.gettingStartedCard)(ctx, steps, model.canDismissOnboarding === true) : "";
    const headActions = `<a class="btn ghost sm" href="${base}/settings">${(0, icons_1.icon)("settings")}Settings</a><a class="btn sm" href="${base}/cases">${(0, icons_1.icon)("cases")}View cases</a>`;
    const recentCases = data.recentCases.length
        ? (0, overviewParts_1.caseTable)(ctx, data.recentCases, "The 10 most recent cases and warnings")
        : (0, layout_1.emptyState)("No cases yet.", "Cases and warnings appear here as moderators use <code class=\"inline\">/warn</code>, <code class=\"inline\">/timeout</code>, <code class=\"inline\">/kick</code> and <code class=\"inline\">/ban</code>.", undefined, { icon: "▤" });
    return (0, layout_1.shell)(cfg, {
        title: g.name,
        path: `/dashboard/${g.id}`,
        viewer: ctx.viewer,
        guild: ctx,
        active: "overview",
        body: `${(0, layout_1.head)(g.name, "Overview of moderation and modules in this server.", [["Servers", "/dashboard"], [g.name, null]], { eyebrow: "Overview", actions: headActions })}
  ${(0, layout_1.notice)(model.noticeCode)}
  ${(0, overviewHero_1.healthCard)(ctx, data, { ...model, reinviteUrl: model.reinviteUrl ?? `/invite?guild_id=${encodeURIComponent(g.id)}` }, health, cards, steps.length ? { done: steps.filter(st => st.done).length, total: steps.length } : null)}
  ${gettingStarted}
  <section class="ov-glance" aria-labelledby="glance-h">
  <h2 class="visually-hidden" id="glance-h">Last 7 and 30 days</h2>
  <dl class="stat-grid ov-stats">
    ${(0, overviewHero_1.statCard)("Members", g.memberCount, { icon: "members" })}
    ${(0, overviewHero_1.statCard)("Cases, 7 days", data.cases7, { icon: "cases", href: `${base}/cases`, note: `${data.cases30.toLocaleString("en-US")} in 30 days` })}
    ${(0, overviewHero_1.statCard)("Warnings, 7 days", data.warnings7, { icon: "incident", note: `${data.warnings30.toLocaleString("en-US")} in 30 days` })}
    ${(0, overviewHero_1.statCard)("Open tickets", data.openTicketCount, { icon: "tickets" })}
    ${(0, overviewHero_1.statCard)("Pending appeals", data.pendingAppeals, { note: data.pendingAppeals > 0 ? "to review" : "", href: `${base}/appeals`, icon: "appeals", tone: data.pendingAppeals > 0 ? "warn" : undefined })}
    ${x ? (0, overviewHero_1.statCard)("Automod hits, 7 days", x.automodHits7, { href: `${base}/settings/automod`, icon: "automod" }) : ""}
  </dl>
  </section>
  ${(0, overviewParts_1.quickSettings)(g.id, data, model)}
  <div class="ov-columns">
    <div class="ov-col-main">
      <section class="panel-card ov-cases" aria-labelledby="recent-cases-h">
        <div class="card-head"><h2 id="recent-cases-h">Recent cases</h2><a class="text-link" href="${base}/cases">All cases&nbsp;&rarr;</a></div>
        ${recentCases}
        ${data.pendingAppeals > 0 ? `<p class="card-foot"><a class="text-link" href="${base}/appeals">Review ${data.pendingAppeals.toLocaleString("en-US")} pending appeal${data.pendingAppeals === 1 ? "" : "s"}&nbsp;&rarr;</a></p>` : ""}
      </section>
      <section class="panel-card" aria-labelledby="chart-h">
        <h2 id="chart-h">Cases per day</h2>
        ${x ? (0, overviewParts_1.casesChart)(x.casesPerDay, Date.now()) : `<p class="muted">The chart appears once Aegis can read case history.</p>`}
      </section>
      ${(0, overviewHero_1.ticketsCard)(ctx, data)}
    </div>
    <div class="ov-col-side">
      ${(0, overviewHero_1.quickActions)(g.id, data)}
      <section class="panel-card" aria-labelledby="checklist-h">
        <h2 id="checklist-h">Setup checklist</h2>
        ${(0, overviewParts_1.checklistHtml)(checks)}
      </section>
      ${model.audit !== undefined ? (0, gettingStarted_1.recentActivityCard)(g.id, model.audit) : ""}
    </div>
  </div>
  ${cards.length ? `<section class="mod-section" aria-labelledby="modules-h"><h2 id="modules-h">Modules</h2>${(0, overviewModules_1.moduleGrid)(cards, model)}</section>` : ""}`,
    });
}
