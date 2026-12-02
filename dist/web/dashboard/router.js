"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DASHBOARD_CACHE_CONTROL = exports.EMBED_FORM_LIMIT = exports.AUTOMOD_FORM_LIMIT = exports.DASHBOARD_FORM_LIMIT = exports.AUDIT_PER_PAGE = exports.APPEALS_PER_PAGE = exports.CASES_PER_PAGE = void 0;
exports.createDashboardRouter = createDashboardRouter;
/**
 * Express router for /dashboard. Mounted by server.ts; all dependencies are
 * injected so tests can run it with a fake bot, in-memory sessions and a
 * mocked Discord API.
 *
 * The shared guards and helpers live in routes/context.ts and each group of
 * pages registers itself from routes/*.ts, in the order below (the order
 * matters: fixed paths such as /login must come before /:guildId).
 */
const express_1 = __importDefault(require("express"));
const logger_1 = require("../../utils/logger");
const views_1 = require("./views");
const context_1 = require("./routes/context");
const auth_1 = require("./routes/auth");
const picker_1 = require("./routes/picker");
const cases_1 = require("./routes/cases");
const appeals_1 = require("./routes/appeals");
const panels_1 = require("./routes/panels");
const activity_1 = require("./routes/activity");
const settings_1 = require("./routes/settings");
const automation_1 = require("./routes/automation");
const community_1 = require("./routes/community");
const incident_1 = require("./routes/incident");
const trust_1 = require("./routes/trust");
const modmail_1 = require("./routes/modmail");
const digest_1 = require("./routes/digest");
const members_1 = require("./routes/members");
const insights_1 = require("./routes/insights");
const economy_1 = require("./routes/economy");
const premium_1 = require("./routes/premium");
const discordAutomod_1 = require("./routes/discordAutomod");
var context_2 = require("./routes/context");
Object.defineProperty(exports, "CASES_PER_PAGE", { enumerable: true, get: function () { return context_2.CASES_PER_PAGE; } });
Object.defineProperty(exports, "APPEALS_PER_PAGE", { enumerable: true, get: function () { return context_2.APPEALS_PER_PAGE; } });
Object.defineProperty(exports, "AUDIT_PER_PAGE", { enumerable: true, get: function () { return context_2.AUDIT_PER_PAGE; } });
Object.defineProperty(exports, "DASHBOARD_FORM_LIMIT", { enumerable: true, get: function () { return context_2.DASHBOARD_FORM_LIMIT; } });
Object.defineProperty(exports, "AUTOMOD_FORM_LIMIT", { enumerable: true, get: function () { return context_2.AUTOMOD_FORM_LIMIT; } });
Object.defineProperty(exports, "EMBED_FORM_LIMIT", { enumerable: true, get: function () { return context_2.EMBED_FORM_LIMIT; } });
/** Cache-Control on every /dashboard response (pages, redirects, errors, CSV). */
exports.DASHBOARD_CACHE_CONTROL = "private, no-store";
function createDashboardRouter(deps) {
    const router = express_1.default.Router();
    // Nothing under /dashboard may be cached or indexed: pages carry per-user data.
    // "private" keeps shared caches (CDNs, proxies) out even if no-store is ignored.
    router.use((_req, res, next) => {
        res.setHeader("Cache-Control", exports.DASHBOARD_CACHE_CONTROL);
        res.setHeader("X-Robots-Tag", "noindex, nofollow");
        res.setHeader("Vary", "Cookie, Accept-Encoding");
        next();
    });
    const cfg = deps.config;
    if (!cfg) {
        router.get(/.*/, (_req, res) => {
            res.status(200).type("html").send((0, views_1.renderNotConfigured)(deps.site));
        });
        router.post(/.*/, (_req, res) => {
            res.status(503).type("html").send((0, views_1.renderNotConfigured)(deps.site));
        });
        return router;
    }
    const kit = (0, context_1.createRouteKit)(deps, cfg);
    router.use(kit.migrateLegacyCookie);
    router.use(kit.rejectOperatorInput);
    (0, auth_1.registerAuthRoutes)(router, kit);
    (0, picker_1.registerPickerRoutes)(router, kit);
    (0, premium_1.registerPremiumRoutes)(router, kit, deps.premium);
    (0, cases_1.registerCaseRoutes)(router, kit);
    (0, appeals_1.registerAppealRoutes)(router, kit);
    (0, panels_1.registerPanelRoutes)(router, kit);
    (0, activity_1.registerActivityRoutes)(router, kit);
    (0, incident_1.registerIncidentRoutes)(router, kit);
    (0, trust_1.registerTrustRoutes)(router, kit);
    (0, modmail_1.registerModmailRoutes)(router, kit);
    (0, digest_1.registerDigestRoutes)(router, kit);
    (0, members_1.registerMemberRoutes)(router, kit);
    (0, insights_1.registerInsightRoutes)(router, kit);
    (0, economy_1.registerEconomyRoutes)(router, kit);
    (0, discordAutomod_1.registerDiscordAutomodRoutes)(router, kit);
    (0, settings_1.registerSettingsRoutes)(router, kit);
    (0, automation_1.registerAutomationRoutes)(router, kit);
    (0, community_1.registerCommunityRoutes)(router, kit);
    const { fail } = kit;
    // Errors inside the dashboard get a plain page; details stay in the server log.
    router.use((err, _req, res, _next) => {
        const status = typeof err?.status === "number" ? err.status : 500;
        if (status === 413)
            return fail(res, 413, "Form too large", "That form was larger than the dashboard accepts.");
        if (status === 400)
            return fail(res, 400, "Bad request", "The form could not be read. Reload the page and try again.");
        if ((0, context_1.isDatabaseUnavailable)(err)) {
            logger_1.logger.warn(`Dashboard: database unavailable: ${err instanceof Error ? err.message : String(err)}`);
            res.setHeader("Retry-After", String(context_1.DATABASE_RETRY_AFTER_SECONDS));
            return fail(res, 503, "Database unavailable", "Aegis couldn't reach its database just now. Nothing was changed if you were saving. Try again in a minute.", res.locals.dash?.viewer);
        }
        logger_1.logger.error("Dashboard error:", err instanceof Error ? err.message : err);
        fail(res, 500, "Something went wrong", "The dashboard hit an error. Nothing was changed if you were saving. Try again in a moment.");
    });
    return router;
}
