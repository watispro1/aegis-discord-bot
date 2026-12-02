"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DATABASE_RETRY_AFTER_SECONDS = exports.EMBED_FORM_LIMIT = exports.AUTOMOD_FORM_LIMIT = exports.DASHBOARD_FORM_LIMIT = exports.AUDIT_PER_PAGE = exports.APPEALS_PER_PAGE = exports.LAST_GUILD_COOKIE = exports.CASES_PER_PAGE = void 0;
exports.rateLimitMessage = rateLimitMessage;
exports.isDatabaseUnavailable = isDatabaseUnavailable;
exports.createRouteKit = createRouteKit;
/**
 * Shared context for the /dashboard route modules (see ../router.ts).
 */
const express_1 = __importDefault(require("express"));
const logger_1 = require("../../../utils/logger");
const botView_1 = require("../botView");
const audit_1 = require("../audit");
const rateLimitStore_1 = require("../rateLimitStore");
const permissions_1 = require("../permissions");
const moduleDataMemory_1 = require("../moduleDataMemory");
const extras_1 = require("../extras");
const security_1 = require("../security");
const mongoSafe_1 = require("../../../utils/mongoSafe");
const clientIp_1 = require("../../clientIp");
const cdn_1 = require("../cdn");
const views_1 = require("../views");
const premium_1 = require("../../../services/premium");
const premiumState_1 = require("../../../services/premiumState");
exports.CASES_PER_PAGE = 25;
/** Cookie holding the last server opened (an ID only; access is re-checked on every request). */
exports.LAST_GUILD_COOKIE = "aegis_last_guild";
exports.APPEALS_PER_PAGE = 25;
exports.AUDIT_PER_PAGE = 50;
/** Body limit for ordinary dashboard forms. */
exports.DASHBOARD_FORM_LIMIT = "32kb";
/**
 * Body limit for the automod settings form. The largest blocked word list (the
 * Premium cap of 1,000 × 100 characters) URL-encodes to at most about 900 KB
 * when every character is multi-byte; ASCII lists are around 110 KB. Still bounded.
 */
exports.AUTOMOD_FORM_LIMIT = "1mb";
/**
 * Body limit for forms that carry the embed builder (announcements, welcome,
 * goodbye). A full embed is 6000 characters plus 2000 of message text; at the
 * worst case of nine URL-encoded bytes per character that is about 72 KB.
 */
exports.EMBED_FORM_LIMIT = "128kb";
/** Rate-limit key: the client address, from a header only when TRUSTED_PROXY_HEADER names one. */
function clientKey(req) {
    return (0, clientIp_1.clientIp)(req);
}
const RATE_WINDOW_MS = 60_000;
/**
 * What a rate-limited request is told. A refused form post says plainly that
 * nothing was saved, so nobody assumes the change went through.
 */
function rateLimitMessage(method, retryAfterSeconds) {
    const wait = `${retryAfterSeconds} second${retryAfterSeconds === 1 ? "" : "s"}`;
    return method === "POST"
        ? `Nothing was saved. Wait ${wait}, then go back and send the form again (your browser usually keeps what you typed).`
        : `Wait ${wait}, then reload the page.`;
}
/**
 * Whether an error means the database could not be reached (server selection,
 * network, buffering timeouts), as opposed to a bug. Those get a 503 with
 * Retry-After instead of a generic 500.
 */
function isDatabaseUnavailable(err) {
    if (!err || typeof err !== "object")
        return false;
    const name = String(err.name ?? "");
    const message = String(err.message ?? "");
    if (/^Mongo(ose)?(ServerSelection|Network|NetworkTimeout|Timeout|NotConnected|TopologyClosed)Error$/.test(name))
        return true;
    // Mongoose's own wording when the connection is down or never came up.
    return /buffering timed out after|Client must be connected before running operations|Topology is closed/i.test(message);
}
/** Seconds a client should wait after a database outage before retrying. */
exports.DATABASE_RETRY_AFTER_SECONDS = 30;
function limit(store, bucket, max, deps) {
    return async (req, res, next) => {
        try {
            const result = await store.hit(bucket, clientKey(req), max, RATE_WINDOW_MS, deps.now?.() ?? Date.now());
            if (result.allowed)
                return next();
            res.setHeader("Retry-After", String(result.retryAfterSeconds));
            res.status(429).type("html").send((0, views_1.renderError)(deps.site, {
                status: 429,
                title: "Too many requests",
                message: rateLimitMessage(req.method, result.retryAfterSeconds),
            }));
        }
        catch (err) {
            next(err);
        }
    };
}
/**
 * Everything the route modules share: the injected deps, the rate limiters and
 * body parsers, session/CSRF/guild guards, and small response helpers. Built
 * once per router by createDashboardRouter.
 */
