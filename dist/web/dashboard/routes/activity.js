"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerActivityRoutes = registerActivityRoutes;
const views_1 = require("../views");
const context_1 = require("./context");
function registerActivityRoutes(router, k) {
    const { deps, audit, send, guildGet } = k;
    /* Activity */
    router.get("/:guildId/activity", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const raw = Number(typeof req.query.page === "string" ? req.query.page : "");
            const page = Number.isInteger(raw) && raw >= 1 && raw <= 10_000 ? raw : 1;
            const result = await audit.list(ctx.guild.id, { page, perPage: context_1.AUDIT_PER_PAGE });
            send(res, (0, views_1.renderActivity)(deps.site, ctx, page, result, context_1.AUDIT_PER_PAGE));
        }
        catch (err) {
            next(err);
        }
    });
}
