/**
 * The public pages: what each path renders, its sitemap priority and its
 * real last-change date (`lastmod`). Split out of server.ts.
 *
 * `lastmod` is the date the page's content last changed, not the server start
 * date, so search engines can trust it. Pages built from a changelog use that
 * changelog's newest release; Terms and Privacy use LEGAL_LAST_UPDATED; the
 * rest carry the date in PAGE_UPDATED. When you change a page's copy, set its
 * date there in the same pull request (tests/siteReview45.test.ts checks the
 * format). Live pages (/status) have no lastmod.
 */
import type { StatusPayload } from "./statusData";
import {
  renderHome,
  renderFeatures,
  renderCommands,
  renderDocs,
  renderTroubleshooting,
  renderChangelog,
  renderDashboardChangelog,
  renderFrameworkChangelog,
  renderStatus,
  renderTerms,
  renderPrivacy,
  renderSecurity,
  renderWhy,
  renderRoadmap,
  renderPremium,
  renderPricing,
  renderRefunds,
  LEGAL_LAST_UPDATED,
  type SiteConfig,
  type Stats,
} from "./pages";
import { renderSupport } from "./pages/support";
import { renderChangelogArchive } from "./pages/changelogArchive";
import { renderChangelogCommands } from "./pages/changelogCommands";
import { renderVote } from "./pages/vote";
import { renderWebsiteChangelog } from "./pages/changelog";
import {
  getChangelog,
  getDashboardChangelog,
  getFrameworkChangelog,
  getWebsiteChangelog,
  type Changelog,
} from "./changelog";
import { premiumOffered, webCheckoutEnabled } from "../config/stripe";
import { discordPremiumOffer } from "../config/discordSku";

export interface RenderContext {
  stats: Stats;
  online: boolean;
  startedAt: number;
  status: () => Promise<StatusPayload>;
  /** Parsed query string (flat: strings or lists of strings). */
  query: Record<string, unknown>;
}

export interface RouteDef {
  path: string;
  render: (cfg: SiteConfig, ctx: RenderContext) => string | Promise<string>;
  priority: string;
  /** Pages that embed live metrics must never be served stale. */
  live?: boolean;
  /** Query parameters the page reads, with each one's maximum length; every other parameter is ignored. */
  query?: Readonly<Record<string, number>>;
  /** YYYY-MM-DD the content last changed, or null to leave lastmod out of the sitemap. */
  lastmod: () => string | null;
}

/** Hand-kept last-change dates for pages that are not built from a changelog or the legal date. */
export const PAGE_UPDATED: Readonly<Record<string, string>> = {
  "/features": "2027-01-01",
  "/why": "2026-12-28",
  "/docs": "2027-01-01",
  "/troubleshooting": "2027-01-01",
  "/roadmap": "2027-01-01",
  "/pricing": "2026-12-12",
  "/premium": "2026-12-08",
  "/refunds": "2026-12-08",
  "/security": "2026-12-08",
  "/support": "2026-12-12",
  "/vote": "2026-12-19",
};

const MONTHS = [
  "january",
  "february",
  "march",
  "april",
  "may",
  "june",
  "july",
  "august",
  "september",
  "october",
  "november",
  "december",
];

/** "December 9, 2026" -> "2026-12-09"; null when it does not parse. */
export function isoFromLongDate(text: string): string | null {
  const m = /^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/.exec(text.trim());
  const month = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1;
  if (!m || month < 0) return null;
  return `${m[3]}-${String(month + 1).padStart(2, "0")}-${m[2].padStart(2, "0")}`;
}

/** The date of a changelog's newest dated release. */
export function newestReleaseDate(log: Changelog): string | null {
  return log.releases.find((r) => r.date)?.date ?? null;
}

const fixed = (path: string) => () => PAGE_UPDATED[path] ?? null;
const botRelease = () => newestReleaseDate(getChangelog());
const legal = () => isoFromLongDate(LEGAL_LAST_UPDATED);

/** The /commands filters (see parseCommandFilter); `q` is cut to 100 characters there too. */
const COMMANDS_QUERY = { q: 100, cat: 40, access: 16, subs: 4, auto: 4, premium: 4 } as const;

