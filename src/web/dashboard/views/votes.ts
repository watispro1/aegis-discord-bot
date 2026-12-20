/** Votes page (/:guildId/votes): top.gg vote bonuses claimed here, a streak leaderboard and the server's vote bonus switch. No inline styles or scripts. */
import { escapeHtml as esc, type SiteConfig } from "../../pages";
import type { VotesOverview } from "../votesData";
import { VOTES_DAYS } from "../votesData";
import { type GuildContext, emptyState, notice, person, relTimeOr } from "./layout";
import { actionButton, modulePage } from "./parts";
import { barChart } from "./charts";
import { helpPanel, pill, summaryStrip } from "./moduleKit";

export function renderVotes(
  cfg: SiteConfig,
  ctx: GuildContext,
  o: {
    data: VotesOverview;
    perk: { coins: number; weekendMultiplier: number };
    noticeCode: string | null;
  },
): string {
  const base = `/dashboard/${esc(ctx.guild.id)}`;
  const d = o.data;
  const cur = esc(d.currencyName);
  const status = !d.economyEnabled
    ? { label: "Economy off", tone: "off" as const, hint: "Bonuses need the economy on" }
    : d.bonusEnabled
      ? { label: "On", tone: "ok" as const, hint: "Members can claim with /vote" }
      : { label: "Off", tone: "off" as const, hint: "Claims are closed here" };
  const stats = summaryStrip(
    [
      { label: "Vote bonus", value: "", html: pill(status.label, status.tone), hint: status.hint },
      {
        label: `Claims, ${VOTES_DAYS} days`,
        value: d.claims,
        hint: d.truncated ? "At least this many" : undefined,
      },
      { label: "Voters", value: d.voters },
      { label: "Live streaks", value: d.activeStreaks, hint: "Voted within the last 36 hours" },
      {
        label: `${d.currencyName.charAt(0).toUpperCase()}${d.currencyName.slice(1)} paid`,
        value: d.coins,
      },
    ],
    "Votes summary",
  );

  const board = d.leaderboard.length
    ? `<div class="table-wrap"><table class="case-table" id="votes-table">
      <caption class="visually-hidden">Voters who claimed a bonus here in the last ${VOTES_DAYS} days, by streak</caption>
      <thead><tr><th scope="col">#</th><th scope="col">Member</th><th scope="col" class="num">Streak</th><th scope="col" class="num">Best</th><th scope="col" class="num">Votes</th><th scope="col" class="num">Claims here</th><th scope="col">Last vote</th></tr></thead>
      <tbody>${d.leaderboard.map((r, i) => `<tr><td data-label="Rank">${i + 1}</td><td data-label="Member">${person(ctx, r.userId)}</td><td class="num" data-label="Streak">${r.streak > 0 ? `${r.streak.toLocaleString("en-US")}` : `<span class="faint">0</span>`}</td><td class="num" data-label="Best">${r.bestStreak.toLocaleString("en-US")}</td><td class="num" data-label="Votes">${r.votes.toLocaleString("en-US")}</td><td class="num" data-label="Claims here">${r.claims.toLocaleString("en-US")} <span class="faint">(${r.coins.toLocaleString("en-US")} ${cur})</span></td><td data-label="Last vote">${relTimeOr(r.lastVoteAt)}</td></tr>`).join("")}</tbody>
    </table></div>`
    : emptyState(
        "No vote claims yet.",
        `When members vote for Thalor on top.gg and claim the bonus with <code class="inline">/vote</code> here, they show up on this board.`,
        undefined,
        { icon: "★" },
      );

  const perkLine =
    o.perk.coins > 0
      ? `Each vote is worth <strong>${o.perk.coins.toLocaleString("en-US")} ${cur}</strong>${o.perk.weekendMultiplier > 1 ? `, ×${o.perk.weekendMultiplier} on top.gg's weekend` : ""}, plus a streak bonus for voting in a row.`
      : "The vote bonus is set to 0 coins for the whole bot, so votes are counted but pay nothing.";

  const toggle = actionButton(
    `${base}/votes/bonus`,
    ctx.viewer.csrf,
    d.bonusEnabled ? "Turn the vote bonus off" : "Turn the vote bonus on",
    {
      ghost: false,
      danger: d.bonusEnabled,
      fields: { enabled: d.bonusEnabled ? "off" : "on" },
      ...(d.bonusEnabled
        ? {
            confirm:
              "Turn the vote bonus off here? Members can still vote, but can't claim the coins in this server until you turn it back on.",
          }
        : {}),
    },
  );

  return modulePage(cfg, ctx, {
    active: "votes",
    title: "Votes",
    lead: "top.gg votes for Thalor from this server's members: bonuses claimed, who keeps a streak going, and whether the bonus is paid here.",
    path: `${base}/votes`,
    body: `${notice(o.noticeCode)}${stats}
  <section class="panel-card" aria-labelledby="votes-switch-h"><h2 id="votes-switch-h">Vote bonus is ${d.bonusEnabled ? "on" : "off"} here</h2>
    <p class="faint">${perkLine}</p>
    ${d.economyEnabled ? "" : `<p class="faint">The economy is off, so nobody can claim a bonus here either way. <a class="text-link" href="${base}/economy">Economy settings</a></p>`}
    ${toggle}
  </section>
  <section class="panel-card" aria-labelledby="votes-chart-h"><h2 id="votes-chart-h">Claims per day</h2>
    ${barChart(d.perDay, d.days, `Vote bonuses claimed per day, last ${VOTES_DAYS} days`)}
  </section>
  <section class="panel-card" aria-labelledby="votes-lb-h"><h2 id="votes-lb-h">Streak leaderboard</h2>
    <p class="faint">Members who claimed a bonus here in the last ${VOTES_DAYS} days. Streaks count votes in a row on top.gg (any server), so a streak ends if someone misses a day.</p>
    ${board}
  </section>
  ${helpPanel("How votes work", [
    [
      "Voting",
      'Members vote for Thalor on top.gg every 12 hours. <code class="inline">/vote</code> shows the link and their streak.',
    ],
    [
      "Claiming",
      'Each vote\'s bonus is claimed once, in one server whose economy is on, with <code class="inline">/vote</code>. It shows here as a "vote" transaction.',
    ],
    [
      "Streaks",
      "A vote within 24 hours of being able to vote again continues the streak and adds up to +50% to the bonus.",
    ],
    ["Turning it off", "Members can still vote; they just claim the coins in another server."],
  ])}`,
  });
}
