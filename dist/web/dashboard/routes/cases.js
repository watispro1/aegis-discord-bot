"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerCaseRoutes = registerCaseRoutes;
const audit_1 = require("../audit");
const validation_1 = require("../validation");
const views_1 = require("../views");
const context_1 = require("./context");
const casesCsv_1 = require("../casesCsv");
const premium_1 = require("../../../config/premium");
const cases_1 = require("../views/cases");
/** Dashboard changes read for the overview: five are shown, the rest only feed "invite staff". */
const OVERVIEW_AUDIT_READ = 25;
function registerCaseRoutes(router, k) {
    const { deps, audit, send, fail, missingPermission, actorOf, logAudit, noticeParam, guildGet, guildPost, exportLimit } = k;
    /* Guild pages */
    router.get("/:guildId", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const id = ctx.guild.id;
            // The extra panels are best-effort: a failure in one never blocks the overview.
            const soft = (p) => p.catch(() => null);
            const [data, extras, snapshot, panels, recent, native] = await Promise.all([
                deps.data.overview(id),
                soft(k.modules.overviewExtras(id)),
                soft(deps.data.loadSettings(id)),
                soft(deps.data.listRolePanels(id)),
                soft(audit.list(id, { page: 1, perPage: OVERVIEW_AUDIT_READ })),
                deps.discordAutomod ? soft(deps.discordAutomod.card(id)) : Promise.resolve(undefined),
            ]);
            send(res, (0, views_1.renderOverview)(deps.site, ctx, data, {
                extras, snapshot, rolePanels: panels?.length ?? 0,
                hidden: deps.bot.hiddenChannelIds(id),
                missingBotPermissions: deps.bot.botMissingPermissions?.(id) ?? [],
                pingMs: deps.bot.pingMs?.() ?? null,
                audit: recent ? recent.items : null,
                canDismissOnboarding: typeof deps.data.dismissOnboarding === "function",
                noticeCode: noticeParam(req),
                nativeAutomod: native === undefined ? undefined : native && { botCanManage: native.botCanManage, active: native.active, ruleCount: native.ruleCount },
            }));
        }
        catch (err) {
            next(err);
        }
    });
    // Hides the overview's "Get started" card for this server (CSRF + Manage Server via guildPost).
    router.post("/:guildId/onboarding/dismiss", ...guildPost, async (_req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            if (!deps.data.dismissOnboarding)
                return res.redirect(303, `/dashboard/${ctx.guild.id}`);
            await deps.data.dismissOnboarding(ctx.guild.id);
            await logAudit(ctx, "onboarding.dismiss", null, "Hid the Get started checklist");
            res.redirect(303, `/dashboard/${ctx.guild.id}?notice=onboarding-dismissed`);
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/cases", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const filter = (0, validation_1.parseCaseFilter)(req.query);
            const per = filter.per ?? context_1.CASES_PER_PAGE;
            const result = await deps.data.listCases(ctx.guild.id, filter, per);
            send(res, (0, views_1.renderCases)(deps.site, ctx, filter, result, per));
        }
        catch (err) {
            next(err);
        }
    });
    // Registered before /cases/:caseId so "export.csv" is never read as a case ID.
    router.get("/:guildId/cases/export.csv", exportLimit, ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const filter = { ...(0, validation_1.parseCaseFilter)(req.query), page: 1 };
            const result = await deps.data.listCases(ctx.guild.id, filter, (0, premium_1.limitValue)("caseExport", ctx.premium === true));
            const day = new Date().toISOString().slice(0, 10);
            const shown = (0, cases_1.casesQuery)({ ...filter, per: undefined }, 1).slice(1).replace(/&/g, ", ");
            await logAudit(ctx, "cases.export", null, `${result.items.length} of ${result.total} record(s)${shown ? `, filter ${shown}` : ""}`);
            res.status(200)
                .type("text/csv; charset=utf-8")
                .setHeader("Content-Disposition", `attachment; filename="aegis-cases-${ctx.guild.id}-${day}.csv"`)
                .setHeader("Cache-Control", "private, no-store")
                .send((0, casesCsv_1.casesToCsv)(result.items));
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/cases/:caseId", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const record = await deps.data.getCase(ctx.guild.id, String(req.params.caseId));
            if (!record)
                return fail(res, 404, "Case not found", "No case or warning with that ID exists in this server.", ctx.viewer);
            send(res, (0, views_1.renderCase)(deps.site, ctx, record, { noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/cases/:caseId/reason", ...guildPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const caseId = String(req.params.caseId);
            const record = await deps.data.getCase(ctx.guild.id, caseId);
            if (!record)
                return fail(res, 404, "Case not found", "No case or warning with that ID exists in this server.", ctx.viewer);
            const parsed = (0, validation_1.parseCaseReason)(req.body);
            if (!parsed.ok) {
                return send(res, (0, views_1.renderCase)(deps.site, ctx, record, { reasonError: parsed.errors.reason, reasonValue: String(req.body.reason ?? "") }), 400);
            }
            const edited = await deps.data.editCaseReason(ctx.guild.id, caseId, parsed.value, actorOf(ctx));
            if (edited)
                await logAudit(ctx, "case.reason", caseId, (0, audit_1.describeChanges)({ reason: record.reason }, { reason: parsed.value }));
            res.redirect(303, `/dashboard/${ctx.guild.id}/cases/${encodeURIComponent(caseId)}?notice=reason`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/cases/:caseId/revoke", ...guildPost, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const caseId = String(req.params.caseId);
            const caseUrl = `/dashboard/${ctx.guild.id}/cases/${encodeURIComponent(caseId)}`;
            const record = await deps.data.getCase(ctx.guild.id, caseId);
            if (!record)
                return fail(res, 404, "Case not found", "No case or warning with that ID exists in this server.", ctx.viewer);
            const wantsUnban = (0, validation_1.parseRevoke)(req.body).unban && record.kind === "case" && record.action === "ban";
            // Unbanning is checked before anything changes, so a refusal leaves the case as it was.
            if (wantsUnban) {
                const missing = await missingPermission(ctx, "BanMembers");
                if (missing)
                    return fail(res, 403, "Missing permission", `Unbanning needs ${missing} in this server, the same as /unban. Nothing was changed.`, ctx.viewer);
            }
            const ok = await deps.data.revokeCase(ctx.guild.id, caseId, actorOf(ctx));
            if (!ok)
                return res.redirect(303, `${caseUrl}?notice=already-revoked`);
            if (!wantsUnban) {
                await logAudit(ctx, "case.revoke", caseId, `${record.action} for member ${record.userId}`);
                return res.redirect(303, `${caseUrl}?notice=revoked`);
            }
            const outcome = await deps.data.unbanCaseMember(ctx.guild.id, record, actorOf(ctx));
            await logAudit(ctx, "case.revoke+unban", caseId, `ban for member ${record.userId}; unban: ${outcome}`);
            const code = outcome === "done" ? "revoked-unbanned" : outcome === "not-banned" ? "revoked-not-banned" : "revoked-unban-failed";
            res.redirect(303, `${caseUrl}?notice=${code}`);
        }
        catch (err) {
            next(err);
        }
    });
}