export const ROUTES: RouteDef[] = [
  {
    path: "/",
    render: (c, x) => renderHome(c, x.stats, x.online),
    priority: "1.0",
    live: true,
    lastmod: botRelease,
  },
  {
    path: "/features",
    render: (c) => renderFeatures(c),
    priority: "0.9",
    lastmod: fixed("/features"),
  },
  { path: "/why", render: (c) => renderWhy(c), priority: "0.8", lastmod: fixed("/why") },
  {
    path: "/commands",
    render: (c, x) => renderCommands(c, x.query),
    priority: "0.9",
    query: COMMANDS_QUERY,
    lastmod: botRelease,
  },
  { path: "/docs", render: (c) => renderDocs(c), priority: "0.8", lastmod: fixed("/docs") },
  {
    path: "/troubleshooting",
    render: (c) => renderTroubleshooting(c),
    priority: "0.7",
    lastmod: fixed("/troubleshooting"),
  },
  {
    path: "/support",
    render: (c) => renderSupport(c),
    priority: "0.6",
    lastmod: fixed("/support"),
  },
  { path: "/changelog", render: (c) => renderChangelog(c), priority: "0.6", lastmod: botRelease },
  {
    path: "/changelog/archive",
    render: (c, x) => renderChangelogArchive(c, x.query),
    priority: "0.4",
    query: { q: 100 },
    lastmod: botRelease,
  },
  {
    path: "/changelog/commands",
    render: (c, x) => renderChangelogCommands(c, x.query),
    priority: "0.5",
    query: { q: 100 },
    lastmod: botRelease,
  },
  {
    path: "/changelog/framework",
    render: (c) => renderFrameworkChangelog(c),
    priority: "0.4",
    lastmod: () => newestReleaseDate(getFrameworkChangelog()),
  },
  {
    path: "/changelog/website",
    render: (c) => renderWebsiteChangelog(c),
    priority: "0.4",
    lastmod: () => newestReleaseDate(getWebsiteChangelog()),
  },
  {
    path: "/roadmap",
    render: (c) => renderRoadmap(c, premiumOffered()),
    priority: "0.5",
    lastmod: fixed("/roadmap"),
  },
  // Public and static, so it is served (and indexed) even when the dashboard is off.
  // Registered before the /dashboard router, which would otherwise treat it as a server ID.
  {
    path: "/dashboard/changelog",
    render: (c) => renderDashboardChangelog(c),
    priority: "0.4",
    lastmod: () => newestReleaseDate(getDashboardChangelog()),
  },
  {
    path: "/status",
    render: async (c, x) => renderStatus(c, await x.status()),
    priority: "0.6",
    live: true,
    lastmod: () => null,
  },
  {
    path: "/pricing",
    render: (c) => renderPricing(c, discordPremiumOffer(), webCheckoutEnabled()),
    priority: "0.8",
    lastmod: fixed("/pricing"),
  },
  {
    path: "/premium",
    render: (c) => renderPremium(c, discordPremiumOffer(), webCheckoutEnabled()),
    priority: "0.5",
    lastmod: fixed("/premium"),
  },
  {
    path: "/refunds",
    render: (c) => renderRefunds(c, discordPremiumOffer(), webCheckoutEnabled()),
    priority: "0.4",
    lastmod: fixed("/refunds"),
  },
  {
    path: "/privacy",
    render: (c) => renderPrivacy(c, discordPremiumOffer(), webCheckoutEnabled()),
    priority: "0.4",
    lastmod: legal,
  },
  {
    path: "/terms",
    render: (c) => renderTerms(c, discordPremiumOffer(), webCheckoutEnabled()),
    priority: "0.4",
    lastmod: legal,
  },
  { path: "/vote", render: (c) => renderVote(c), priority: "0.5", lastmod: fixed("/vote") },
  {
    path: "/security",
    render: (c) => renderSecurity(c),
    priority: "0.3",
    lastmod: fixed("/security"),
  },
];

/** Pages offered on the 404 page when an address is a typo away from one. */
export const SUGGESTABLE = [
  { href: "/features", label: "Features" },
  { href: "/why", label: "Why Thalor" },
  { href: "/commands", label: "Commands" },
  { href: "/docs", label: "Docs" },
  { href: "/troubleshooting", label: "Troubleshooting" },
  { href: "/support", label: "Support server guide" },
  { href: "/changelog", label: "Changelog" },
  { href: "/changelog/archive", label: "Changelog archive" },
  { href: "/changelog/commands", label: "Command changelog" },
  { href: "/changelog/framework", label: "Framework changelog" },
  { href: "/changelog/website", label: "Website changelog" },
  { href: "/roadmap", label: "What's next" },
  { href: "/status", label: "Status" },
  { href: "/vote", label: "Vote for Thalor" },
  { href: "/pricing", label: "Pricing" },
  { href: "/premium", label: "Premium" },
  { href: "/refunds", label: "Refund Policy" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/terms", label: "Terms of Service" },
  { href: "/security", label: "Security" },
  { href: "/dashboard", label: "Dashboard" },
];