function createRouteKit(deps, cfg) {
    const now = () => deps.now?.() ?? Date.now();
    const fetchImpl = deps.fetchImpl ?? fetch;
    const secret = cfg.sessionSecret;
    const store = deps.rateLimits ?? (0, rateLimitStore_1.memoryRateLimitStore)();
    const audit = deps.audit ?? (0, audit_1.memoryAuditStore)();
    const modules = deps.modules ?? (0, moduleDataMemory_1.memoryModuleData)();
    const extras = deps.extras ?? (0, extras_1.memoryDashboardExtras)();
    const authLimit = limit(store, "auth", deps.limits?.auth ?? 20, deps);
    const postLimit = limit(store, "post", deps.limits?.post ?? 30, deps);
    const pageLimit = limit(store, "page", deps.limits?.page ?? 240, deps);
    // Balance changes get their own, tighter bucket on top of the POST limit.
    const adjustLimit = limit(store, "econ-adjust", deps.limits?.adjust ?? 10, deps);
    // CSV exports read up to 10,000 records each (Premium), so they get a small bucket of their own.
    const exportLimit = limit(store, "export", deps.limits?.export ?? 6, deps);
    const form = express_1.default.urlencoded({ extended: false, limit: exports.DASHBOARD_FORM_LIMIT, parameterLimit: 200 });
    // The automod page carries the blocked word list, which may be up to 1,000 × 100 characters on Premium.
    const automodForm = express_1.default.urlencoded({ extended: false, limit: exports.AUTOMOD_FORM_LIMIT, parameterLimit: 200 });
    const embedForm = express_1.default.urlencoded({ extended: false, limit: exports.EMBED_FORM_LIMIT, parameterLimit: 200 });
    const settingsForm = (req, res, next) => (req.params.section === "automod" ? automodForm : req.params.section === "welcome" || req.params.section === "goodbye" ? embedForm : form)(req, res, next);
    const send = (res, html, status = 200) => res.status(status).type("html").send(html);
    const fail = (res, status, title, message, viewer) => send(res, (0, views_1.renderError)(deps.site, { status, title, message, viewer }), status);
    const names = (0, security_1.cookieNames)(cfg.secureCookies);
    const cookie = (name, value, maxAgeMs) => (0, security_1.serializeCookie)(name, value, { maxAgeSeconds: maxAgeMs / 1000, secure: cfg.secureCookies, path: names.path });
    /** Expire the pre-__Host- session cookie (Path=/dashboard). Only meaningful on https. */
    const clearLegacySession = () => (0, security_1.serializeCookie)(security_1.SESSION_COOKIE, "", { maxAgeSeconds: 0, secure: cfg.secureCookies, path: "/dashboard" });
    /**
     * One-time move of a signed-in browser from the old `aegis_dash` cookie to
     * `__Host-aegis_dash`, so the rename does not sign anybody out. The value is
     * the same signed session ID; a bad signature just clears the old cookie.
     */
    const migrateLegacyCookie = (req, res, next) => {
        if (!cfg.secureCookies)
            return next();
        const jar = (0, security_1.parseCookies)(req.headers.cookie);
        const legacy = jar[security_1.SESSION_COOKIE];
        if (legacy === undefined)
            return next();
        res.append("Set-Cookie", clearLegacySession());
        if (!jar[names.session] && (0, security_1.verifySessionCookie)(secret, legacy)) {
            res.append("Set-Cookie", cookie(names.session, legacy, security_1.SESSION_TTL_MS));
            req.headers.cookie = `${req.headers.cookie ?? ""}; ${names.session}=${encodeURIComponent(legacy)}`;
        }
        next();
    };
    /**
     * Refuse query strings or form bodies with Mongo-operator keys ("$ne",
     * "a.b") outright. Dashboard parsers only produce strings, so this is
     * defence in depth against a parser change turning a value into an operator.
     */
    const rejectOperatorInput = (req, res, next) => {
        if ((0, mongoSafe_1.hasOperatorKeys)(req.query) || (0, mongoSafe_1.hasOperatorKeys)(req.body)) {
            logger_1.logger.warn(`Dashboard: refused operator-looking input on ${req.method} ${req.path}`);
            return fail(res, 400, "Bad request", "That request contained characters the dashboard does not accept.");
        }
        next();
    };
    async function loadSession(req) {
        const sessionId = (0, security_1.verifySessionCookie)(secret, (0, security_1.parseCookies)(req.headers.cookie)[names.session]);
        if (!sessionId)
            return null;
        const session = await deps.sessions.get(sessionId, now()).catch((err) => {
            // A database outage is not a sign-out: surface it (503) rather than
            // bouncing the user to the landing page or losing their form as "signed out".
            if (isDatabaseUnavailable(err))
                throw err;
            logger_1.logger.error("Dashboard: session lookup failed", err);
            return null;
        });
        if (!session)
            return null;
        const at = now();
        const lastSeen = (session.lastSeenAt ?? session.createdAt).getTime();
        if (at - lastSeen >= security_1.SESSION_IDLE_MS) {
            await deps.sessions.destroy(sessionId).catch(() => undefined);
            return null;
        }
        if (at - lastSeen >= security_1.SESSION_TOUCH_MS)
            await deps.sessions.touch(sessionId, new Date(at)).catch(() => undefined);
        return {
            sessionId,
            session,
            viewer: { userId: session.userId, username: session.username, globalName: session.globalName, csrf: (0, security_1.csrfToken)(secret, sessionId), avatarUrl: (0, cdn_1.userAvatarUrl)(session.userId, session.avatar) },
        };
    }
    /** Session required. GETs without one go to the landing page. */
    const requireSession = async (req, res, next) => {
        try {
            const authed = await loadSession(req);
            if (!authed) {
                if (req.method === "GET")
                    return res.redirect(302, "/dashboard");
                return send(res, (0, views_1.renderError)(deps.site, {
                    status: 401,
                    title: "Signed out",
                    message: "Your session ended, so nothing was saved. Log in again, then send the form again.",
                    action: { label: "Log in with Discord", href: "/dashboard/login" },
                }), 401);
            }
            res.locals.dash = authed;
            next();
        }
        catch (err) {
            next(err);
        }
    };
    /** POST guard: not cross-site (Sec-Fetch-Site, when sent), same-origin Origin header (when sent) and a valid CSRF token for this session. */
    const requireCsrf = (req, res, next) => {
        const authed = res.locals.dash;
        const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
        const body = (req.body ?? {});
        if ((0, mongoSafe_1.hasOperatorKeys)(req.body)) {
            return fail(res, 400, "Bad request", "That form contained characters the dashboard does not accept.", authed.viewer);
        }
        const fetchSite = typeof req.headers["sec-fetch-site"] === "string" ? req.headers["sec-fetch-site"] : undefined;
        if (!(0, security_1.fetchSiteAllowed)(fetchSite) || !(0, security_1.originAllowed)(origin, cfg.origin) || !(0, security_1.verifyCsrf)(secret, authed.sessionId, body._csrf)) {
            logger_1.logger.warn(`Dashboard: CSRF/origin check failed for ${req.method} ${req.path} (user ${authed.session.userId})`);
            return fail(res, 403, "Form expired", "That form was opened in another session or has expired. Reload the page and try again.", authed.viewer);
        }
        next();
    };
    /**
     * Guild guard. The bot must be in the server, and the live bot client must
     * confirm the user is the owner or has Administrator / Manage Server now.
     */
    const requireGuild = async (req, res, next) => {
        try {
            const authed = res.locals.dash;
            const guildId = String(req.params.guildId ?? "");
            if (!(0, permissions_1.isSnowflake)(guildId))
                return fail(res, 404, "Server not found", "That is not a server ID.", authed.viewer);
            const guild = deps.bot.guild(guildId);
            if (!guild) {
                const invite = (0, permissions_1.guildInviteUrl)(deps.site.inviteUrl, guildId);
                return send(res, (0, views_1.renderError)(deps.site, {
                    status: 404,
                    title: "Aegis is not in that server",
                    message: "Aegis was removed from this server, or was never added. Add it, then refresh your server list; or pick another server.",
                    viewer: authed.viewer,
                    ...(invite ? { action: { label: "Add Aegis to this server", href: invite, external: true } } : {}),
                }), 404);
            }
            const allowed = await deps.bot.memberCanManage(guildId, authed.session.userId);
            if (!allowed) {
                logger_1.logger.info(`Dashboard: refused guild ${guildId} for user ${authed.session.userId}`);
                return fail(res, 403, "No access to this server", "You need Manage Server or Administrator in this server. If you were just given it, wait a minute and reload.", authed.viewer);
            }
            // The viewer's highest role bounds which roles they may hand out (see rolesFor).
            const roleLimit = await deps.bot.viewerRoleLimit(guildId, authed.session.userId).catch(() => ({ ownerId: null, topPosition: null }));
            // The switcher lists servers from the login's list that Aegis is in and the viewer may manage (each is re-checked on open).
            const servers = (0, permissions_1.partitionGuilds)(authed.session.guilds ?? [], (id) => deps.bot.hasGuild(id)).manageable.map(s => ({ id: s.id, name: s.name, iconUrl: (0, cdn_1.guildIconUrl)(s.id, s.icon) }));
            const ctx = { guild, viewer: authed.viewer, nameOf: (id) => deps.bot.userName(id), roleLimit, servers, premium: await premiumFlag(guildId) };
            res.locals.dash = { ...authed, ctx };
            // A successful write (POST that did not fail) drops the cached guild
            // lookups, so the page it redirects to reads fresh data.
            if (req.method === "POST" && deps.bot.invalidate) {
                res.once("finish", () => { if (res.statusCode < 400)
                    deps.bot.invalidate?.(guildId); });
            }
            // Remember the last server opened, so the picker can offer it first. Only an ID, never trusted for access.
            if (req.method === "GET")
                res.append("Set-Cookie", (0, security_1.serializeCookie)(exports.LAST_GUILD_COOKIE, guildId, { maxAgeSeconds: 30 * 86_400, secure: cfg.secureCookies, path: "/dashboard" }));
            next();
        }
        catch (err) {
            next(err);
        }
    };
    /** Whether the server has Premium, for the sidebar badge. Never throws. */
    async function premiumFlag(guildId) {
        const store = deps.premium?.store;
        if (!store)
            return (0, premium_1.isPremium)(guildId, now());
        const at = new Date(now());
        return (await store.forGuild(guildId).catch(() => [])).some(e => (0, premiumState_1.entitlementActive)(e, at));
    }
    /** Whether the viewer lacks an extra permission an action needs; returns its label, or null when they have it. */
    async function missingPermission(ctx, permission) {
        const ok = await deps.bot.memberHasPermission(ctx.guild.id, ctx.viewer.userId, permission).catch(() => false);
        return ok ? null : botView_1.DASHBOARD_PERMISSION_LABELS[permission];
    }
    /** POST guard for actions whose slash command needs more than Manage Server. */
    const requirePermission = (permission) => async (_req, res, next) => {
        try {
            const { ctx } = res.locals.dash;
            const missing = await missingPermission(ctx, permission);
            if (missing) {
                logger_1.logger.info(`Dashboard: ${permission} refused in guild ${ctx.guild.id} for user ${ctx.viewer.userId}`);
                return fail(res, 403, "Missing permission", `This needs ${missing} in this server, the same as the slash command.`, ctx.viewer);
            }
            next();
        }
        catch (err) {
            next(err);
        }
    };
    const actorOf = (ctx) => ({ userId: ctx.viewer.userId, username: ctx.viewer.username });
    const logAudit = (ctx, action, target, summary) => audit.record({ guildId: ctx.guild.id, userId: ctx.viewer.userId, username: ctx.viewer.username, action, target, summary }).catch(() => undefined);
    const noticeParam = (req) => (typeof req.query.notice === "string" ? req.query.notice.slice(0, 40) : null);
    /**
     * The server's roles for this viewer: each is marked aboveViewer when it is
     * at or above the viewer's highest role (owner exempt), on top of the bot's
     * own assignable check. Pickers and validation both read this list.
     */
    function rolesFor(ctx) {
        return (0, botView_1.markRolesForViewer)(deps.bot.roles(ctx.guild.id), ctx.viewer.userId, ctx.roleLimit);
    }
    function validationContext(ctx) {
        const guildId = ctx.guild.id;
        return {
            textChannelIds: new Set(deps.bot.textChannels(guildId).map(c => c.id)),
            hiddenChannelIds: deps.bot.hiddenChannelIds(guildId),
            roles: new Map(rolesFor(ctx).map(r => [r.id, { assignable: r.assignable, aboveViewer: r.aboveViewer === true, dangerous: r.dangerous === true }])),
            premium: ctx.premium === true,
        };
    }
    const guildGet = [pageLimit, requireSession, requireGuild];
    const guildPost = [postLimit, form, requireSession, requireCsrf, requireGuild];
    const settingsPost = [postLimit, settingsForm, requireSession, requireCsrf, requireGuild];
    const embedPost = [postLimit, embedForm, requireSession, requireCsrf, requireGuild];
    return {
        deps, cfg, now, fetchImpl, secret, audit, modules, extras,
        authLimit, postLimit, pageLimit, adjustLimit, exportLimit, form, settingsForm,
        send, fail, cookie, names, clearLegacySession, migrateLegacyCookie, rejectOperatorInput, loadSession,
        requireSession, requireCsrf, requireGuild, missingPermission, requirePermission,
        actorOf, logAudit, noticeParam, validationContext, rolesFor,
        guildGet, guildPost, settingsPost, embedPost,
    };
}
