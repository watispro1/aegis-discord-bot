/** Mod team page (/:guildId/modteam): what each moderator did in a range, by action type. No inline styles or scripts. */
import { escapeHtml as esc, type SiteConfig } from "../../pages";
import { MOD_TEAM_RANGES, type ModTeamStats } from "../modTeamData";
import { type GuildContext, emptyState, person, relTimeOr } from "./layout";
import { modulePage } from "./parts";
import { rankBars } from "./charts";
import { helpPanel, summaryStrip } from "./moduleKit";

/** Column labels for the action types cases use. */
const TYPE_LABELS: Record<string, string> = {
  warn: "Warns",
  timeout: "Timeouts",
  untimeout: "Untimeouts",
  kick: "Kicks",
  ban: "Bans",
  unban: "Unbans",
  softban: "Softbans",
  tempban: "Tempbans",
  note: "Notes",
};
export const typeLabel = (t: string): string =>
  TYPE_LABELS[t] ?? t.charAt(0).toUpperCase() + t.slice(1);

export function renderModTeam(
  cfg: SiteConfig,
  ctx: GuildContext,
  o: { stats: ModTeamStats },
): string {
  const base = `/dashboard/${esc(ctx.guild.id)}`;
  const s = o.stats;
  const range = MOD_TEAM_RANGES.map((n) =>
    n === s.days
      ? `<span class="btn sm" aria-current="page">${n} days</span>`
      : `<a class="btn ghost sm" href="${base}/modteam?days=${n}">${n} days</a>`,
  ).join(" ");
  const top = s.rows[0];
  const stats = summaryStrip(
    [
      { label: "Actions", value: s.total, href: `${base}/cases` },
      { label: "Active moderators", value: s.moderators },
      {
        label: "Most active",
        value: top ? (ctx.nameOf(top.moderatorId) ?? top.moderatorId) : "Nobody yet",
        hint: top ? `${top.total.toLocaleString("en-US")} actions` : undefined,
      },
      { label: "Most used", value: s.types[0] ? typeLabel(s.types[0]) : "—" },
    ],
    "Mod team summary",
  );

  const cols = s.types.slice(0, 8);
  const table = s.rows.length
    ? `<div class="table-wrap"><table class="case-table mod-team-table" id="modteam-table">
      <caption class="visually-hidden">Actions per moderator in the last ${s.days} days, by type</caption>
      <thead><tr><th scope="col">Moderator</th><th scope="col" class="num">Total</th>${cols.map((t) => `<th scope="col" class="num">${esc(typeLabel(t))}</th>`).join("")}<th scope="col">Last action</th></tr></thead>
      <tbody>${s.rows.map((r) => `<tr><td data-label="Moderator"><a class="text-link" href="${base}/cases?moderator=${esc(r.moderatorId)}">${person(ctx, r.moderatorId)}</a></td><td class="num" data-label="Total"><strong>${r.total.toLocaleString("en-US")}</strong></td>${cols.map((t) => `<td class="num" data-label="${esc(typeLabel(t))}">${r.byType[t] ? r.byType[t].toLocaleString("en-US") : `<span class="faint">0</span>`}</td>`).join("")}<td data-label="Last action">${relTimeOr(r.last)}</td></tr>`).join("")}</tbody>
    </table></div>${s.moderators > s.rows.length ? `<p class="faint">Showing the ${s.rows.length} busiest of ${s.moderators} moderators.</p>` : ""}`
    : emptyState(
        "No moderation actions in this range.",
        `Warnings, timeouts, kicks and bans by your staff show up here, split by type. Try a longer range.`,
        undefined,
        { icon: "☻" },
      );

  const byType: Array<[string, number]> = s.types.map((t) => [
    t,
    s.rows.reduce((n, r) => n + (r.byType[t] ?? 0), 0),
  ]);
  return modulePage(cfg, ctx, {
    active: "modteam",
    title: "Mod team",
    lead: "Who on your staff is doing what: actions per moderator, split by type, for the range you pick. Revoked actions are left out.",
    path: `${base}/modteam`,
    body: `<nav class="btn-row range-nav" aria-label="Time range">${range}</nav>${stats}
  <section class="panel-card" aria-labelledby="mt-table-h"><h2 id="mt-table-h">Per moderator</h2>${table}</section>
  <section class="panel-card" aria-labelledby="mt-type-h"><h2 id="mt-type-h">Actions by type</h2>${rankBars(byType, (k) => esc(typeLabel(k)), "No actions in this range.")}</section>
  ${helpPanel("What counts", [
    [
      "Actions",
      "Cases (timeouts, kicks, bans and the rest) and warnings, by whoever ran the command or pressed the button. Automod actions count under Thalor.",
    ],
    ["Revoked", "Actions undone with the Undo button or revoked on the dashboard are not counted."],
    ["History", "Cases and warnings are kept for a year, so 90 days is always complete."],
  ])}`,
  });
}
