"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerModmailRoutes = registerModmailRoutes;
const modmailValidation_1 = require("../modmailValidation");
const form_1 = require("../views/form");
const modmail_1 = require("../views/modmail");
const premium_1 = require("../../../config/premium");
function registerModmailRoutes(router, k) {
    const { deps, extras, send, fail, logAudit, noticeParam, validationContext, rolesFor, guildGet, guildPost, embedPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    const channelsFor = (id) => deps.bot.textChannels(id);
    router.get("/:guildId/modmail", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            send(res, (0, modmail_1.renderModmail)(deps.site, ctx, { overview: await extras.modmail.overview(ctx.guild.id), channels: channelsFor(ctx.guild.id), roles: rolesFor(ctx), noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.get("/:guildId/modmail/:ticketId", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const id = String(req.params.ticketId ?? "");
            const t = /^[0-9a-f]{24}$/i.test(id) ? await extras.modmail.transcript(ctx.guild.id, id) : null;
            if (!t)
                return fail(res, 404, "Transcript not found", `It may have been deleted (transcripts are kept for ${(0, premium_1.limitValue)("modmailTranscriptDays", ctx.premium === true)} days after closing), or the link is wrong.`, ctx.viewer);
            send(res, (0, modmail_1.renderTranscript)(deps.site, ctx, t));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/modmail/settings", ...embedPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const overview = await extras.modmail.overview(ctx.guild.id);
            const parsed = (0, modmailValidation_1.parseModmailSettings)(body, validationContext(ctx), overview.config, ctx.guild.id);
            if (!parsed.ok) {
                return send(res, (0, modmail_1.renderModmail)(deps.site, ctx, { overview, channels: channelsFor(ctx.guild.id), roles: rolesFor(ctx), noticeCode: null, state: { values: { ...(0, modmail_1.modmailValues)(overview.config), ...(0, form_1.submittedValues)(body) }, errors: parsed.errors } }), 400);
            }
            await extras.modmail.saveConfig(ctx.guild.id, parsed.value);
            const c = parsed.value;
            await logAudit(ctx, "modmail.settings", null, `${c.enabled ? "on" : "off"}, channel ${c.channelId ?? "none"}, staff role ${c.staffRoleId ?? "none"}, ping ${c.pingStaff ? "on" : "off"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/modmail?notice=modmail-saved`);
        }
        catch (err) {
            next(err);
        }
    });
    for (const action of ["block", "unblock"]) {
        router.post(`/:guildId/modmail/${action}`, ...guildPost, async (req, res, next) => {
            try {
                const ctx = locals(res);
                const overview = await extras.modmail.overview(ctx.guild.id);
                const parsed = (0, modmailValidation_1.parseModmailBlock)((req.body ?? {}), overview.config, action === "block");
                if (!parsed.ok)
                    return fail(res, 400, "Not a user ID", `${Object.values(parsed.errors)[0] ?? "Enter a Discord user ID."} Nothing was changed.`, ctx.viewer);
                if (action === "block" && parsed.value.userId === ctx.viewer.userId)
                    return fail(res, 400, "Can't block yourself", "Pick someone else. Nothing was changed.", ctx.viewer);
                await extras.modmail.saveConfig(ctx.guild.id, parsed.value.config);
                await logAudit(ctx, `modmail.${action}`, parsed.value.userId, `${action}ed ${parsed.value.userId}`);
                res.redirect(303, `/dashboard/${ctx.guild.id}/modmail?notice=modmail-${action}ed`);
            }
            catch (err) {
                next(err);
            }
        });
    }
}
