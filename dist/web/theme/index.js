"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.styles = void 0;
/**
 * Stylesheet for the Aegis site, served from /assets/site.css.
 *
 * The look is deliberately plain: one paper-coloured background, one teal
 * accent, the system sans-serif for text and the system monospace for anything
 * you would type into Discord (IBM Plex is used if it is installed locally; no
 * web fonts are downloaded). Thin borders instead of shadows, 4px corners, no gradients,
 * no blur, no scroll animations. Light is the default; Dark, Steel & Ink,
 * Glass (beta; glass.ts and glassDashboard.ts: the one theme with blur and a
 * drifting background) are opt-in via the theme picker in the header (themes.ts) and
 * the choice is remembered in localStorage. The signed-in dashboard's app
 * shell, surfaces and overview are dashboardShell.ts, dashboardSurfaces.ts
 * and dashboardOverview.ts; the 2.3 overview tiles, loading skeleton and
 * phone tables are dashboardRevamp.ts.
 */
const base_1 = require("./base");
const chrome_1 = require("./chrome");
const pages_1 = require("./pages");
const changelog_1 = require("./changelog");
const site_1 = require("./site");
const dashboard_1 = require("./dashboard");
const dashboardApp_1 = require("./dashboardApp");
const responsive_1 = require("./responsive");
const status_1 = require("./status");
const dashboardExtras_1 = require("./dashboardExtras");
const dashboardCommunity_1 = require("./dashboardCommunity");
const dashboardRedesign_1 = require("./dashboardRedesign");
const dashboardModules_1 = require("./dashboardModules");
const dashboardModulePages_1 = require("./dashboardModulePages");
const dashboardTrustPages_1 = require("./dashboardTrustPages");
const dashboardCommunityPages_1 = require("./dashboardCommunityPages");
const themes_1 = require("./themes");
const glass_1 = require("./glass");
const glassDashboard_1 = require("./glassDashboard");
const showcase_1 = require("./showcase");
const dashboardRefresh_1 = require("./dashboardRefresh");
const siteRefresh_1 = require("./siteRefresh");
const premium_1 = require("./premium");
const dashboardShell_1 = require("./dashboardShell");
const dashboardSurfaces_1 = require("./dashboardSurfaces");
const dashboardOverview_1 = require("./dashboardOverview");
const simple_1 = require("./simple");
const dashboardRevamp_1 = require("./dashboardRevamp");
/* Concatenated in this order; later rules override earlier ones. */
exports.styles = base_1.cssBase +
    themes_1.cssThemeTokens +
    chrome_1.cssChrome +
    pages_1.cssPages +
    changelog_1.cssChangelog +
    site_1.cssSite +
    dashboard_1.cssDashboard +
    dashboardApp_1.cssDashboardApp +
    status_1.cssStatus +
    dashboardExtras_1.cssDashboardExtras +
    dashboardCommunity_1.cssDashboardCommunity +
    dashboardRedesign_1.cssDashboardRedesign +
    dashboardModules_1.cssDashboardModules +
    dashboardModulePages_1.cssDashboardModulePages +
    dashboardTrustPages_1.cssDashboardTrustPages +
    dashboardCommunityPages_1.cssDashboardCommunityPages +
    showcase_1.cssShowcase +
    premium_1.cssPremium +
    siteRefresh_1.cssSiteRefresh +
    dashboardRefresh_1.cssDashboardRefresh +
    dashboardShell_1.cssDashboardShell +
    dashboardSurfaces_1.cssDashboardSurfaces +
    dashboardOverview_1.cssDashboardOverview +
    dashboardRevamp_1.cssDashboardRevamp +
    themes_1.cssThemeSurfaces +
    glass_1.cssGlass +
    glassDashboard_1.cssGlassDashboard +
    responsive_1.cssResponsive +
    simple_1.cssSimple;
