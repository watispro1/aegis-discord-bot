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

## [1.3.0] - 2027-01-01

### In short

- `/commands` no longer lists the bot-owner tools (`/developer`, `/sync`), which only bot owners can run; neither do the command API, the stats, Ctrl+K search or the command changelog.
- `/commands` has **New** and **Popular** quick links above the list, and a **New in x.y.z** badge on commands added in the last two releases (such as `/voice`).
- Pages answer a repeat visit with an empty `304 Not Modified` when nothing changed, so browsers and search engines download less.
- Social previews name their image type, and `/docs` and `/troubleshooting` explain the built-in 192 MB heap cap.

Website 1.3.0, released with bot version 4.10.1 and dashboard 3.2.0. No route was removed or renamed; `/api/commands/developer` and `/api/commands/sync` now answer 404.

### Added
- Weak `ETag` on every cached public page (`htmlEtag()`, `htmlNotModified()` in `src/web/htmlEtag.ts`, used in `src/web/server.ts`): a matching `If-None-Match` gets `304` with no body. Live pages (`/status` and others marked `live`) are unchanged.
- New and Popular quick links on `/commands` (`quickLinks()`, `POPULAR_COMMANDS` in `src/web/pages/commands.ts`), hidden while a filter is applied, and a "New in x.y.z" tag on those commands' cards. "New" comes from `CHANGELOG.md` (`newCommandVersions()` in `src/web/pages/changelogCommands.ts`): a live command whose oldest note is an Added entry in one of the two newest releases.
- `og:image:type` for the PNG social preview (`src/web/layout.ts`).

### Changed
- The public command catalog leaves out `INTERNAL_CATEGORIES` (see `CHANGELOG.md` 4.10.1), so the Developer category is gone from `/commands` and its category filter.
- `/docs` self-hosting copy and the `/troubleshooting` memory answer: `npm start` and the Docker image already pass `--max-old-space-size=192`; only starting `node dist/main.js` directly needs the flag.

## [1.2.0] - 2027-01-01

### In short

- `/favicon.ico` now works (it answered 404), so browsers, feed readers and search engines find Thalor's icon.
- `/commands` and `/features` list the new `/voice` command, and `/roadmap` marks voice moderation as shipped.
- `/docs` and `/troubleshooting` no longer tell self-hosters to turn AegisDB on or off; the memory tips now point at `NODE_OPTIONS` and the heap numbers on `/health`.
- The website lets go of its page cache and parsed changelogs when the host runs low on memory.

Website 1.2.0, released with bot version 4.10.0 and dashboard 3.1.1. No route was removed or renamed.

### Added
- `GET /favicon.ico` (`src/web/server.ts`): a permanent redirect to `/assets/favicon.svg`, cached for a day.
- `/voice` on `/commands` (from the command itself) with curated examples in `src/web/commandExamples.ts`, a "Voice moderation" card on `/features` (`src/web/pages/featuresData.ts`), and "Voice moderation" under Shipped on `/roadmap` (4.10.0).
- `heap` on `/health` (see `CHANGELOG.md` 4.10.0).

### Changed
- `/docs` self-hosting copy and the `/troubleshooting` "runs out of memory" answer (`src/web/pages/docs.ts`, `src/web/pages/troubleshooting.ts`): MongoDB is the only database; suggests `NODE_OPTIONS=--max-old-space-size=192` on a 256 MB host and explains `memoryMb` against `heap.usedMb`. `PAGE_UPDATED` for `/features`, `/docs`, `/troubleshooting` and `/roadmap` is 2027-01-01.
- The rendered page cache (`HtmlCache`, `src/web/pageCache.ts`) gained `clear()` and is emptied by the memory guard under pressure, as are the parsed changelogs behind `/changelog*`; both rebuild on the next request.

## [1.1.0] - 2026-12-28

### In short

- New **Command changelog** (`/changelog/commands`): every added, changed, fixed, or removed slash command grouped by command, filterable without JavaScript.
- Every command card on `/commands` now has a **History** button linking straight to its release history.
- Updated every framework name, repository link, documentation link, and `/changelog/framework` release note from `MythicalPluginMk3` to `djs-plugin` (through 0.9.0).
- Updated `/roadmap` to mark shipped items, added `plugins` status copy on `/status`, and added Command changelog to `Ctrl+K` quick search and 404 suggestions.

Website 1.1.0, released with bot version 4.9.0 and dashboard 3.1.0. No route was removed or renamed, and all security headers, feeds, APIs, and themes work as before.

### Added
- `/changelog/commands` (`src/web/pages/changelogCommands.ts`): parses `CHANGELOG.md` and groups Added, Changed, Fixed, Removed, and Security bullets by slash command, with a server-side `?q=` filter, "Most updated" quick-filter chips, direct links to `/commands#cmd-<name>` and `/changelog#v<version>`, sitemap entry, `Ctrl+K` search entry, and 404 suggestion.
- **History** link on every command card in `/commands` (`src/web/pages/commands.ts`), plus **Command history** links on `/changelog` and `/changelog/archive`.
- `plugins` component description in `COMPONENT_ABOUT` on `/status` (`src/web/pages/status.ts`).
- Token-based styles for `.cc-chips`, `.cc-grid`, `.cc-card`, and section badges in `/assets/site-v2.css` (`src/web/theme/siteV2.ts`), respecting `prefers-reduced-motion`.

### Changed
- Renamed all public site references and links from `MythicalPluginMk3` to `djs-plugin` (`FRAMEWORK_URL` → `https://github.com/watispro1/djs-plugin`, `FRAMEWORK_SITE_URL` → `https://watispro1.github.io/djs-plugin/`) across `layout.ts`, `/changelog/framework`, `/docs`, `/why`, `/terms`, and `Ctrl+K` search (`src/web/client/core.ts`).
- Consolidated 12 generational CSS/JS override files into `src/web/theme/siteLayers.ts`, `src/web/theme/dashboardLayers.ts`, and `src/web/dashboard/clientLayers.ts`, and replaced repeated `localStorage` try/catch blocks in `src/web/client/` with shared `safeStorage` helpers.
- Synced `/changelog/framework` (`FRAMEWORK_CHANGELOG.md`) through `djs-plugin` 0.9.0 with Thalor adoption notes.
- Updated `/roadmap` (`src/web/pages/roadmap.ts`) to move "Snooze keeps the jump link" into Shipped (4.9.0) and remove the now-shipped "Command changelog" from Planned; updated `PAGE_UPDATED` dates in `src/web/siteRouteTable.ts`.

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
