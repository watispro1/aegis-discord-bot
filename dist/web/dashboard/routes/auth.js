"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.registerAuthRoutes = registerAuthRoutes;
const logger_1 = require("../../../utils/logger");
const discordOAuth_1 = require("../discordOAuth");
const security_1 = require("../security");
const views_1 = require("../views");
function registerAuthRoutes(router, k) {
    const { deps, cfg, now, fetchImpl, secret, authLimit, postLimit, form, send, cookie, names, clearLegacySession, loadSession, requireSession, requireCsrf } = k;
    const STATE_COOKIE = names.state;
    const SESSION_COOKIE = names.session;
    /* Auth */
    router.get("/login", authLimit, (_req, res) => {
        const { state, cookie: stateCookie } = (0, security_1.createOAuthState)(secret, now());
        res.append("Set-Cookie", cookie(STATE_COOKIE, stateCookie, security_1.STATE_TTL_MS));
        res.redirect(302, (0, discordOAuth_1.authorizeUrl)(cfg, state));
    });
    router.get("/callback", authLimit, async (req, res, next) => {
        const clearState = cookie(STATE_COOKIE, "", 0);
        try {
            const cookies = (0, security_1.parseCookies)(req.headers.cookie);
            if (typeof req.query.error === "string") {
                res.append("Set-Cookie", clearState);
                return send(res, (0, views_1.renderLanding)(deps.site, "denied"), 400);
            }
            if (!(0, security_1.verifyOAuthState)(secret, cookies[STATE_COOKIE], req.query.state, now())) {
                res.append("Set-Cookie", clearState);
                return send(res, (0, views_1.renderLanding)(deps.site, "state"), 400);
            }
            const code = typeof req.query.code === "string" ? req.query.code : "";
            if (!code || code.length > 200) {
                res.append("Set-Cookie", clearState);
                return send(res, (0, views_1.renderLanding)(deps.site, "discord"), 400);
            }
            let token, user, guilds;
            try {
                token = await (0, discordOAuth_1.exchangeCode)(cfg, code, fetchImpl);
                [user, guilds] = await Promise.all([(0, discordOAuth_1.fetchUser)(token.accessToken, fetchImpl), (0, discordOAuth_1.fetchUserGuilds)(token.accessToken, fetchImpl)]);
            }
            catch (err) {
                logger_1.logger.warn(`Dashboard login failed: ${err?.message ?? "unknown error"}`);
                res.append("Set-Cookie", clearState);
                return send(res, (0, views_1.renderLanding)(deps.site, "discord"), 502);
            }
            // Session rotation: whatever session this browser had (possibly one
            // planted by someone else) ends here; the new login gets a fresh ID.
            const previous = (0, security_1.verifySessionCookie)(secret, cookies[SESSION_COOKIE]);
            if (previous)
                await deps.sessions.destroy(previous).catch(() => undefined);
            const sessionId = (0, security_1.randomToken)(32);
            const at = now();
            await deps.sessions.create(sessionId, {
                userId: user.id,
                username: user.username,
                globalName: user.globalName,
                avatar: user.avatar ?? null,
                accessToken: token.accessToken,
                tokenExpiresAt: new Date(at + token.expiresInSeconds * 1000),
                guilds,
                guildsFetchedAt: new Date(at),
                createdAt: new Date(at),
                expiresAt: new Date(at + security_1.SESSION_TTL_MS),
            });
            logger_1.logger.info(`Dashboard: user ${user.id} signed in`);
            res.append("Set-Cookie", [clearState, cookie(SESSION_COOKIE, (0, security_1.signSessionId)(secret, sessionId), security_1.SESSION_TTL_MS)]);
            if (cfg.secureCookies)
                res.append("Set-Cookie", clearLegacySession());
            res.redirect(302, "/dashboard");
        }
        catch (err) {
            next(err);
        }
    });
    // Sign out everywhere: ends every session this Discord account has, on every device.
    router.post("/logout-all", postLimit, form, requireSession, requireCsrf, async (_req, res, next) => {
        try {
            const authed = res.locals.dash;
            const ended = await deps.sessions.destroyAllForUser(authed.session.userId);
            void (0, discordOAuth_1.revokeToken)(cfg, authed.session.accessToken, fetchImpl);
            logger_1.logger.info(`Dashboard: user ${authed.session.userId} signed out everywhere (${ended} session(s))`);
            res.append("Set-Cookie", cookie(SESSION_COOKIE, "", 0));
            if (cfg.secureCookies)
                res.append("Set-Cookie", clearLegacySession());
            res.redirect(303, "/dashboard");
        }
        catch (err) {
            next(err);
        }
    });
    router.post("/logout", postLimit, form, async (req, res, next) => {
        try {
            const authed = await loadSession(req);
            if (authed) {
                res.locals.dash = authed;
                let csrfOk = false;
                requireCsrf(req, res, () => { csrfOk = true; });
                if (!csrfOk)
                    return;
                await deps.sessions.destroy(authed.sessionId);
                void (0, discordOAuth_1.revokeToken)(cfg, authed.session.accessToken, fetchImpl);
            }
            res.append("Set-Cookie", cookie(SESSION_COOKIE, "", 0));
            if (cfg.secureCookies)
                res.append("Set-Cookie", clearLegacySession());
            res.redirect(303, "/dashboard");
        }
        catch (err) {
            next(err);
        }
    });
}
