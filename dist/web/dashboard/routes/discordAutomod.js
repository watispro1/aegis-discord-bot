"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerDiscordAutomodRoutes = registerDiscordAutomodRoutes;
const views_1 = require("../views");
const discordAutomod_1 = require("../discordAutomod");
const OPS = new Set(["setup", "sync", "remove"]);
function registerDiscordAutomodRoutes(router, k) {
    const { deps, send, fail, logAudit, rolesFor, guildPost } = k;
    router.post("/:guildId/settings/automod/discord/:op", ...guildPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const op = String(req.params.op);
            const native = deps.discordAutomod;
            if (!OPS.has(op) || !native)
                return fail(res, 404, "Not found", "That action doesn't exist.", ctx.viewer);
            const body = (req.body ?? {});
            const snapshot = await deps.data.loadSettings(ctx.guild.id);
            const page = (status, result, card) => send(res, (0, views_1.renderSettings)(deps.site, ctx, "automod", snapshot, { values: (0, views_1.settingsValues)("automod", snapshot), errors: {} }, deps.bot.textChannels(ctx.guild.id), rolesFor(ctx), null, deps.bot.hiddenChannelIds(ctx.guild.id), null, null, null, card ? { ...card, result } : null), status);
            if (op === "remove" && body.confirm !== "yes") {
                return page(400, { ok: false, lines: ["Nothing was removed. Tick the box to confirm, then press Remove again."] }, await native.card(ctx.guild.id));
            }
            const outcome = await native.run(ctx.guild.id, op, { id: ctx.viewer.userId, name: ctx.viewer.username });
            if (outcome.result) {
                const r = outcome.result;
                await logAudit(ctx, `settings.automod.discord.${op}`, null, `created ${r.created}, updated ${r.updated}, removed ${r.deleted}, unchanged ${r.unchanged}${outcome.ok ? "" : `; stopped: ${outcome.message ?? ""}`}`);
            }
            const status = outcome.ok ? 200 : outcome.refused === "busy" ? 429 : outcome.refused === "missing_permission" ? 403 : outcome.result ? 502 : 400;
            return page(status, { ok: outcome.ok, lines: (0, discordAutomod_1.outcomeLines)(outcome, op) }, await native.card(ctx.guild.id));
        }
        catch (err) {
            next(err);
        }
    });
}
