import { escapeHtml as esc, type SiteConfig } from "../../pages";
import { AUDIT_KINDS, auditGroup, type AuditEntry, type AuditKind } from "../audit";
import { SECTION_TITLES, SETTINGS_SECTIONS, type SettingsSection } from "../validation";
import { type GuildContext, copyId, emptyState, head, relTime, shell } from "./layout";
import { pagerNav } from "./parts";
import { ACTIVITY_EXPORT_MAX } from "../activityCsv";
import { countBy, helpPanel, listFoot, listTools, pagedTable, rowAttrs, summaryStrip } from "./moduleKit";

export { auditGroup };

/* Activity */

const AUDIT_LABELS: Record<string, string> = {
  "case.reason": "Edited a case reason",
  "settings.automod.exemptions": "Changed one automod rule's exemptions",
  "settings.automod.discord.setup": "Set up Discord AutoMod rules",
  "settings.automod.discord.sync": "Synced Discord AutoMod rules",
  "settings.automod.discord.remove": "Removed Thalor's Discord AutoMod rules",
  "cases.export": "Exported cases as CSV",
  "activity.export": "Exported this activity log as CSV",
  "member.warn": "Warned a member",
  "member.timeout": "Timed out a member",
  "member.untimeout": "Removed a member's timeout",
  "member.kick": "Kicked a member",
  "member.ban": "Banned a member",
  "modmail.block": "Blocked a member from ModMail",
  "modmail.unblock": "Unblocked a member from ModMail",
  "modmail.transcript.download": "Downloaded a ModMail transcript",
  "onboarding.dismiss": "Hid the Get started checklist",
  "case.revoke": "Revoked a case",
  "case.revoke+unban": "Revoked a ban and unbanned",
  "appeal.approved": "Approved an appeal",
  "appeal.denied": "Denied an appeal",
  "panel.ticket": "Posted the ticket panel",
  "panel.verification": "Posted the verification panel",
  "panel.role": "Re-posted a role panel",
  "autoresponder.add": "Added an autoresponder",
  "autoresponder.toggle": "Turned an autoresponder on or off",
  "autoresponder.remove": "Deleted an autoresponder",
  "module.autoresponders": "Switched autoresponders on or off",
  "module.suggestions": "Changed the suggestions channel",
  "automation.create": "Scheduled a message",
  "automation.cancel": "Cancelled a scheduled message",
  "announce.post": "Posted an announcement",
  "giveaway.end": "Ended a giveaway early",
  "giveaway.reroll": "Rerolled a giveaway",
  "suggestion.approve": "Approved a suggestion",
  "suggestion.deny": "Denied a suggestion",
  "suggestion.consider": "Marked a suggestion as considered",
  "watchlist.remove": "Removed a member from their Ghost Watch list",
  "giveaway.cancel": "Cancelled a giveaway",
  "incident.start": "Started Incident Mode",
  "incident.end": "Ended Incident Mode",
  "incident.settings": "Changed Incident Mode settings",
  "trust.settings": "Changed Trust Score settings",
  "modmail.settings": "Changed ModMail settings",
  "digest.settings": "Changed staff digest settings",
  "modules.save": "Saved module switches",
  "settings.export": "Exported server settings",
  "settings.import": "Imported server settings",
  "member.action": "Moderated a member",
  "member.note.add": "Added a staff note",
  "economy.toggle": "Turned the economy on or off",
  "economy.settings": "Changed economy settings",
  "economy.shop.add": "Added a shop item",
  "economy.shop.edit": "Edited a shop item",
  "economy.shop.remove": "Removed a shop item",
  "economy.give": "Gave a member coins",
  "economy.take": "Took coins from a member",
  "economy.reset": "Reset a member's balance",
};

export function auditLabel(action: string): string {
  if (AUDIT_LABELS[action]) return AUDIT_LABELS[action];
  const m = action.match(/^settings\.(\w+)$/);
  if (m && (SETTINGS_SECTIONS as readonly string[]).includes(m[1])) return `Changed ${SECTION_TITLES[m[1] as SettingsSection].toLowerCase()} settings`;
  return action;
}

/** The activity filter as a query string ("?kind=Settings&user=123…"), with the page when past the first. */
export function activityQuery(filter: { kind?: AuditKind | null; userId?: string | null }, page = 1): string {
  const q = new URLSearchParams();
  if (filter.kind) q.set("kind", filter.kind);
  if (filter.userId) q.set("user", filter.userId);
  if (page > 1) q.set("page", String(page));
  const s = q.toString();
  return s ? `?${s}` : "";
}

function filterForm(base: string, filter: { kind?: AuditKind | null; userId?: string | null }): string {
  const on = Boolean(filter.kind || filter.userId);
  return `<form class="filter-bar" method="get" action="${base}" role="search" aria-label="Filter dashboard activity" novalidate>
    <div><label for="a-kind">Kind of change</label><select id="a-kind" name="kind"><option value="">All kinds</option>${AUDIT_KINDS.map(k => `<option value="${k}"${filter.kind === k ? " selected" : ""}>${k}</option>`).join("")}</select></div>
    <div><label for="a-user">Person (user ID)</label><input id="a-user" name="user" type="text" inputmode="numeric" autocomplete="off" pattern="\\d{17,20}" data-pattern-message="A user ID is 17 to 20 digits. Right-click them in Discord → Copy User ID." value="${esc(filter.userId ?? "")}" placeholder="123456789012345678"></div>
    <div class="btn-row"><button class="btn" type="submit">Filter</button>${on ? `<a class="btn ghost" href="${base}">Clear</a>` : ""}</div>
  </form>`;
}

