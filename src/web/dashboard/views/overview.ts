import { escapeHtml as esc, type SiteConfig } from "../../pages";
import type { OverviewData } from "../data";
import { type GuildContext, emptyState, head, notice, shell } from "./layout";
import { gettingStartedCard, onboardingSteps, recentActivityCard, showGettingStarted } from "./gettingStarted";
import { caseTable, casesChart, checklistHtml, setupChecklist } from "./overviewParts";
import { type OverviewModel, moduleCards, moduleGrid } from "./overviewModules";
import { healthCard, overviewHealth, statCard, ticketsCard } from "./overviewHero";
import { quickToggles } from "./overviewToggles";
import { icon } from "./icons";

/* The overview's pieces live in overviewModules / overviewParts / overviewHero;
   these re-exports keep the old import paths working. */
export { caseTable, casesChart, setupChecklist, type CheckItem } from "./overviewParts";
export { moduleCards, moduleGrid, moduleReadiness, moduleStates, moduleTotals, type ModuleCard, type ModuleState, type OverviewModel } from "./overviewModules";
export { overviewHealth, type Health, type HealthLevel } from "./overviewHero";

/**
 * A server's overview (dashboard 3.0), the server's home page, top to bottom:
 * health summary, at-a-glance stats, then two columns (recent moderation
 * actions, open tickets and the 30-day chart on the left; quick toggles, the
 * setup checklist when something needs doing, and recent dashboard activity
 * on the right) and the full module board last. Everything comes from data
 * the overview route already reads.
 */
export function renderOverview(cfg: SiteConfig, ctx: GuildContext, data: OverviewData, model: OverviewModel = {}): string {
  const g = ctx.guild;
  const base = `/dashboard/${esc(g.id)}`;
  const x = model.extras;
  const cards = moduleCards(g.id, data, model);
  const checks = setupChecklist(g.id, model);
  const health = overviewHealth(checks, cards);
  const steps = model.snapshot ? onboardingSteps(g.id, model.snapshot, model.audit ?? [], ctx.viewer.userId) : [];
  const gettingStarted = showGettingStarted(model.snapshot, data, steps) ? gettingStartedCard(ctx, steps, model.canDismissOnboarding === true) : "";
  const headActions = `<a class="btn ghost sm" href="${base}/settings">${icon("settings")}Settings</a><a class="btn sm" href="${base}/cases">${icon("cases")}View cases</a>`;

  const recentCases = data.recentCases.length
    ? caseTable(ctx, data.recentCases, "The 10 most recent cases and warnings")
    : emptyState("No cases yet.", "Cases and warnings appear here as moderators use <code class=\"inline\">/warn</code>, <code class=\"inline\">/timeout</code>, <code class=\"inline\">/kick</code> and <code class=\"inline\">/ban</code>.", undefined, { icon: "▤" });

  return shell(cfg, {
    title: g.name,
    path: `/dashboard/${g.id}`,
    viewer: ctx.viewer,
    guild: ctx,
    active: "overview",
    body: `${head(g.name, "Server home: how Thalor is doing here, what changed lately and the switches you use most.", [["Servers", "/dashboard"], [g.name, null]], { actions: headActions })}
  ${notice(model.noticeCode)}
  ${healthCard(ctx, data, { ...model, reinviteUrl: model.reinviteUrl ?? `/invite?guild_id=${encodeURIComponent(g.id)}` }, health, cards, steps.length ? { done: steps.filter(st => st.done).length, total: steps.length } : null)}
  ${gettingStarted}
  <section class="ov-glance" aria-labelledby="glance-h">
  <h2 class="visually-hidden" id="glance-h">Last 7 and 30 days</h2>
  <dl class="stat-grid ov-stats">
    ${statCard("Members", g.memberCount, { icon: "members", href: `${base}/members` })}
    ${statCard("Cases, 7 days", data.cases7, { icon: "cases", href: `${base}/cases`, note: `${data.cases30.toLocaleString("en-US")} in 30 days` })}
    ${statCard("Warnings, 7 days", data.warnings7, { icon: "incident", href: `${base}/cases?type=warn`, note: `${data.warnings30.toLocaleString("en-US")} in 30 days` })}
    ${statCard("Open tickets", data.openTicketCount, { icon: "tickets", href: `${base}/settings/tickets` })}
    ${statCard("Pending appeals", data.pendingAppeals, { note: data.pendingAppeals > 0 ? "to review" : "", href: `${base}/appeals`, icon: "appeals", tone: data.pendingAppeals > 0 ? "warn" : undefined })}
    ${x ? statCard("Automod hits, 7 days", x.automodHits7, { href: `${base}/settings/automod`, icon: "automod" }) : ""}
  </dl>
  </section>
  <div class="ov-columns">
    <div class="ov-col-main">
      <section class="panel-card ov-cases" aria-labelledby="recent-cases-h">
        <div class="card-head"><h2 id="recent-cases-h">Recent mod actions</h2><a class="text-link" href="${base}/cases">All cases&nbsp;&rarr;</a></div>
        ${recentCases}
        ${data.pendingAppeals > 0 ? `<p class="card-foot"><a class="text-link" href="${base}/appeals">Review ${data.pendingAppeals.toLocaleString("en-US")} pending appeal${data.pendingAppeals === 1 ? "" : "s"}&nbsp;&rarr;</a></p>` : ""}
      </section>
      ${ticketsCard(ctx, data)}
      <section class="panel-card" aria-labelledby="chart-h">
        <h2 id="chart-h">Cases per day</h2>
        ${x ? casesChart(x.casesPerDay, Date.now()) : `<p class="muted">The chart appears once Thalor can read case history.</p>`}
      </section>
    </div>
    <div class="ov-col-side">
      ${shortcutsCard(base)}
      ${quickToggles(ctx, model)}
      ${checks.length ? `<section class="panel-card" aria-labelledby="checklist-h">
        <h2 id="checklist-h">Setup checklist</h2>
        ${checklistHtml(checks)}
      </section>` : ""}
      ${model.audit !== undefined ? recentActivityCard(g.id, model.audit) : ""}
    </div>
  </div>
  ${cards.length ? `<section class="mod-section" aria-labelledby="modules-h"><h2 id="modules-h">Modules</h2>${moduleGrid(cards, model)}</section>` : ""}`,
  });
}

/** Overview shortcuts (3.1): one tap to the pages people open most from home. */
export const OVERVIEW_SHORTCUTS: ReadonlyArray<{ label: string; href: string; icon: string }> = [
  { label: "Search settings", href: "/settings/search", icon: "search" },
  { label: "Mod team", href: "/modteam", icon: "modteam" },
  { label: "Votes", href: "/votes", icon: "votes" },
  { label: "Cases", href: "/cases", icon: "cases" },
  { label: "Members", href: "/members", icon: "members" },
  { label: "Analytics", href: "/analytics", icon: "analytics" },
];

export function shortcutsCard(base: string): string {
  return `<section class="panel-card ov-shortcuts" aria-labelledby="shortcuts-h">
        <h2 id="shortcuts-h">Shortcuts</h2>
        <ul class="ov-shortcuts-list">${OVERVIEW_SHORTCUTS.map(x => `<li><a class="ov-shortcut" href="${base}${x.href}">${icon(x.icon)}<span>${esc(x.label)}</span></a></li>`).join("")}</ul>
      </section>`;
}
