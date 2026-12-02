"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerPremiumRoutes = registerPremiumRoutes;
const logger_1 = require("../../../utils/logger");
const stripe_1 = require("../../../config/stripe");
const discordSku_1 = require("../../../config/discordSku");
const stripeApi_1 = require("../../../services/stripeApi");
const premiumState_1 = require("../../../services/premiumState");
const premium_1 = require("../../../services/premium");
const permissions_1 = require("../permissions");
const premium_2 = require("../views/premium");
const premiumAlpha_1 = require("../../../config/premiumAlpha");
function registerPremiumRoutes(router, k, p = {}) {
    const { deps, cfg, fail, send, noticeParam, pageLimit, postLimit, form, requireSession, requireCsrf, requireGuild, now } = k;
    const store = () => p.store ?? (0, premium_1.premiumStore)();
    const stripe = () => (p.stripe ?? stripe_1.readStripeConfig)();
    const discord = () => (p.discord ?? discordSku_1.discordPremiumOffer)();
    const alpha = () => (0, premiumAlpha_1.isPremiumAlpha)(p.stage ? p.stage() : premiumAlpha_1.PREMIUM_STAGE);
    /** Member, staff (delegates to requireGuild) or buyer; 404 when Premium is not offered. */
    const requirePremiumAccess = async (req, res, next) => {
        try {
            const authed = res.locals.dash;
            const guildId = String(req.params.guildId ?? "");
            if (!alpha() && !discord() && !stripe())
                return fail(res, 404, "Premium isn't offered", "Aegis Premium is coming soon on Discord. Everything stays free.", authed.viewer);
            if (!(0, permissions_1.isSnowflake)(guildId))
                return fail(res, 404, "Server not found", "That is not a server ID.", authed.viewer);
            const guild = deps.bot.guild(guildId);
            if (!guild)
                return fail(res, 404, "Aegis is not in that server", "Premium can only be bought for a server Aegis is in.", authed.viewer);
            if (await deps.bot.memberCanManage(guildId, authed.session.userId).catch(() => false))
                return requireGuild(req, res, next);
            const member = (authed.session.guilds ?? []).some(g => g.id === guildId);
            const buyer = member ? false : (await store().forGuild(guildId)).some(e => e.userId === authed.session.userId);
            if (!member && !buyer) {
                return fail(res, 403, "Not a member of that server", "Join the server first, then log out and back in so the dashboard sees it.", authed.viewer);
            }
            res.locals.premiumGuild = guild;
            next();
        }
        catch (err) {
            next(err);
        }
    };
    router.get("/:guildId/premium", pageLimit, requireSession, requirePremiumAccess, async (req, res, next) => {
        try {
            const authed = res.locals.dash;
            const guild = authed.ctx?.guild ?? res.locals.premiumGuild;
            const rows = await store().forGuild(guild.id);
            const at = new Date(now());
            const entitlement = (0, premiumState_1.primaryEntitlement)(rows, at);
            const premium = rows.some(r => (0, premiumState_1.entitlementActive)(r, at));
            send(res, (0, premium_2.renderPremiumPage)(deps.site, {
                guild,
                viewer: authed.viewer,
                ctx: authed.ctx ? { ...authed.ctx, premium } : undefined,
                premium,
                entitlement,
                discord: discord(),
                stripePortal: stripe() !== null,
                buyerName: entitlement?.userId ? deps.bot.userName(entitlement.userId) : null,
                noticeCode: noticeParam(req),
                supportUrl: deps.site.supportUrl,
            }));
        }
        catch (err) {
            next(err);
        }
    });
    // Web checkout is disabled: Premium is sold only through Discord. Checked before
    // anything else (session, CSRF, Stripe config), so no request can start a checkout.
    router.post("/:guildId/premium/checkout", postLimit, async (req, res, next) => {
        try {
            if (!(0, stripe_1.webCheckoutEnabled)()) {
                res.status(403).json({ error: "web_checkout_disabled" });
                return;
            }
            next();
        }
        catch (err) {
            next(err);
        }
    }, form, requireSession, requireCsrf, requirePremiumAccess, async (req, res, next) => {
        try {
            const authed = res.locals.dash;
            const guildId = (authed.ctx?.guild ?? res.locals.premiumGuild).id;
            const sc = stripe();
            if (!sc)
                return fail(res, 404, "Checkout unavailable", "Stripe is not configured.", authed.viewer);
            const rows = await store().forGuild(guildId);
            const existing = (0, premiumState_1.primaryEntitlement)(rows, new Date(now()));
            const session = await (0, stripeApi_1.createCheckoutSession)({
                secretKey: sc.secretKey,
                priceId: sc.priceId,
                guildId,
                userId: authed.session.userId,
                customerId: existing?.customerId,
                successUrl: `${cfg.origin}/dashboard/${guildId}/premium?notice=premium-thanks`,
                cancelUrl: `${cfg.origin}/dashboard/${guildId}/premium`,
                fetchFn: p.stripeFetch,
            });
            if (!session?.url) {
                return fail(res, 502, "Checkout unavailable", "Could not start a Stripe checkout session right now. Try again in a minute.", authed.viewer);
            }
            res.redirect(303, session.url);
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/:guildId/premium/portal", postLimit, form, requireSession, requireCsrf, requirePremiumAccess, async (req, res, next) => {
        try {
            const authed = res.locals.dash;
            const guildId = (authed.ctx?.guild ?? res.locals.premiumGuild).id;
            const back = `/dashboard/${guildId}/premium`;
            const rows = await store().forGuild(guildId);
            // Only Stripe subscriptions bought earlier on the website; Discord subscriptions are managed in Discord.
            const mine = (0, premiumState_1.primaryEntitlement)(rows.filter(r => r.userId === authed.session.userId && (0, premium_2.isStripeSubscription)(r)), new Date(now()));
            if (!mine?.customerId) {
                return fail(res, 403, "Not your subscription", "Only the person who bought Premium for this server on the website can manage its billing here. Discord subscriptions are managed in your Discord settings.", authed.viewer);
            }
            const sc = stripe();
            if (!sc)
                return res.redirect(303, `${back}?notice=premium-portal-failed`);
            const session = await (0, stripeApi_1.createPortalSession)({
                secretKey: sc.secretKey,
                customerId: mine.customerId,
                returnUrl: `${cfg.origin}/dashboard/${guildId}/premium`,
                fetchFn: p.stripeFetch,
            }).catch((err) => {
                logger_1.logger.warn(`Stripe portal session failed for guild ${guildId}: ${err instanceof Error ? err.message : String(err)}`);
                return null;
            });
            if (!session?.url)
                return res.redirect(303, `${back}?notice=premium-portal-failed`);
            const target = (0, stripeApi_1.portalUrl)(session.url);
            if (!target)
                return res.redirect(303, `${back}?notice=premium-portal-failed`);
            res.redirect(303, target);
        }
        catch (err) {
            next(err);
        }
    });
}
