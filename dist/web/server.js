"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUBLIC_HTML_TTL_MS = exports.siteErrorHandler = void 0;
exports.startWebServer = startWebServer;
const node_crypto_1 = require("node:crypto");
const express_1 = __importDefault(require("express"));
const logger_1 = require("../utils/logger");
const links_1 = require("../config/links");
const legacyHost_1 = require("./legacyHost");
const theme_1 = require("./theme");
const client_1 = require("./client");
const status_1 = require("./client/status");
const statusRoutes_1 = require("./statusRoutes");
const assets_1 = require("./assets");
const catalog_1 = require("./catalog");
const pages_1 = require("./pages");
const invite_1 = require("./invite");
const layout_1 = require("./layout");
const notFound_1 = require("./notFound");
const loader_1 = require("../commands/loader");
const version_1 = require("../version");
const router_1 = require("./dashboard/router");
const config_1 = require("./dashboard/config");
const botView_1 = require("./dashboard/botView");
const discordAutomod_1 = require("./dashboard/discordAutomod");
const data_1 = require("./dashboard/data");
const moduleData_1 = require("./dashboard/moduleData");
const sessions_1 = require("./dashboard/sessions");
const rateLimitStore_1 = require("./dashboard/rateLimitStore");
const audit_1 = require("./dashboard/audit");
const extrasMongo_1 = require("./dashboard/extrasMongo");
const client_2 = require("./dashboard/client");
const securityHeaders_1 = require("./securityHeaders");
const statusMonitor_1 = require("../services/statusMonitor");
const apiRoutes_1 = require("./apiRoutes");
const stripeWebhook_1 = require("./stripeWebhook");
const stripe_1 = require("../config/stripe");
const discordSku_1 = require("../config/discordSku");
const siteRoutes_1 = require("./siteRoutes");
const serverMiddleware_1 = require("./serverMiddleware");
Object.defineProperty(exports, "siteErrorHandler", { enumerable: true, get: function () { return serverMiddleware_1.siteErrorHandler; } });
const clientIp_1 = require("./clientIp");
/** Largest request body the site accepts at all; route parsers set tighter limits. */
const MAX_REQUEST_BYTES = 600 * 1024;
const SITE_VERSION = version_1.VERSION;
/** How long a rendered public page is reused (live stats on it may be this stale). */
exports.PUBLIC_HTML_TTL_MS = 45_000;
const STARTED_AT = Date.now();
/** Cache-busting token derived from asset contents, so deploys invalidate caches. */
const ASSET_VERSION = (0, node_crypto_1.createHash)("sha256")
    .update(theme_1.styles)
    .update(client_1.clientScript)
    .update(assets_1.themeInitScript)
    .update(client_2.dashboardScript)
    .update(status_1.statusScript)
    .digest("hex")
    .slice(0, 8);
