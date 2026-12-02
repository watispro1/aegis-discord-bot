"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerPickerRoutes = registerPickerRoutes;
const logger_1 = require("../../../utils/logger");
const discordOAuth_1 = require("../discordOAuth");
const permissions_1 = require("../permissions");
const views_1 = require("../views");
const context_1 = require("./context");
const permissions_2 = require("../permissions");
const security_1 = require("../security");
/** Re-fetch the user's guild list on the picker when it is older than this. */
const GUILD_LIST_MAX_AGE_MS = 10 * 60 * 1000;
function registerPickerRoutes(router, k) {
    const { deps, now, fetchImpl, postLimit, pageLimit, form, send, loadSession, requireSession, requireCsrf, noticeParam } = k;
    /* Server picker */
    async function refreshGuilds(authed) {
        if (authed.session.tokenExpiresAt.getTime() <= now())
            return false;
        try {
            const guilds = await (0, discordOAuth_1.fetchUserGuilds)(authed.session.accessToken, fetchImpl);
            await deps.sessions.updateGuilds(authed.sessionId, guilds, new Date(now()));
            authed.session.guilds = guilds;
            authed.session.guildsFetchedAt = new Date(now());
            return true;
        }
        catch (err) {
            logger_1.logger.warn(`Dashboard: guild list refresh failed: ${err?.message ?? "unknown error"}`);
            return false;
        }
    }
    router.get("/", pageLimit, async (req, res, next) => {
        try {
            const authed = await loadSession(req);
            if (!authed)
                return send(res, (0, views_1.renderLanding)(deps.site, null));
            if (now() - authed.session.guildsFetchedAt.getTime() > GUILD_LIST_MAX_AGE_MS)
                await refreshGuilds(authed);
            const { manageable, invitable } = (0, permissions_1.partitionGuilds)(authed.session.guilds, (id) => deps.bot.hasGuild(id));
            send(res, (0, views_1.renderPicker)(deps.site, authed.viewer, manageable, invitable.map(guild => ({ guild, inviteUrl: (0, permissions_1.guildInviteUrl)(deps.site.inviteUrl, guild.id) })), noticeParam(req), (() => { const id = (0, security_1.parseCookies)(req.headers.cookie)[context_1.LAST_GUILD_COOKIE]; return id && (0, permissions_2.isSnowflake)(id) ? id : null; })()));
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/refresh", postLimit, form, requireSession, requireCsrf, async (_req, res, next) => {
        try {
            const ok = await refreshGuilds(res.locals.dash);
            res.redirect(303, `/dashboard?notice=${ok ? "refreshed" : "refresh-failed"}`);
        }
        catch (err) {
            next(err);
        }
    });
}
