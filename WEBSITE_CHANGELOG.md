# Website changelog

Changes to Thalor's public website (the home page, features, commands, docs,
pricing and Premium, vote, status, changelogs and legal pages), newest first.
Each release starts with "In short", a few plain-English lines; the lists
below it hold the technical detail. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). The bot's own changes
are in `CHANGELOG.md`, the dashboard's in `DASHBOARD_CHANGELOG.md`.

The website has its own version numbers, separate from the bot's and the
dashboard's. Website 1.0.0 is the first: earlier site changes are recorded in
the bot changelog of the release that shipped them.

## [1.0.0] - 2026-12-19

### In short

- A refreshed look across every public page: one type scale, softer cards, a translucent header and a hero with live numbers.
- A new **Vote** page explains top.gg votes, coins, streaks and reminders, with the vote link.
- A new **Website** tab on the changelog pages, next to Bot, Dashboard and Framework.
- Larger touch targets and calmer layouts on phones, clear keyboard focus everywhere, and less motion when you ask for it.
- Every address still works: no page, link, feed, badge or API moved.

Website 1.0.0, released with bot version 4.8.0 and dashboard 3.1.0. No route was removed or renamed, and `/health`, `/api/*`, the Stripe and top.gg webhooks, the Discord and Stripe Premium buttons, the sitemap, RSS and JSON feeds and every page's title, description, canonical link and structured data behave as before. No new dependencies, web fonts, images or client frameworks.

### Added
- `/assets/site-v2.css` (`cssSiteV2` in `src/web/theme/siteV2.ts`, about 14 KB before gzip): the website's design layer, linked after `/assets/site.css` on public pages only (`layout.ts`; the signed-in dashboard has its own layer). It is built from the theme tokens, so Light, Dark, Steel & Ink and Glass all follow it. Served like the other assets: gzipped once at boot, content-hash ETag, part of the `?v=` asset version.
- `/vote` (`src/web/pages/vote.ts`): how voting on top.gg works, the coin bonus (from `TOPGG_VOTE_COINS` and `TOPGG_VOTE_WEEKEND_MULTIPLIER`, the same `votePerkConfig()` `/vote` uses), streaks (from `src/services/topggStreaks.ts`), reminders and a short FAQ with FAQPage data. The vote button points at `https://top.gg/bot/<DISCORD_APPLICATION_ID>/vote`. Listed in the sitemap, the Help menu and the 404 page's suggestions.
- `/changelog/website`, rendered from this file (`WEBSITE_CHANGELOG.md`, `getWebsiteChangelog()` in `src/web/changelog.ts`), with a **Website** tab in the changelog product switch on every changelog page, a "Website updates" link in the header's Updates menu and the footer, and a `website` list in `/changelog.json`.
- `WEBSITE_VERSION` in `src/version.ts`; `npm run check:versions` now also checks it against the README's Current version row and the newest release here.
- A row of numbers under the home hero (servers, commands, feature areas, price); the server count updates live like the one in the status pill.

### Changed
- Type: heavier, tighter headings on a fluid scale; section eyebrows are small pills.
- Header: translucent and blurred where the browser supports it (solid with reduced transparency, and on Glass, which has its own); the current page is a soft pill instead of an underline; the brand mark uses the accent colour.
- Buttons: rounder, with a soft shadow and a one-pixel lift on hover (none with reduced motion).
- Home: a soft accent glow and a faint grid behind the hero, a tilted Discord example on wide screens, centred section heads with a gradient band behind "What sets it apart", and numbered quick-start steps in accent squares.
- Cards on the home, features, pricing, Premium, status, support and troubleshooting pages share one shape (18px corners, a hairline border and a soft shadow) and lift slightly on hover.
- The status banner is one calm, centred strip tinted by its state instead of a bordered box.
- Footer: a soft gradient, small uppercase column titles, links without underlines until hovered.
- Phones: 48px menu rows and buttons, left-aligned section heads, smaller card corners and a smaller hero heading.
- `Dockerfile` copies `FRAMEWORK_CHANGELOG.md` and `WEBSITE_CHANGELOG.md` next to the other changelogs, so `/changelog/framework` and `/changelog/website` are not empty in the Docker image (the framework page was empty there before).
- Accessibility: a visible focus ring on every link, button and field (`:focus-visible`, 2px in the theme's focus colour).
- Transitions are switched off under `prefers-reduced-motion: reduce`; the tilted example and hover lifts go with them.
