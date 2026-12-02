"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAutomationRoutes = registerAutomationRoutes;
const premium_1 = require("../../../services/premium");
const moduleValidation_1 = require("../moduleValidation");
const validation_1 = require("../validation");
const views_1 = require("../views");
const automation_1 = require("../views/automation");
function registerAutomationRoutes(router, k) {
    const { deps, modules, send, fail, actorOf, logAudit, noticeParam, validationContext, requirePermission, guildGet, guildPost, embedPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    /** Whether the Scheduled messages module is on (the Settings page switch); unreadable settings count as on. */
    const scheduledEnabled = async (guildId) => (await deps.data.loadSettings(guildId).catch(() => null))?.guild.modules?.scheduled !== false;
    const panelNotice = (r, ok) => (r === "posted" ? ok : r === "channel-missing" ? "panel-channel-missing" : "panel-failed");
    /* Autoresponders */
    async function arPage(ctx, noticeCode, state) {
        const [rows, snapshot] = await Promise.all([modules.listAutoResponders(ctx.guild.id), deps.data.loadSettings(ctx.guild.id)]);
        return (0, automation_1.renderAutoResponders)(deps.site, ctx, { rows, enabled: snapshot.guild.autorespondersEnabled !== false, noticeCode, state, max: await (0, premium_1.premiumLimit)(ctx.guild.id, "autoresponders") });
    }
    router.get("/:guildId/autoresponders", ...guildGet, async (req, res, next) => {
        try {
            send(res, await arPage(locals(res), noticeParam(req)));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/autoresponders", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const parsed = (0, moduleValidation_1.parseAutoResponder)(body);
            if (!parsed.ok)
                return send(res, await arPage(ctx, null, { values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            const result = await modules.addAutoResponder(ctx.guild.id, parsed.value, actorOf(ctx));
            if (!result.ok)
                return send(res, await arPage(ctx, null, { values: (0, views_1.submittedValues)(body), errors: { trigger: result.error } }), 400);
            await logAudit(ctx, "autoresponder.add", result.detail ?? null, `trigger "${parsed.value.trigger.slice(0, 60)}" (${parsed.value.matchType})`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/autoresponders?notice=ar-added`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/autoresponders/module", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const enabled = (0, validation_1.checkbox)((req.body ?? {}), "enabled");
            await modules.saveModuleConfig(ctx.guild.id, { autorespondersEnabled: enabled }, actorOf(ctx));
            await logAudit(ctx, "module.autoresponders", null, enabled ? "turned on" : "turned off");
            res.redirect(303, `/dashboard/${ctx.guild.id}/autoresponders?notice=${enabled ? "module-on" : "module-off"}`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/autoresponders/:id/:action", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.id);
            const action = String(req.params.action);
            if (!(0, moduleValidation_1.isResponderId)(id) || (action !== "toggle" && action !== "delete"))
                return fail(res, 404, "Not found", "That autoresponder does not exist.", ctx.viewer);
            if (action === "delete") {
                const ok = await modules.removeAutoResponder(ctx.guild.id, id);
                if (ok)
                    await logAudit(ctx, "autoresponder.remove", id, "deleted");
                return res.redirect(303, `/dashboard/${ctx.guild.id}/autoresponders?notice=${ok ? "ar-removed" : "ar-missing"}`);
            }
            const enabled = (0, validation_1.checkbox)((req.body ?? {}), "enabled");
            const ok = await modules.setAutoResponderEnabled(ctx.guild.id, id, enabled);
            if (ok)
                await logAudit(ctx, "autoresponder.toggle", id, enabled ? "turned on" : "turned off");
            res.redirect(303, `/dashboard/${ctx.guild.id}/autoresponders?notice=${ok ? (enabled ? "ar-on" : "ar-off") : "ar-missing"}`);
        }
        catch (err) {
            next(err);
        }
    });
    /* Scheduled messages */
    async function taskPage(ctx, noticeCode, state) {
        return (0, automation_1.renderAutomations)(deps.site, ctx, {
            rows: await modules.listAutomations(ctx.guild.id),
            channels: deps.bot.textChannels(ctx.guild.id),
            hidden: deps.bot.hiddenChannelIds(ctx.guild.id),
            noticeCode, state,
            moduleOff: !(await scheduledEnabled(ctx.guild.id)),
        });
    }
    router.get("/:guildId/automations", ...guildGet, async (req, res, next) => {
        try {
            send(res, await taskPage(locals(res), noticeParam(req)));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/automations", ...embedPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            if (!(await scheduledEnabled(ctx.guild.id)))
                return res.redirect(303, `/dashboard/${ctx.guild.id}/automations?notice=module-disabled`);
            const parsed = (0, moduleValidation_1.parseAutomation)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, await taskPage(ctx, null, { values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            const result = await modules.createAutomation(ctx.guild.id, parsed.value, actorOf(ctx));
            if (result === "posted") {
                await logAudit(ctx, "automation.create", parsed.value.channelId, `in channel ${parsed.value.channelId}, in ${Math.round(parsed.value.delayMs / 60_000)} min${parsed.value.intervalMs ? `, every ${Math.round(parsed.value.intervalMs / 60_000)} min` : ""}`);
            }
            res.redirect(303, `/dashboard/${ctx.guild.id}/automations?notice=${panelNotice(result, "task-created")}`);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/automations/:id/cancel", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.id);
            if (!(0, moduleValidation_1.isTaskId)(id))
                return fail(res, 404, "Not found", "That scheduled message does not exist.", ctx.viewer);
            const ok = await modules.cancelAutomation(ctx.guild.id, id);
            if (ok)
                await logAudit(ctx, "automation.cancel", id, "cancelled");
            res.redirect(303, `/dashboard/${ctx.guild.id}/automations?notice=${ok ? "task-cancelled" : "task-missing"}`);
        }
        catch (err) {
            next(err);
        }
    });
    /* Announcements (embed builder) */
    const announcePage = (ctx, noticeCode, state) => (0, automation_1.renderAnnounce)(deps.site, ctx, {
        channels: deps.bot.textChannels(ctx.guild.id), hidden: deps.bot.hiddenChannelIds(ctx.guild.id), noticeCode, state,
    });
    router.get("/:guildId/announce", ...guildGet, (req, res) => {
        send(res, announcePage(locals(res), noticeParam(req)));
    });
    // Same permission as /announce and /embed.
    router.post("/:guildId/announce", ...embedPost, requirePermission("ManageMessages"), async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const parsed = (0, moduleValidation_1.parseAnnouncement)(body, validationContext(ctx));
            if (!parsed.ok)
                return send(res, announcePage(ctx, null, { values: (0, views_1.submittedValues)(body), errors: parsed.errors }), 400);
            const result = await modules.postEmbed(ctx.guild.id, parsed.value.channelId, parsed.value.content, parsed.value.embed, actorOf(ctx));
            if (result === "posted")
                await logAudit(ctx, "announce.post", parsed.value.channelId, `embed "${(parsed.value.embed.title ?? "untitled").slice(0, 60)}" to channel ${parsed.value.channelId}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/announce?notice=${panelNotice(result, "announced")}`);
        }
        catch (err) {
            next(err);
        }
    });
}
