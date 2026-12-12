/**
 * Stylesheet for the Thalor site, served from /assets/site.css.
 *
 * The look is deliberately plain: one paper-coloured background (the home
 * hero alone adds a soft accent wash), one teal accent, the system sans-serif for text and the system monospace for anything
 * you would type into Discord (IBM Plex is used if it is installed locally; no
 * web fonts are downloaded). Thin borders instead of shadows, 4px corners, no other gradients,
 * no blur, no scroll animations. Light is the default; Dark, Steel & Ink,
 * Glass (beta; glass.ts and glassDashboard.ts: the one theme with blur and a
 * drifting background) are opt-in via the theme picker in the header (themes.ts) and
 * the choice is remembered in localStorage. The signed-in dashboard's app
 * shell, surfaces and overview are dashboardShell.ts, dashboardSurfaces.ts
 * and dashboardOverview.ts; the 2.3 overview tiles, loading skeleton and
 * phone tables are dashboardRevamp.ts; the 3.0 redesign layer (sidebar,
 * Quick toggles, form cards, phone and touch sizing) is dashboardV3.ts.
 */
import { cssBase } from "./base";
import { cssChrome } from "./chrome";
import { cssPages } from "./pages";
import { cssChangelog } from "./changelog";
import { cssSite } from "./site";
import { cssDashboard } from "./dashboard";
import { cssDashboardApp } from "./dashboardApp";
import { cssResponsive } from "./responsive";
import { cssStatus } from "./status";
import { cssDashboardExtras } from "./dashboardExtras";
import { cssDashboardCommunity } from "./dashboardCommunity";
import { cssDashboardRedesign } from "./dashboardRedesign";
import { cssDashboardModules } from "./dashboardModules";
import { cssDashboardModulePages } from "./dashboardModulePages";
import { cssDashboardTrustPages } from "./dashboardTrustPages";
import { cssDashboardCommunityPages } from "./dashboardCommunityPages";
import { cssThemeTokens, cssThemeSurfaces } from "./themes";
import { cssGlass } from "./glass";
import { cssGlassDashboard } from "./glassDashboard";
import { cssShowcase } from "./showcase";
import { cssDashboardRefresh } from "./dashboardRefresh";
import { cssSiteRefresh } from "./siteRefresh";
import { cssPremium } from "./premium";
import { cssDashboardShell } from "./dashboardShell";
import { cssDashboardSurfaces } from "./dashboardSurfaces";
import { cssDashboardOverview } from "./dashboardOverview";
import { cssSimple } from "./simple";
import { cssDashboardRevamp } from "./dashboardRevamp";
import { cssDashboardV3 } from "./dashboardV3";
import { cssSiteQol } from "./siteQol";
import { cssCommandsPage } from "./commandsPage";
import { cssFeaturesPage } from "./featuresPage";
import { cssChangelogMobile } from "./changelogMobile";
import { cssSiteAdditions } from "./siteAdditions";
import { cssHome } from "./home";

/* Concatenated in this order; later rules override earlier ones. */
export const styles =
  cssBase +
  cssThemeTokens +
  cssChrome +
  cssPages +
  cssChangelog +
  cssSite +
  cssDashboard +
  cssDashboardApp +
  cssStatus +
  cssDashboardExtras +
  cssDashboardCommunity +
  cssDashboardRedesign +
  cssDashboardModules +
  cssDashboardModulePages +
  cssDashboardTrustPages +
  cssDashboardCommunityPages +
  cssShowcase +
  cssPremium +
  cssSiteRefresh +
  cssDashboardRefresh +
  cssDashboardShell +
  cssDashboardSurfaces +
  cssDashboardOverview +
  cssDashboardRevamp +
  // Dashboard 3.0: sidebar switcher, Quick toggles, form cards, phone and touch rules.
  cssDashboardV3 +
  cssThemeSurfaces +
  cssGlass +
  cssGlassDashboard +
  cssSiteQol +
  cssCommandsPage +
  cssFeaturesPage +
  cssResponsive +
  cssSimple +
  // 4.6.0 site redesign: the home page and the shared closing call to action.
  cssHome +
  // 4.5.0 additions (status banner, /support, archive); before the changelog phone rules, which stay last.
  cssSiteAdditions +
  cssChangelogMobile;
