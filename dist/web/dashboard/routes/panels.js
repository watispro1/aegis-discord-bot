"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerPanelRoutes = registerPanelRoutes;
const logger_1 = require("../../../utils/logger");
const validation_1 = require("../validation");
const views_1 = require("../views");
function registerPanelRoutes(router, k) {
    const { deps, send, fail, missingPermission, requirePermission, actorOf, logAudit, noticeParam, validationContext, rolesFor, guildGet, guildPost } = k;
    /* Panels */
    async function panelsPage(ctx, noticeCode, state) {
        const [rolePanels, snapshot, ticketsMissing, rolesMissing] = await Promise.all([
            deps.data.listRolePanels(ctx.guild.id),
            deps.data.loadSettings(ctx.guild.id),
            missingPermission(ctx, "ManageChannels"),
            missingPermission(ctx, "ManageRoles"),
        ]);
        return (0, views_1.renderPanels)(deps.site, ctx, {
            channels: deps.bot.textChannels(ctx.guild.id),
            hiddenChannelIds: deps.bot.hiddenChannelIds(ctx.guild.id),
            roles: rolesFor(ctx),
            rolePanels,
            verificationSetUp: snapshot.verification !== null,
            state,
            noticeCode,
            missing: { tickets: ticketsMissing, roles: rolesMissing },
        });
    }
    const panelNotice = (result, okCode) => result === "posted" ? okCode : result === "channel-missing" ? "panel-channel-missing" : result === "not-found" ? "panel-not-found" : "panel-failed";
    router.get("/:guildId/panels", ...guildGet, async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            send(res, await panelsPage(ctx, noticeParam(req)));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/panels/tickets", ...guildPost, requirePermission("ManageChannels"), async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const body = (req.body ?? {});
            const parsed = (0, validation_1.parseTicketPanel)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await panelsPage(ctx, null, { form: "ticket", values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            const result = await deps.data.postTicketPanel(ctx.guild.id, parsed.value, actorOf(ctx));
            if (result === "posted")
                await logAudit(ctx, "panel.ticket", parsed.value.channelId, `in channel ${parsed.value.channelId}${parsed.value.staffRoleId ? `, staff role ${parsed.value.staffRoleId}` : ""}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/panels?notice=${panelNotice(result, "panel-posted")}#tickets`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/panels/verification", ...guildPost, requirePermission("ManageRoles"), async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const body = (req.body ?? {});
            const parsed = (0, validation_1.parseVerificationPanel)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await panelsPage(ctx, null, { form: "verification", values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            const result = await deps.data.setupVerificationPanel(ctx.guild.id, parsed.value, actorOf(ctx));
            if (result === "posted") {
                await logAudit(ctx, "panel.verification", parsed.value.channelId, `in channel ${parsed.value.channelId}, role ${parsed.value.verifiedRoleId}, ${parsed.value.type}, auto-kick ${parsed.value.kickUnverifiedMinutes} min`);
                return res.redirect(303, `/dashboard/${ctx.guild.id}/settings/verification?notice=verification-posted`);
            }
            res.redirect(303, `/dashboard/${ctx.guild.id}/panels?notice=${panelNotice(result, "panel-posted")}#verification`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/panels/roles/:panelId", ...guildPost, requirePermission("ManageRoles"), async (req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const panelId = String(req.params.panelId);
            if (!/^panel-[\w-]{1,64}$/.test(panelId))
                return fail(res, 404, "Panel not found", "That role panel does not exist.", ctx.viewer);
            const vctx = validationContext(ctx);
            const parsed = (0, validation_1.parseRolePanelRepost)((req.body ?? {}), vctx);
            if (!parsed.ok) {
                const blank = typeof req.body?.channelId !== "string" || String(req.body.channelId).trim() === "";
                return res.redirect(303, `/dashboard/${ctx.guild.id}/panels?notice=${blank ? "panel-pick-channel" : "panel-channel-missing"}#roles`);
            }
            // Same rule as /rolepanel create: every role on the panel must be below the viewer's highest role.
            const panel = (await deps.data.listRolePanels(ctx.guild.id)).find(p => p.id === panelId);
            if (panel && (0, validation_1.rolePanelBlockedRole)(panel.roleIds ?? [], vctx)) {
                logger_1.logger.info(`Dashboard: role panel re-post refused (role above viewer) in guild ${ctx.guild.id} for user ${ctx.viewer.userId}`);
                return res.redirect(303, `/dashboard/${ctx.guild.id}/panels?notice=rolepanel-above-you#roles`);
            }
            const result = await deps.data.repostRolePanel(ctx.guild.id, panelId, parsed.value.channelId, actorOf(ctx));
            if (result === "posted")
                await logAudit(ctx, "panel.role", panelId, `to channel ${parsed.value.channelId}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/panels?notice=${panelNotice(result, "rolepanel-posted")}#roles`);
        }
        catch (err) {
            next(err);
        }
    });
}
