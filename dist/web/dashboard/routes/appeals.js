"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAppealRoutes = registerAppealRoutes;
const validation_1 = require("../validation");
const views_1 = require("../views");
const context_1 = require("./context");
function registerAppealRoutes(router, k) {
    const { deps, send, fail, missingPermission, requirePermission, actorOf, logAudit, noticeParam, guildGet, guildPost } = k;
    /* Appeals */
    router.get("/:guildId/appeals", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const filter = (0, validation_1.parseAppealFilter)(req.query);
            const [result, missing] = await Promise.all([
                deps.data.listAppeals(ctx.guild.id, filter.status, filter.page, context_1.APPEALS_PER_PAGE),
                missingPermission(ctx, "BanMembers"),
            ]);
            send(res, (0, views_1.renderAppeals)(deps.site, ctx, filter, result, context_1.APPEALS_PER_PAGE, { missingPermission: missing, noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/appeals/:code", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const appeal = await deps.data.getAppeal(ctx.guild.id, String(req.params.code));
            if (!appeal)
                return fail(res, 404, "Appeal not found", "No appeal with that code exists in this server.", ctx.viewer);
            const missing = await missingPermission(ctx, "BanMembers");
            send(res, (0, views_1.renderAppeal)(deps.site, ctx, appeal, { missingPermission: missing, noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/appeals/:code/review", ...guildPost, requirePermission("BanMembers"), async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const appeal = await deps.data.getAppeal(ctx.guild.id, String(req.params.code));
            if (!appeal)
                return fail(res, 404, "Appeal not found", "No appeal with that code exists in this server.", ctx.viewer);
            const url = `/dashboard/${ctx.guild.id}/appeals/${encodeURIComponent(appeal.code)}`;
            const body = (req.body ?? {});
            const parsed = (0, validation_1.parseAppealReview)(body);
            if (!parsed.ok) {
                return send(res, (0, views_1.renderAppeal)(deps.site, ctx, appeal, { errors: parsed.errors, noteValue: typeof body.note === "string" ? body.note : "" }), 400);
            }
            const outcome = await deps.data.reviewAppeal(ctx.guild.id, appeal.code, parsed.value.decision, parsed.value.note, actorOf(ctx));
            if (!outcome.ok) {
                if (outcome.reason === "not_found")
                    return fail(res, 404, "Appeal not found", "No appeal with that code exists in this server.", ctx.viewer);
                return res.redirect(303, `${url}?notice=appeal-reviewed`);
            }
            await logAudit(ctx, `appeal.${parsed.value.decision}`, appeal.code, `member ${appeal.userId}${outcome.unban ? `; unban: ${outcome.unban}` : ""}${parsed.value.note ? `; note: ${parsed.value.note}` : ""}`);
            const code = parsed.value.decision === "denied" ? "appeal-denied" : outcome.unban === "failed" ? "appeal-approved-unban-failed" : "appeal-approved";
            res.redirect(303, `${url}?notice=${code}`);
        }
        catch (err) {
            next(err);
        }
    });
}
