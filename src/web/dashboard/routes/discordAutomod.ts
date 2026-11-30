/**
 * POST /:guildId/settings/automod/discord/(setup|sync|remove): the Discord
 * AutoMod card's buttons. Same guards as every dashboard write (rate limit,
 * session, CSRF, live Manage Server check), plus the service's own one-run-
 * per-server cooldown. Each press is recorded in the dashboard's activity log.
 */
import type { Router } from "express";
import { renderSettings, settingsValues } from "../views";
import type { FormBody } from "../validation";
import { outcomeLines } from "../discordAutomod";
import type { NativeOp } from "../../../services/discordAutomod/service";
import type { GuildLocals, RouteKit } from "./context";

const OPS: ReadonlySet<string> = new Set(["setup", "sync", "remove"]);

export function registerDiscordAutomodRoutes(router: Router, k: RouteKit): void {
  const { deps, send, fail, logAudit, rolesFor, guildPost } = k;

  router.post("/:guildId/settings/automod/discord/:op", ...guildPost, async (req, res, next) => {
    try {
      const { ctx } = res.locals.dash as GuildLocals;
      const op = String(req.params.op);
      const native = deps.discordAutomod;
      if (!OPS.has(op) || !native) return fail(res, 404, "Not found", "That action doesn't exist.", ctx.viewer);
      const body = (req.body ?? {}) as FormBody;
      const snapshot = await deps.data.loadSettings(ctx.guild.id);
      const page = (status: number, result: { ok: boolean; lines: string[] }, card: Awaited<ReturnType<typeof native.card>>) => send(res, renderSettings(
        deps.site, ctx, "automod", snapshot,
        { values: settingsValues("automod", snapshot), errors: {} },
        deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), null, deps.bot.hiddenChannelIds(ctx.guild.id),
        null, null, null, card ? { ...card, result } : null,
      ), status);

      if (op === "remove" && body.confirm !== "yes") {
        return page(400, { ok: false, lines: ["Nothing was removed. Tick the box to confirm, then press Remove again."] }, await native.card(ctx.guild.id));
      }
      const outcome = await native.run(ctx.guild.id, op as NativeOp, { id: ctx.viewer.userId, name: ctx.viewer.username });
      if (outcome.result) {
        const r = outcome.result;
        await logAudit(ctx, `settings.automod.discord.${op}`, null, `created ${r.created}, updated ${r.updated}, removed ${r.deleted}, unchanged ${r.unchanged}${outcome.ok ? "" : `; stopped: ${outcome.message ?? ""}`}`);
      }
      const status = outcome.ok ? 200 : outcome.refused === "busy" ? 429 : outcome.refused === "missing_permission" ? 403 : outcome.result ? 502 : 400;
      return page(status, { ok: outcome.ok, lines: outcomeLines(outcome, op as NativeOp) }, await native.card(ctx.guild.id));
    } catch (err) {
      next(err);
    }
  });
}
