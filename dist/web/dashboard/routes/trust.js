"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerTrustRoutes = registerTrustRoutes;
const extrasValidation_1 = require("../extrasValidation");
const form_1 = require("../views/form");
const trust_1 = require("../views/trust");
const trustMembers_1 = require("../views/trustMembers");
const logger_1 = require("../../../utils/logger");
function registerTrustRoutes(router, k) {
    const { deps, extras, send, logAudit, noticeParam, validationContext, rolesFor, guildGet, guildPost } = k;
    const locals = (res) => res.locals.dash.ctx;
    router.get("/:guildId/trust", ...guildGet, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const query = (0, trustMembers_1.parseTrustMemberQuery)(req.query);
            const [overview, page] = await Promise.all([
                extras.trust.overview(ctx.guild.id),
                extras.trust.members(ctx.guild.id, query).catch((err) => {
                    logger_1.logger.warn(`Dashboard: trust member list failed for guild ${ctx.guild.id}:`, err);
                    return null;
                }),
            ]);
            send(res, (0, trust_1.renderTrust)(deps.site, ctx, { overview, roles: rolesFor(ctx), noticeCode: noticeParam(req), members: { query, page } }));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/trust/settings", ...guildPost, async (req, res, next) => {
        try {
            const ctx = locals(res);
            const body = (req.body ?? {});
            const overview = await extras.trust.overview(ctx.guild.id);
            const parsed = (0, extrasValidation_1.parseTrustSettings)(body, validationContext(ctx), overview.config);
            if (!parsed.ok) {
                return send(res, (0, trust_1.renderTrust)(deps.site, ctx, { overview, roles: rolesFor(ctx), noticeCode: null, state: { values: { ...(0, trust_1.trustValues)(overview.config), ...(0, form_1.submittedValues)(body) }, errors: parsed.errors } }), 400);
            }
            await extras.trust.saveConfig(ctx.guild.id, parsed.value);
            const c = parsed.value;
            await logAudit(ctx, "trust.settings", null, `integrations ${c.enabled ? "on" : "off"}, ${c.preset}, threshold ${c.lowThreshold}, links ${c.linkFilterLowTrustOnly ? "low-trust only" : "everyone"}, incident gate ${c.incidentGate ? "on" : "off"}, role ${c.lowTrustRoleId ?? "none"}`);
            res.redirect(303, `/dashboard/${ctx.guild.id}/trust?notice=trust-saved`);
        }
        catch (err) {
            next(err);
        }
    });
}
