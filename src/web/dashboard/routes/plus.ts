/**
 * Dashboard 3.1 pages: Votes (/:guildId/votes and its bonus switch), Mod team
 * (/:guildId/modteam) and Settings search (/:guildId/settings/search, plus a
 * .json twin for live results). Every route goes through the guild guard
 * (signed in, Manage Server on that server, Thalor in it); the switch also
 * needs the CSRF token. Registered before the settings routes so
 * /settings/search is not read as a settings section.
 */
import type { Router } from "express";
import { memoryVoteStore, voteStore, votePerkConfig } from "../../../services/topggVotes";
import { votesDashboard, type VotesDashboard } from "../votesData";
import { memoryModTeam, modTeamDays, type ModTeamDashboard } from "../modTeamData";
import { searchSettings, settingsQuery } from "../settingsSearch";
import { renderVotes } from "../views/votes";
import { renderModTeam } from "../views/modTeam";
import { renderSettingsSearch } from "../views/settingsSearch";
import type { FormBody } from "../validation";
import { type GuildLocals, type RouteKit } from "./context";

/** Production wiring: the live vote store (Mongo). Tests pass deps.votes or get the in-memory default. */
export function liveVotesDashboard(economy: Parameters<typeof votesDashboard>[0]): VotesDashboard {
  return votesDashboard(economy, { get: (id) => voteStore().get(id) });
}

export function registerPlusRoutes(router: Router, k: RouteKit): void {
  const { deps, extras, send, logAudit, noticeParam, guildGet, guildPost, now } = k;
  const locals = (res: { locals: Record<string, unknown> }) => (res.locals.dash as GuildLocals).ctx;
  const votes: VotesDashboard = deps.votes ?? votesDashboard(extras.economy, memoryVoteStore());
  const modTeam: ModTeamDashboard = deps.modTeam ?? memoryModTeam();

  router.get("/:guildId/votes", ...guildGet, async (req, res, next) => {
    try {
      const ctx = locals(res);
      send(
        res,
        renderVotes(deps.site, ctx, {
          data: await votes.overview(ctx.guild.id, now()),
          perk: votePerkConfig(),
          noticeCode: noticeParam(req),
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.post("/:guildId/votes/bonus", ...guildPost, async (req, res, next) => {
    try {
      const ctx = locals(res);
      const enabled = String((req.body as FormBody)?.enabled ?? "") === "on";
      await votes.setBonus(ctx.guild.id, enabled);
      await logAudit(
        ctx,
        "votes.bonus",
        null,
        enabled ? "turned the top.gg vote bonus on" : "turned the top.gg vote bonus off",
      );
      res.redirect(
        303,
        `/dashboard/${ctx.guild.id}/votes?notice=${enabled ? "vote-bonus-on" : "vote-bonus-off"}`,
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/:guildId/modteam", ...guildGet, async (req, res, next) => {
    try {
      const ctx = locals(res);
      send(
        res,
        renderModTeam(deps.site, ctx, {
          stats: await modTeam.stats(ctx.guild.id, modTeamDays(req.query.days), now()),
        }),
      );
    } catch (err) {
      next(err);
    }
  });

  router.get("/:guildId/settings/search", ...guildGet, (req, res) => {
    const ctx = locals(res);
    const q = settingsQuery(req.query.q);
    send(res, renderSettingsSearch(deps.site, ctx, { q, hits: searchSettings(q, ctx.guild.id) }));
  });

  // Live results for dashboard-plus.js. Same guard as the page; JSON, never cached.
  router.get("/:guildId/settings/search.json", ...guildGet, (req, res) => {
    const ctx = locals(res);
    const q = settingsQuery(req.query.q);
    res
      .status(200)
      .type("application/json")
      .send(JSON.stringify({ q, hits: searchSettings(q, ctx.guild.id) }));
  });
}