function siteConfig() {
    const appId = process.env.DISCORD_APPLICATION_ID?.trim();
    const permissions = (0, catalog_1.botPermissionBitfield)().toString();
    const inviteUrl = (0, invite_1.buildInviteUrl)({ appId, permissions, configured: process.env.BOT_INVITE_URL });
    return {
        inviteUrl,
        // The public support server unless the deployment points somewhere else.
        supportUrl: process.env.SUPPORT_SERVER_URL?.trim() || layout_1.SUPPORT_SERVER_INVITE,
        version: SITE_VERSION,
        // Optional. Without it the legal pages point to GitHub instead of an inbox.
        contactEmail: process.env.CONTACT_EMAIL?.trim() || "",
        assetVersion: ASSET_VERSION,
    };
}
function collectStats(client) {
    const guilds = Array.from(client?.guilds?.cache?.values() ?? []);
    return {
        guilds: guilds.length,
        users: guilds.reduce((acc, g) => acc + (g.memberCount ?? 0), 0),
        commands: loader_1.commands.size,
        ping: Math.max(0, Math.round(client?.ws?.ping ?? 0)),
        uptime: client?.uptime ?? 0,
    };
}
function applySecurityHeaders(req, res) {
    for (const [name, value] of Object.entries((0, securityHeaders_1.securityHeaders)(req.path)))
        res.setHeader(name, value);
}
const ROUTES = [
    { path: "/", render: (c, x) => (0, pages_1.renderHome)(c, x.stats, x.online), priority: "1.0", live: true },
    { path: "/features", render: c => (0, pages_1.renderFeatures)(c), priority: "0.9" },
    { path: "/why", render: c => (0, pages_1.renderWhy)(c), priority: "0.8" },
    { path: "/commands", render: (c, x) => (0, pages_1.renderCommands)(c, x.query), priority: "0.9" },
    { path: "/docs", render: c => (0, pages_1.renderDocs)(c), priority: "0.8" },
    { path: "/troubleshooting", render: c => (0, pages_1.renderTroubleshooting)(c), priority: "0.7" },
    { path: "/changelog", render: c => (0, pages_1.renderChangelog)(c), priority: "0.6" },
    { path: "/roadmap", render: c => (0, pages_1.renderRoadmap)(c, (0, discordSku_1.discordPremiumOffer)() !== null), priority: "0.5" },
    // Public and static, so it is served (and indexed) even when the dashboard is off.
    // Registered before the /dashboard router, which would otherwise treat it as a server ID.
    { path: "/dashboard/changelog", render: c => (0, pages_1.renderDashboardChangelog)(c), priority: "0.4" },
    { path: "/status", render: async (c, x) => (0, pages_1.renderStatus)(c, await x.status()), priority: "0.6", live: true },
    { path: "/pricing", render: c => (0, pages_1.renderPricing)(c, (0, discordSku_1.discordPremiumOffer)()), priority: "0.8" },
    { path: "/premium", render: c => (0, pages_1.renderPremium)(c, (0, discordSku_1.discordPremiumOffer)()), priority: "0.5" },
    { path: "/refunds", render: c => (0, pages_1.renderRefunds)(c, (0, discordSku_1.discordPremiumOffer)()), priority: "0.4" },
    { path: "/privacy", render: c => (0, pages_1.renderPrivacy)(c, (0, discordSku_1.discordPremiumOffer)()), priority: "0.4" },
    { path: "/terms", render: c => (0, pages_1.renderTerms)(c, (0, discordSku_1.discordPremiumOffer)()), priority: "0.4" },
    { path: "/security", render: c => (0, pages_1.renderSecurity)(c), priority: "0.3" },
];
/** Pages offered on the 404 page when an address is a typo away from one. */
const SUGGESTABLE = [
    { href: "/features", label: "Features" },
    { href: "/why", label: "Why Aegis" },
    { href: "/commands", label: "Commands" },
    { href: "/docs", label: "Docs" },
    { href: "/troubleshooting", label: "Troubleshooting" },
    { href: "/changelog", label: "Changelog" },
    { href: "/roadmap", label: "What's next" },
    { href: "/status", label: "Status" },
    { href: "/pricing", label: "Pricing" },
    { href: "/premium", label: "Premium" },
    { href: "/refunds", label: "Refund Policy" },
    { href: "/privacy", label: "Privacy Policy" },
    { href: "/terms", label: "Terms of Service" },
    { href: "/security", label: "Security" },
    { href: "/dashboard", label: "Dashboard" },
];
function startWebServer(client, opts = {}) {
    // main() starts AegisDB before the web server; here we only watch its health.
    (0, apiRoutes_1.startBackendProbe)();
    const app = (0, express_1.default)();
    const PORT = Number(process.env.PORT) || 3000;
    const cfg = siteConfig();
    const origin = (0, links_1.siteBaseUrl)();
    app.disable("x-powered-by");
    // Behind FadeHost (Cloudflare, then its proxy) req.ip must come from X-Forwarded-For, but only as many
    // hops as TRUST_PROXY allows (default 1), so a visitor cannot pick their own address.
    app.set("trust proxy", (0, clientIp_1.trustProxySetting)());
    // Query strings are parsed flat (no nested objects), so a value is a string or a list of strings.
    app.set("query parser", "simple");
    app.use((0, legacyHost_1.legacyHostRedirect)());
    app.use((req, res, next) => {
        applySecurityHeaders(req, res);
        next();
    });
    // Only GET/HEAD (and the Top.gg webhook and dashboard forms, which bound their own bodies) are served.
    app.use((req, res, next) => {
        const length = Number(req.headers["content-length"] ?? 0);
        if (Number.isFinite(length) && length > MAX_REQUEST_BYTES) {
            res.status(413).type("text/plain").send("Request too large");
            return;
        }
        next();
    });
    app.use(serverMiddleware_1.compression);
    // In-memory by default; RATE_LIMIT_STORE=mongo shares the API and dashboard counts across instances.
    const rateLimits = (0, rateLimitStore_1.rateLimitStoreFromEnv)();
    app.use("/api", (0, rateLimitStore_1.rateLimitStoreKind)() === "mongo" ? (0, serverMiddleware_1.sharedApiRateLimit)(rateLimits) : serverMiddleware_1.apiRateLimit);
    const online = () => Boolean(client?.isReady?.());
    // Heartbeat samples, the public status payload and /api/status (statusRoutes.ts).
    const statusPayload = (0, statusRoutes_1.registerStatusRoutes)(app, {
        online, stats: () => collectStats(client), client, version: SITE_VERSION, startedAt: STARTED_AT, aegisDbHealthy: apiRoutes_1.backendHealthy,
    });
    // Static assets are built from TS strings, so they are gzipped once here at
    // boot (never per request) and served with a content-hash ETag. Year-long
    // immutable caching only for ?v=<current build>; see assetCacheControl.
    const YEAR = 31536000;
    const staticAssets = [
        ["/assets/site.css", (0, serverMiddleware_1.prepareAsset)("text/css", theme_1.styles), YEAR],
        ["/assets/site.js", (0, serverMiddleware_1.prepareAsset)("text/javascript", client_1.clientScript), YEAR],
        ["/assets/dashboard.js", (0, serverMiddleware_1.prepareAsset)("text/javascript", client_2.dashboardScript), YEAR],
        ["/assets/status.js", (0, serverMiddleware_1.prepareAsset)("text/javascript", status_1.statusScript), YEAR],
        ["/assets/theme-init.js", (0, serverMiddleware_1.prepareAsset)("text/javascript", assets_1.themeInitScript), YEAR],
        ["/assets/favicon.svg", (0, serverMiddleware_1.prepareAsset)("image/svg+xml", assets_1.faviconSvg), YEAR],
        ["/assets/mark.svg", (0, serverMiddleware_1.prepareAsset)("image/svg+xml", assets_1.markSvg), 86400],
        ["/assets/og.svg", (0, serverMiddleware_1.prepareAsset)("image/svg+xml", assets_1.ogImageSvg), YEAR],
        ["/assets/og.png", (0, serverMiddleware_1.prepareAsset)("image/png", assets_1.ogImagePng), YEAR],
        ["/manifest.webmanifest", (0, serverMiddleware_1.prepareAsset)("application/manifest+json", assets_1.manifest), 3600],
    ];
    for (const [path, prepared, maxAge] of staticAssets) {
        app.get(path, (req, res) => (0, serverMiddleware_1.sendAsset)(req, res, prepared, (0, serverMiddleware_1.assetCacheControl)(req.query.v, ASSET_VERSION, maxAge)));
    }
    (0, apiRoutes_1.registerApiRoutes)(app, {
        online, databaseReady: opts.databaseReady ?? statusMonitor_1.databaseConnected, stats: () => collectStats(client), version: SITE_VERSION, startedAt: STARTED_AT,
    });
    // Stripe webhook, kept for subscriptions bought on the website before Premium moved to
    // Discord. Raw body, verified signature; 503 until STRIPE_WEBHOOK_SECRET is set.
    // Web checkout itself is off (WEB_CHECKOUT_ENABLED in src/config/stripe.ts).
    (0, stripeWebhook_1.registerStripeWebhook)(app);
    if (!(0, discordSku_1.discordPremiumOffer)())
        logger_1.logger.info("Aegis Premium shows \"Coming soon on Discord\": set DISCORD_PREMIUM_SKU_ID (and DISCORD_APPLICATION_ID) to sell it as a Discord in-app subscription.");
    if ((0, stripe_1.readStripeConfig)())
        logger_1.logger.info("Stripe is configured for existing website subscribers only (webhook and billing portal); web checkout is disabled.");
    (0, siteRoutes_1.registerSiteRoutes)(app, { origin, inviteUrl: cfg.inviteUrl, startedAt: STARTED_AT, sitemap: ROUTES });
    const send = (res, html, code = 200, cacheControl) => {
        res.setHeader("Cache-Control", cacheControl ?? "public, max-age=300, stale-while-revalidate=86400");
        res.status(code).type("html").send(html);
    };
    // Rendered public pages are cached briefly, keyed by everything that changes
    // the markup: path, query string, whether the bot is online and the Discord
    // Premium store link (empty when Premium is not on sale). The theme is applied client-side (localStorage), so it
    // is not an input. Live stats on the home page may be up to the TTL stale.
    // /status stays uncached; the dashboard never passes through here.
    const htmlCache = new serverMiddleware_1.HtmlCache(exports.PUBLIC_HTML_TTL_MS);
    for (const route of ROUTES) {
        const cacheable = route.path !== "/status";
        app.get(route.path, async (req, res, next) => {
            try {
                const query = (req.query ?? {});
                const isOnline = online();
                const key = cacheable ? (0, serverMiddleware_1.htmlCacheKey)(route.path, query, [isOnline, (0, discordSku_1.discordPremiumOffer)()?.storeUrl ?? ""]) : "";
                let html = cacheable ? htmlCache.get(key) : undefined;
                res.setHeader("X-Page-Cache", html !== undefined ? "hit" : cacheable ? "miss" : "bypass");
                if (html === undefined) {
                    const ctx = {
                        stats: collectStats(client),
                        online: isOnline,
                        startedAt: STARTED_AT,
                        status: statusPayload,
                        query,
                    };
                    html = await route.render(cfg, ctx);
                    if (cacheable)
                        htmlCache.set(key, html);
                }
                // A cached page is gzipped once (async) and the bytes reused until it expires.
                if (cacheable && /\bgzip\b/.test(String(req.headers["accept-encoding"] ?? "")) && Buffer.byteLength(html, "utf8") >= serverMiddleware_1.GZIP_MIN_BYTES) {
                    let gz = htmlCache.getGzip(key);
                    if (!gz) {
                        gz = await (0, serverMiddleware_1.gzipAsync)(Buffer.from(html, "utf8"));
                        htmlCache.setGzip(key, html, gz);
                    }
                    res.setHeader("Content-Encoding", "gzip");
                    res.setHeader("Cache-Control", route.live ? "no-cache" : "public, max-age=300, stale-while-revalidate=86400");
                    res.status(200).type("html").send(gz);
                    return;
                }
                send(res, html, 200, route.live ? "no-cache" : undefined);
            }
            catch (err) {
                next(err);
            }
        });
    }
    // Web dashboard. Without its env vars every /dashboard route shows a
    // "not configured" page and nothing else on the site changes.
    const dashboardConfig = (0, config_1.readDashboardConfig)();
    if (!dashboardConfig) {
        logger_1.logger.info(`Web dashboard off; missing: ${(0, config_1.missingDashboardSettings)().join(", ")}`);
    }
    app.use("/dashboard", (0, router_1.createDashboardRouter)({
        site: cfg,
        config: dashboardConfig,
        bot: (0, botView_1.cachedBotView)((0, botView_1.discordBotView)(client)),
        data: (0, data_1.mongoDashboardData)(client),
        modules: (0, moduleData_1.mongoModuleData)(client),
        sessions: (0, sessions_1.mongoSessionStore)(),
        rateLimits,
        audit: (0, audit_1.mongoAuditStore)(),
        extras: (0, extrasMongo_1.mongoDashboardExtras)(client),
        discordAutomod: (0, discordAutomod_1.liveDiscordAutomod)(client),
    }));
    app.use((req, res) => {
        const suggestions = (0, notFound_1.suggestPages)(req.path, SUGGESTABLE, Array.from(loader_1.commands.keys()));
        send(res, (0, pages_1.renderNotFound)(cfg, suggestions, req.path), 404, "no-store");
    });
    // Last resort: never send a stack trace or error message to the client.
    app.use(serverMiddleware_1.siteErrorHandler);
    app.listen(PORT, () => {
        logger_1.logger.info(`Website listening on port ${PORT} (${ROUTES.length} pages, build ${ASSET_VERSION})`);
    });
}
