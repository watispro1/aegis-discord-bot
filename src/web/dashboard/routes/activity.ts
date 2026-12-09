/** Dashboard change log: /:guildId/activity. */
import type { Router } from "express";
import { renderActivity } from "../views";
import { AUDIT_PER_PAGE, type RouteKit, type GuildLocals } from "./context";
import { ACTIVITY_EXPORT_MAX, activityToCsv } from "../activityCsv";
import { parseAuditFilter } from "../audit";

export function registerActivityRoutes(router: Router, k: RouteKit): void {
  const { deps, audit, send, guildGet, exportLimit, logAudit } = k;

  /* Activity */

  router.get("/:guildId/activity", ...guildGet, async (req, res, next) => {
    try {
      const { ctx } = res.locals.dash as GuildLocals;
      const raw = Number(typeof req.query.page === "string" ? req.query.page : "");
      const page = Number.isInteger(raw) && raw >= 1 && raw <= 10_000 ? raw : 1;
      const filter = parseAuditFilter(req.query as Record<string, unknown>);
      const result = await audit.list(ctx.guild.id, { page, perPage: AUDIT_PER_PAGE, ...filter });
      send(res, renderActivity(deps.site, ctx, page, result, AUDIT_PER_PAGE, filter));
    } catch (err) {
      next(err);
    }
  });

  // The newest changes as CSV, for keeping or sharing outside the dashboard.
  router.get("/:guildId/activity/export.csv", exportLimit, ...guildGet, async (req, res, next) => {
    try {
      const { ctx } = res.locals.dash as GuildLocals;
      const filter = parseAuditFilter(req.query as Record<string, unknown>);
      const result = await audit.list(ctx.guild.id, { page: 1, perPage: ACTIVITY_EXPORT_MAX, ...filter });
      const day = new Date().toISOString().slice(0, 10);
      const shown = [filter.kind ? `kind ${filter.kind}` : "", filter.userId ? `user ${filter.userId}` : ""].filter(Boolean).join(", ");
      await logAudit(ctx, "activity.export", null, `${result.items.length} of ${result.total} change(s)${shown ? `, filter ${shown}` : ""}`);
      res.status(200)
        .type("text/csv; charset=utf-8")
        .setHeader("Content-Disposition", `attachment; filename="aegis-activity-${ctx.guild.id}-${day}.csv"`)
        .setHeader("Cache-Control", "private, no-store")
        .send(activityToCsv(result.items));
    } catch (err) {
      next(err);
    }
  });
}