export function renderActivity(
  cfg: SiteConfig,
  ctx: GuildContext,
  page: number,
  result: { items: AuditEntry[]; total: number },
  perPage: number,
  filter: { kind?: AuditKind | null; userId?: string | null } = {},
): string {
  const g = ctx.guild;
  const base = `/dashboard/${esc(g.id)}/activity`;
  const filtered = Boolean(filter.kind || filter.userId);
  const filterWords = [filter.kind ? `${filter.kind.toLowerCase()} changes` : "", filter.userId ? `by ${filter.userId}` : ""].filter(Boolean).join(" ");
  const pages = Math.max(1, Math.ceil(result.total / perPage));
  const current = Math.min(page, pages);
  const rows = result.items.map(e => `<tr${rowAttrs(auditGroup(e.action), { when: e.createdAt.getTime(), who: e.username.toLowerCase() })}>
      <td data-label="When">${relTime(e.createdAt)}</td>
      <td data-label="Who"><a class="person-link" href="/dashboard/${esc(g.id)}/members/${esc(e.userId)}" title="Open their member page">${esc(e.username)} <span class="faint">${esc(e.userId)}</span></a> ${copyId(e.userId, "Copy user ID")}</td>
      <td data-label="What">${esc(auditLabel(e.action))}${e.target ? ` <code class="inline">${esc(e.target)}</code> ${copyId(e.target, "Copy")}` : ""}</td>
      <td data-label="Details">${e.summary ? esc(e.summary) : `<span class="faint">No field changed</span>`}</td>
    </tr>`).join("");

  const groups = [...countBy(result.items, e => auditGroup(e.action))].map(([value, count]) => ({ value, label: value, count }));
  const people = new Set(result.items.map(e => e.userId)).size;
  const stats = summaryStrip([
    { label: filtered ? "Matching" : "Changes kept", value: result.total, hint: filtered ? filterWords : "Last 180 days" },
    { label: "On this page", value: result.items.length, hint: `Page ${current} of ${pages}` },
    { label: "People on this page", value: people },
    ...(result.items[0] ? [{ label: "Latest change", value: "", html: relTime(result.items[0].createdAt) }] : []),
  ], "Activity summary");
  return shell(cfg, {
    title: `Dashboard activity in ${g.name}`,
    path: `/dashboard/${g.id}/activity`,
    viewer: ctx.viewer,
    guild: ctx,
    active: "activity",
    body: `${head("Dashboard activity", "Every change made through this dashboard for this server, newest first. Kept for 180 days. Changes made with slash commands are in your log channel instead.", [["Servers", "/dashboard"], [g.name, `/dashboard/${g.id}`], ["Activity", null]])}
  ${result.items.length ? stats : ""}
  ${result.total || filtered ? filterForm(base, filter) : ""}
  ${result.total ? `<p class="muted"><a class="text-link" href="${base}/export.csv${esc(activityQuery(filter))}" download>Download the newest ${Math.min(result.total, ACTIVITY_EXPORT_MAX).toLocaleString("en-US")}${filtered ? " matching" : ""} change${Math.min(result.total, ACTIVITY_EXPORT_MAX) === 1 ? "" : "s"} as CSV</a></p>` : ""}
  ${result.items.length ? `${listTools("audit-table", {
    search: "Filter this page by person, action or detail",
    chips: groups.length > 1 ? groups : undefined,
    chipLabel: "Kind of change",
    sorts: [{ value: "when:desc", label: "Newest first" }, { value: "when:asc", label: "Oldest first" }, { value: "who:asc", label: "Person A–Z" }],
  })}<div class="table-wrap"><table class="case-table" id="audit-table"${pagedTable(25)}>
    <caption class="visually-hidden">Dashboard changes</caption>
    <thead><tr><th scope="col">When</th><th scope="col">Who</th><th scope="col">What</th><th scope="col">Details</th></tr></thead>
    <tbody>${rows}</tbody>
  </table></div>${listFoot("audit-table", "No change on this page matches. Clear the search, pick another kind, or try an older page.")}` : filtered ? emptyState("Nothing matches.", `No dashboard change fits this filter (${esc(filterWords)}). Try another kind or clear the filter.`, { label: "Clear the filter", href: base }, { icon: "⌕" }) : emptyState("No dashboard changes yet.", "Saves, revokes, appeal decisions and posted panels show up here.", { label: "Open settings", href: `/dashboard/${g.id}/settings` }, { icon: "⟲" })}
  ${helpPanel("About this log", [
    ["What's recorded", "Every save, revoke, appeal decision, posted panel and export made through this dashboard, with who did it."],
    ["What isn't", "Slash-command changes. Those go to your mod log channel."],
    ["Filters", "The Filter form above searches every change kept, by kind or by person, and the CSV follows it. The search box, kind chips and sort below work on the page you're viewing."],
  ])}
  ${pagerNav(base, p => activityQuery(filter, p), current, pages, result.total, "change", { hidden: Object.fromEntries(new URLSearchParams(activityQuery(filter).slice(1))) })}`,
  });
}
