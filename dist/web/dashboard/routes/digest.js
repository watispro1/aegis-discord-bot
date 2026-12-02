"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerDigestRoutes = registerDigestRoutes;
const modmailValidation_1 = require("../modmailValidation");
const form_1 = require("../views/form");
const digest_1 = require("../views/digest");
function registerDigestRoutes(router, k) {
    const { deps, extras, send, logAudit, noticeParam, validationContext, guildGet, guildPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    router.get("/:guildId/digest", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const [config, preview] = await Promise.all([extras.digest.config(ctx.guild.id), extras.digest.preview(ctx.guild.id).catch(() => null)]);
            send(res, (0, digest_1.renderDigest)(deps.site, ctx, { config, preview, channels: deps.bot.textChannels(ctx.guild.id), noticeCode: noticeParam(req) }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/digest/settings", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const config = await extras.digest.config(ctx.guild.id);
            const parsed = (0, modmailValidation_1.parseDigestSettings)(body, validationContext(ctx), config);
            if (!parsed.ok) {
                return send(res, (0, digest_1.renderDigest)(deps.site, ctx, { config, preview: null, channels: deps.bot.textChannels(ctx.guild.id), noticeCode: null, state: { values: { ...(0, digest_1.digestValues)(config), ...(0, form_1.submittedValues)(body) }, errors: parsed.errors } }), 400);
            }
            const c = parsed.value;
            await extras.digest.saveConfig(ctx.guild.id, c);
            await logAudit(ctx, "digest.settings", null, `${c.enabled ? "on" : "off"}, day ${c.day}, hour ${c.hour}, ${c.timezone}, channel ${c.channelId ?? "mod log"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/digest?notice=digest-saved`);
        }
        catch (err) {
            next(err);
        }
    });
}
