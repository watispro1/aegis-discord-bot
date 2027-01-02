# Changelog

Notable changes to Thalor (called Aegis before the rename), newest first. Each release starts with "In short":
a few plain-English lines on what you will notice. The Added, Changed, Fixed,
Removed and Security lists below it hold the technical detail. The format
follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).

Version numbers follow the `version` field in `package.json` as it was bumped
in the git history. Dates are the date of the last commit in each release.
Earlier drafts of this file also listed 2.1.1, 3.1.1 and 3.3.1; those were never
separate bumps, so their changes are folded into 3.0.0, 3.1.0 and 3.3.2.
3.1.0 was only ever set in `src/version.ts`, not in `package.json`.

## [4.10.1] - 2027-01-01

### In short

- Thalor now caps its own heap at 192 MB when started with `npm start` or the Docker image, so it fits a 256 MB host without extra settings.
- The bot-owner tools (`/developer`, `/sync`) are no longer listed on the public website; they still work in Discord for bot owners.
- Dashboard 3.2.0 and Website 1.3.0 ship with this release (see their changelogs).

Dashboard 3.2.0 (see `DASHBOARD_CHANGELOG.md`) and Website 1.3.0 (see `WEBSITE_CHANGELOG.md`). No command, environment variable, database collection or invite permission was added or removed.

### Added
- Tests: `tests/release4101.test.ts` (heap flag in `npm start` and the Dockerfile, public command catalog, page ETags, New and Popular quick links, the Logging page's mod log and /voice card and bulk buttons).

### Changed
- Heap cap: the `start` script is `node --max-old-space-size=192 dist/main.js`, and the Dockerfile `CMD` passes the same flag (it starts Node directly, not through npm). A flag on the command line wins over the same flag in `NODE_OPTIONS`. `DEPLOYMENT.md`, `/docs` and `/troubleshooting` say so.
- Public command catalog (`buildCatalog()` in `src/web/catalog.ts`): commands in `INTERNAL_CATEGORIES` (the `developer` category: `/developer`, `/sync`) are left out of `/commands`, `/api/commands`, `/api/commands/<name>`, the command counts on `/`, `/features`, `/status` and `/api/stats`, Ctrl+K search, 404 suggestions and `/changelog/commands`. `isPublicCommand()` and `publicCommandNames()` are new helpers. Registration and the commands themselves are unchanged.

## [4.10.0] - 2027-01-01

### In short

- New `/voice` command: disconnect, move, server-mute or server-deafen a member, or move a whole voice channel at once, with Undo and a mod log entry.
- Memory on small hosts: the memory guard stops trimming every minute, and can now also empty the website's page cache and parsed changelogs.
- `/health` now shows the live heap (`heap.usedMb`, `heap.limitMb`) next to `memoryMb`, so reserved memory can be told apart from real use.
- MongoDB uses a small connection pool (10 at most, idle ones closed after a minute) instead of the driver's 100.
- Startup warns when retired AegisDB variables are still set, and the docs no longer describe AegisDB as something to turn on.

Dashboard 3.1.1 (form fields read consistently; see `DASHBOARD_CHANGELOG.md`) and Website 1.2.0 (see `WEBSITE_CHANGELOG.md`). One new command (`/voice`), no new required environment variables, database collections or invite permissions: Move, Mute and Deafen Members are optional and only `/voice` uses them.

### Added
- `/voice` (`src/commands/moderation/voice.ts`, rules in `src/commands/moderation/voice/logic.ts`): `disconnect`, `move` (with `channel`), `mute`, `unmute`, `deafen`, `undeafen` and `moveall` (`from`, `to`, `include_bots`), each with an optional `reason` with suggestions (`VOICE_REASON_PRESETS`). Each subcommand checks its own permission for the moderator and for Thalor (`voicePermission()`: Move Members for disconnect, move and moveall; Mute Members; Deafen Members), refuses members who aren't in voice, says so when nothing would change (already muted, already in that channel), refuses disconnecting, muting or deafening yourself, and applies role hierarchy like `/timeout` (moving yourself is allowed). Both the moderator and Thalor must be able to join the destination channel. `mute`, `unmute`, `deafen`, `undeafen` and `move` offer the 60-second Undo (move puts the member back where they were). Every action is logged to the mod log (`modActions`). No moderation case is created, as with `/nickname`.
- `/voice moveall` (`moveAllPlan()`): moves up to 50 members (`MOVE_ALL_MAX`) one at a time, skips bots unless `include_bots:true` and skips members the moderator doesn't outrank (the moderator moves along); the reply counts moved, skipped and failed members and says when more are left.
- Move Members, Mute Members and Deafen Members in `OPTIONAL_BOT_PERMISSIONS` (`src/permissions/botPermissionGuide.ts`): listed on `/docs` as optional, never requested on the invite, so the invite integer is unchanged.
- `registerMemoryTrim()` in `src/utils/memoryGuard.ts`: modules add their own trim without wiring it into `main.ts`. The website's rendered page cache (`HtmlCache.clear()`, up to 8 MB) and the parsed changelogs (`clearChangelogCache()`, about 1.6 MB) register themselves. Booting the site and warming every page, the two trims freed 7 MB of heap in a local run.
- `heap` on `GET /health` (`heapReading()` in `src/web/apiRoutes.ts`, `memorySnapshot()` in `src/utils/memoryGuard.ts`): `usedMb`, `totalMb`, `limitMb` and `externalMb`. `memoryMb` (resident size) is unchanged.
- A startup warning (`envWarnings()`, `RETIRED_AEGIS_DB_VARS` in `src/config/env.ts`) naming `AEGIS_DB_ENABLED`, `AEGIS_DB_PORT`, `AEGIS_BACKEND_URL` or `AEGIS_BACKEND_SECRET` when set: they do nothing since AegisDB was removed in 4.9.0. Values are never logged. `AEGIS_DB_PATH` is not warned about because the Docker image still sets it.
- Tests: `tests/release4100.test.ts` (memory guard cooldown and registered trims, heap readings, page and changelog cache trims, MongoDB pool options, `/voice` rules and definition, retired variable warnings, dashboard form fields, `/favicon.ico`, `@types/node`).

### Changed
- Memory guard cooldown (`TRIM_COOLDOWN_MS`, `MEMORY_HARD_RATIO`): between 80% and 95% of the memory limit it trims at most once every 5 minutes; past 95% it trims on every check as before. V8 rarely returns freed heap to the system, so resident size stayed above 80% after a trim and the guard emptied the message cache (which edit and delete logs read) every minute without lowering it further.
- MongoDB connection options (`MONGO_CONNECT_OPTIONS` in `src/database/mongo.ts`): `maxPoolSize` 10 (driver default 100), `minPoolSize` 0, `maxIdleTimeMS` 60000 and `serverSelectionTimeoutMS` 15000 (startup gives up on an unreachable database after 15 seconds instead of 30). These take precedence over the same settings in `MONGO_URI`.
- `@types/node` pinned to `^22` to match the Node 22 runtime (engines, CI, Dockerfile), so the types no longer offer APIs Node 22 lacks; Dependabot ignores its major updates until the Node 24 move.
- README, `DEPLOYMENT.md`, `.env.example`, `/docs` and `/troubleshooting` describe MongoDB as the only store; the AegisDB setup sections, variable rows and the "set `AEGIS_DB_ENABLED=false`" memory tip are gone. `/troubleshooting` now suggests `NODE_OPTIONS=--max-old-space-size=192` and reading `heap.usedMb` on `/health`.
- `/developer announce-release` example version in the `version` option description.

### Fixed
- The `NODE_ENV`/`BOT_ENV` startup warning no longer mentions the removed AegisDB secret.

## [4.9.0] - 2026-12-28

### In short

- Upgraded the plugin framework from `mythicalpluginmk3` 0.5.0 to `djs-plugin` 0.9.0, with typed button builders, declarative defer, and plugin metrics.
- Snoozing a personal `/remindme` DM now keeps the link back to the original message, both on the snoozed DM and when the reminder fires again.
- `/watchlist add` and `/dehoist member` now enforce moderator role hierarchy (and `/dehoist member` blocks self-targeting).
- `/about` Runtime telemetry now shows loaded plugin counts, and `/developer stats` now displays live framework call metrics alongside plugin health.
- Graceful shutdown now cancels pending Discord AutoMod debounce timers and bounds plugin unload draining to 5 seconds.
- Website 1.1.0 adds the new Command changelog (`/changelog/commands`), `History` links on `/commands`, and updates all framework links and release notes to `djs-plugin`.

Dashboard stays at 3.1.0 (unchanged). No new required environment variables, database collections, or permissions.

### Added
- **Command changelog (`/changelog/commands`):** Website 1.1.0 adds a command-centric view of `CHANGELOG.md` grouping every Added, Changed, Fixed, and Removed slash-command entry, filterable via `?q=` without JavaScript, linked from `/changelog`, `/changelog/archive`, `/commands`, and `Ctrl+K` search.
- **`/developer stats` framework metrics:** Displays `formatMetrics(aegisFramework.metrics())` alongside `formatHealth(aegisFramework.health())` (`src/commands/developer/developer.ts`).
- **`/about` plugin health:** The Runtime telemetry view now includes a `🧩 Plugins` field showing `loaded/total` framework plugins (`src/commands/general/about.ts`).
- **Deploy diff preview (`--dry-run` / `-n`):** `scripts/deploy-commands.ts` now supports `--dry-run` using `diffCommands()` from `djs-plugin` to preview added, changed, and removed slash commands against Discord without writing.
- **Full-stack `context.md`:** Expanded root development reference covering startup/shutdown order, database authority, web architecture, design tokens, permissions, and common pitfalls.
- **Tests:** `tests/contextInvariants.test.ts` (AutoSyncer shutdown cancellation, `main.ts` shutdown wiring, `/watchlist add` and `/dehoist member` hierarchy refusals), `tests/website110.test.ts` (`/changelog/commands` indexing, filtering, sitemap, and Website 1.1.0 checks), and expanded `tests/frameworkInfoPlugin.test.ts` using `createTestHarness` from `djs-plugin/testing`.

### Changed
- **Fail-closed owner configuration (`src/config/env.ts`):** `parseOwnerIds()` now returns an empty set when neither `BOT_OWNER_IDS` nor `DISCORD_OWNER_ID` is set (disabling `/developer` and `/sync` until explicitly configured instead of falling back to a hardcoded ID).
- **CI coverage floor (`.github/workflows/ci.yml`, `scripts/coverage-summary.ts`):** Added `MIN_LINE_COVERAGE=50` enforcement to `npm run test:coverage` in CI.
- **Framework upgraded to `djs-plugin@^0.9.0`:** Replaced `mythicalpluginmk3@^0.5.0` with `djs-plugin@^0.9.0` from npm (zero transitive dependencies). Moved `MongoConfigStore` / `MongoConfigCollection` imports to `djs-plugin/storage/mongo` and wired `messages.missingBotPermissions` in `src/framework/aegis.ts`.
- **`infoPlugin` modernized (`src/plugins/info/`):** Added `version: "1.0.0"`, migrated `pingRefresh` to `defineButton` + `defer: "update"`, and migrated `channelOverwrites` to `defineButton` + `guildOnly: true`.
- **Framework bridge (`src/framework/bridge.ts`):** `frameworkCommands()` now detects per-subcommand and `subcommandGroups` autocomplete handlers (`hasAutocomplete`) and supports per-interaction declarative `defer` (`noAutoDefer`).
- **Consolidated web stylesheet & dashboard client layers:** Merged 12 generational override files into `src/web/theme/siteLayers.ts`, `src/web/theme/dashboardLayers.ts`, and `src/web/dashboard/clientLayers.ts`, and replaced repeated `localStorage` catches in `src/web/client/` with shared `safeStorageGet`/`safeStorageSet`/`safeStorageRemove` helpers.
- **Framework changelog & links:** Synced `FRAMEWORK_CHANGELOG.md` through `djs-plugin` 0.9.0 (`scripts/sync-framework-changelog.ts`), updated `FRAMEWORK_URL` (`https://github.com/watispro1/djs-plugin`) and `FRAMEWORK_SITE_URL` (`https://watispro1.github.io/djs-plugin/`), and updated all `MythicalPluginMk3` references across the site, docs, `README.md`, and `server.md`.
- **Roadmap (`/roadmap`):** Moved "Snooze keeps the jump link" to Shipped (`4.9.0`, `/remindme snooze`) and removed "Command changelog" from Planned.

### Fixed
- **Reminder snooze jump link (`src/bot/interactions/reminders.ts`):** Pressing a Snooze button on a delivered `/remindme` DM now extracts and preserves the original Discord jump URL in the rescheduled reminder and keeps the "Jump to where you set it" link button on the snoozed DM.
- **Ghost Watch role hierarchy (`src/commands/moderation/watchlist.ts`):** `/watchlist add` now checks `isRoleHierarchyValid` when the target is in the server, preventing a moderator from silently watching an equal or higher-ranked member.
- **`/dehoist member` moderation checks (`src/commands/moderation/dehoist.ts`):** Now rejects self-targeting and enforces `isRoleHierarchyValid` before renaming a member.
- **Shutdown timer hygiene (`src/services/discordAutomod/autoSync.ts`, `src/main.ts`):** Added `cancelAll()` and `stopNativeAutoSync()` to cancel pending debounced Discord AutoMod sync timers during graceful shutdown, and bounded `aegisFramework.unload()` with `timeoutMs: 5_000`.

### Removed
- **Unused AegisDB subsystem & deprecated `rustBackend` aliases:** Removed the disabled-by-default `src/database/aegisDb/` embedded database, `src/database/aegisDbClient.ts`, `src/services/aegisMirror.ts`, `src/config/aegisDbSwitch.ts`, `/api/backend/stats`, and the deprecated `rustBackend` fields on `/health` and `/api/stats`. MongoDB remains the single authoritative store (`constantTimeEquals` moved to `src/utils/timingSafe.ts` and `MODERATION_ACTIONS` moved into `src/services/moderationCases.ts`).
- Removed the legacy `mythicalpluginmk3` package dependency in favour of `djs-plugin`.

## [4.8.0] - 2026-12-19

### In short

- Vote for Thalor on top.gg with the new `/vote` command: the vote link, when you can vote again, your streak and your coin bonus.
- Each vote earns coins (200, 400 on top.gg weekends, up to +50% for a streak). Press **Claim here** on `/vote` to add them in that server.
- `/vote reminder:on` DMs you when you can vote again; after a vote Thalor DMs a thank-you. Staff can turn bonuses off with `/economy config vote_bonus:false`.
- Thalor posts its server count to top.gg, and top.gg's vote webhook is never slowed down by the website's rate limit.
- Startup checks more settings and warns about risky ones; a failed database connection now goes through the normal startup error report.
- Contributors no longer add a DCO sign-off; CONTRIBUTING.md now has short proprietary contributor terms.
- A refreshed website (Website 1.0.0) with a new Vote page and a Website tab on the changelog pages; every address still works.
- Dashboard 3.1.0: new Votes and Mod team pages, a settings search, overview Shortcuts and a bottom bar on phones.

New: one command (`/vote`, with a `reminder` option), one `/economy config` option (`vote_bonus`), two database collections (`topggvotes`, `topggvotereminders`), two optional environment variables (`TOPGG_VOTE_COINS`, `TOPGG_VOTE_WEEKEND_MULTIPLIER`) and startup checks for eight existing optional ones. No existing cookie, database name or domain changes, and no new dependencies. Dashboard 3.1.0 (two new pages, settings search, overview Shortcuts and a phone bottom bar; see `DASHBOARD_CHANGELOG.md`). The vote features need `TOPGG_WEBHOOK_AUTH` (votes) and `TOPGG_TOKEN` (server count) on the host; without them the bot runs as before.

### Added
- `/vote` (`src/commands/general/vote.ts`), in servers and in DMs, visible only to you: a "Vote on top.gg" link button (`https://top.gg/bot/<bot id>/vote`), when you last voted and can vote again (top.gg allows one vote every 12 hours), your vote count, your streak and best streak, whether reminders are on, and the perk. It never claims anything by itself.
- "Claim here" button on `/vote` (`handleClaimPress` in `src/bot/interactions/topgg.ts`, `src/services/topggClaim.ts`), shown only when you have an unclaimed bonus and the server's economy and vote bonus are on; only you can press it. The press is routed by the persistent component router (`topggRoutes`, customId `topggclaim_<user id>`, registered in `componentRoutes` in `src/bot/interactions/index.ts` with the owner's approval), so the button keeps working after a restart. The interim 10-minute listener on the `/vote` reply (`CLAIM_COLLECT_MS`) was removed in the same release, so a press is never handled twice. An older button answers "run the command again". The claim is atomic, so a double press or two servers at once pay once. A full wallet, the economy turned off, or vote bonuses turned off in that server leave the bonus waiting and say so.
- Vote streaks (`src/services/topggStreaks.ts`): a vote within 24 hours of becoming able to vote again (at most 36 hours after the last vote) continues the streak; later, it starts again at 1. Each vote in a row after the first adds 10% of the base perk (`TOPGG_VOTE_COINS`, not the weekend amount), up to +50%. The streak and best streak are stored with the vote.
- Vote reminders (`src/services/topggReminders.ts`): `/vote reminder:on` and `/vote reminder:off`. The 5-minute scan starts from `initTopGG` (which startup already calls) and stops with `stopTopGG`. With reminders on, each vote schedules a DM for when you can vote again; one scan every 5 minutes sends what is due, so there is no per-user timer and nothing is lost on a restart. Each reminder is claimed atomically before it is sent, so it goes out once. Best effort: a reminder more than 12 hours late is dropped, and 3 undelivered DMs in a row turn reminders off.
- Per-server staff switch for vote bonuses: `/economy config vote_bonus:true|false` (on by default), shown in the `/economy config` summary. Off means members can't claim vote bonuses in that server; the economy and everything else stay on. Also switchable on the dashboard's Votes page; economy settings saves on the dashboard leave it unchanged.
- top.gg vote webhook at `POST /webhooks/topgg` (`src/web/topggWebhook.ts`), registered next to the Stripe webhook before the `/api` rate limiter, so top.gg's deliveries and retries are never answered 429. It answers 503 until `TOPGG_WEBHOOK_AUTH` is set and 401 unless the Authorization header matches it (constant-time comparison). Test votes from top.gg's Test button are acknowledged and logged, never stored. A repeat delivery of the same vote (within 6 hours) answers 200 and changes nothing; a storage failure answers 500 so top.gg retries.
- Thank-you DM after a vote (only if your DMs are open): the bonus and how to claim it (`/vote`, then **Claim here**), your streak, when you can vote again, and how to turn on reminders.
- Voter perk (`src/services/topggVotes.ts`): `TOPGG_VOTE_COINS` coins per vote (default 200; `0` turns the perk and the streak bonus off) times `TOPGG_VOTE_WEEKEND_MULTIPLIER` on top.gg weekends (default 2; `1` turns the weekend bonus off; at most 5), plus the streak bonus. Bonuses do not stack: a new vote replaces an unclaimed one. Each bonus is paid once, into one server, through the economy's normal wallet credit, and appears in `/transactions` as "top.gg vote" (in the earnings filter). Both variables are checked at startup like the others.
- `TopggVote` model (`src/database/topggVoteModels.ts`, collection `topggvotes`): per voter, the last vote time, vote count, weekend flag, streak, best streak and bonus state, deleted automatically 90 days after the last vote. `TopggVoteReminder` (collection `topggvotereminders`): per user who turned reminders on, when the next one is due and how many DMs in a row failed; deleted when turned off, after 3 undelivered DMs, or 90 days after the last vote or change. Both are on the privacy page and in the data-deletion registry (not server-scoped).
- Tests: `tests/webRateLimits.test.ts` (both top.gg webhook paths: 503 without `TOPGG_WEBHOOK_AUTH`, 401 on a bad header, 130 deliveries never throttled while the rest of `/api` is), `tests/topgg.test.ts` (stats poster with a mocked fetch, Retry-After and backoff; webhook auth, test votes, idempotency, storage failures, the thank-you DM and the legacy path warning), `tests/topggVoteClaim.test.ts` (the claim button and the `/vote` reply's own listener: double-claim race, wrong user, economy off, vote bonus off, full wallet; `/vote` and `/vote reminder`; the staff switch) and `tests/topggReminders.test.ts` (the reminder scan and the streak math).
- Startup checks (`ENV_SCHEMA` in `src/config/env.ts`) for optional variables that were read without being checked: `TOPGG_TOKEN` (no spaces, quotes or line breaks), `TOPGG_WEBHOOK_AUTH` and `METRICS_SECRET` (no surrounding quotes or line breaks), `DISCORD_CLEAR_GUILD_IDS` (comma-separated Discord IDs), `JOIN_WELCOME` (on/off, true/false, 1/0, yes/no, enabled/disabled), `CONTACT_EMAIL` (an email address), `AEGIS_DB_PATH` (a path, not a URL) and `BETA_GUILD_ID` (a Discord ID). Unset is fine; a malformed value is listed in the one `EnvValidationError` with the others, never with its value.
- Startup warnings (`envWarnings`): with `BOT_ENV=production` and neither `BOT_OWNER_IDS` nor `DISCORD_OWNER_ID` set, a warning that the built-in owner (`DEFAULT_BOT_OWNER_ID`) can run `/developer` and `/sync` (the fallback itself stays; the official deployment relies on it); `SECURITY:` warnings when `METRICS_SECRET` is shorter than 16 characters (`/metrics` stays off) or `TOPGG_WEBHOOK_AUTH` is shorter than 16. `hasConfiguredOwner()` in `src/config/env.ts`.
- An info line when release notes look for `#changelog` in the support server because `RELEASE_ANNOUNCE_CHANNEL_ID` is unset.
- Dockerfile `HEALTHCHECK`: `GET http://127.0.0.1:<PORT>/health` (`PORT`, default 3000) every 60 seconds with node's built-in `fetch` (no curl in the image), 5-second timeout, 60-second start period, 3 retries.
- Tests: `tests/envValidation48.test.ts` (the new rules and warnings, and the live FadeHost variable set still validating) and `tests/mongoConnect.test.ts`.

- Website 1.0.0 (see `/changelog/website` and `WEBSITE_CHANGELOG.md`): a design layer for the public site (`/assets/site-v2.css`, `src/web/theme/siteV2.ts`, linked after `/assets/site.css` on public pages only), a `/vote` page (`src/web/pages/vote.ts`) built from the same perk and streak settings as `/vote`, a numbers row in the home hero, and a Website changelog type: `WEBSITE_CHANGELOG.md`, `/changelog/website`, a Website tab in the changelog product switch, `website` in `/changelog.json`, and `WEBSITE_VERSION` (1.0.0) in `src/version.ts`, checked by `npm run check:versions` against the README and the newest release. No route was removed or renamed (`tests/website100.test.ts`).
- `FRAMEWORK_CHANGELOG.md` (`/changelog/framework`): MythicalPluginMk3 0.6.0 (2026-12-18), as published upstream, with a note that Thalor 4.8.0 still runs 0.5.0, and a paragraph on how Thalor uses 0.5.0 (plugin health on `/health` and `/developer stats`, shutdown draining).

### Changed
- top.gg server-count posting (`src/services/topgg.ts`) rewritten: posts when the bot is ready and then about every 30 minutes, adds `shard_id` and `shard_count` when the bot runs sharded, waits for top.gg's Retry-After on 429, backs off exponentially (1 minute up to 30) on other errors, times out each request after 15 seconds and never throws. `stopTopGG()` is exported and stops the poster and the reminder scan; `src/main.ts` now runs it ("top.gg stats") and `stopVoteReminders()` ("vote reminders") as shutdown steps, before the Discord client disconnects (the timers are unref'd too, so they never hold the process open). Without `TOPGG_TOKEN` it logs one line and stays off.
- The Top.gg webhook handler moved from `src/web/apiRoutes.ts` to `src/web/topggWebhook.ts`. It used to only log the vote.
- Privacy policy (last updated December 13, 2026): the stored top.gg vote record (with the streak), the vote reminder setting, vote bonuses in the economy history, the per-server vote bonus switch, and the thank-you and reminder DMs.
- README, `DEPLOYMENT.md`, `.env.example`, `SECURITY.md` and `docs/DOMAIN_MOVE.md`: the new variables and the top.gg webhook setup (URL `https://aegis-d7af.fadehost.app/webhooks/topgg`).
- Dashboard 3.1.0 (see `DASHBOARD_CHANGELOG.md`): the Economy page labels vote bonuses "top.gg vote" in the transaction list; new Votes page (`/dashboard/<server>/votes`: claims, coins and voters over 30 days, claims per day, a streak leaderboard and the server's vote bonus switch) and Mod team page (`/dashboard/<server>/modteam`: actions per moderator by type over 7, 30 or 90 days); settings search (`/dashboard/<server>/settings/search`, works without JavaScript, live results with it); a Shortcuts card on the overview; a bottom bar on phones. New `EconomyService.transactionsOfType` for the Votes page; no new dependencies.
- Features page: the "Coins, bank and rewards" card mentions the vote bonus, streaks and reminders and lists `/vote`.
- Deprecated: `POST /api/topgg/webhook`, the old top.gg webhook address. It still works, runs the same handler and is also outside the `/api` rate limit, but the first vote that arrives there after each start logs one warning asking to set the webhook URL on top.gg to `/webhooks/topgg`. It will be removed in a later release.
- `connectDatabase()` (`src/database/mongo.ts`) throws a `DatabaseConnectError` (with the connection hint and the original error as `cause`) instead of calling `process.exit(1)`; `main()`'s existing catch logs it as a fatal startup error and exits 1, so the host still restarts the process. It takes the URI and the connect function as optional arguments for tests.
- `CONTRIBUTING.md`: the DCO `Signed-off-by:` requirement is replaced by proprietary contributor terms (you have the right to submit; the contribution is licensed to the owner; no open-source grant). The pull request template and README follow. Closes #106. Deploys are described as manual, as they have been since 4.1.0.
- Comments that still described Fly.io now describe the current host (`src/config/env.ts`, `src/utils/logger.ts`, `src/web/health.ts`, `src/web/serverMiddleware.ts`, `docker/entrypoint.sh`, `Dockerfile`), and the workflow comments no longer say the repository is private (`.github/workflows/deploy-fadehost.yml`, `ci.yml`).
- `DEPLOYMENT.md` and `.env.example` describe the new checks and warnings.

### Fixed
- The older top.gg webhook address (`POST /api/topgg/webhook`) was registered after the `/api` rate limiter, so a burst of top.gg deliveries from its shared IPs could be answered 429 and delayed. Both webhook addresses are now registered before the limiter.
- `tests/premiumStripe.test.ts`: the "isPremium caches, honours grace" test anchored its clock to a fixed date while `premiumLimit()` reads the real clock, so it began failing on 2026-12-18 once the 3-day grace ran out (#127). It now uses the real clock.
- Startup no longer asks Discord for the guild commands of every server the bot is in when it connects (one REST call per server on every boot). The `ClientReady` cleanup in `src/main.ts` now runs only for the server IDs in `DISCORD_CLEAR_GUILD_IDS` and is skipped entirely when it is unset (`tests/readyGuildCleanup.test.ts`).

## [4.7.0] - 2026-12-16

### In short

- Thalor now runs on MythicalPluginMk3 0.5.0, the newest version of its plugin framework, installed from npm.
- `/ping` and `/channelinfo` work exactly as before; the framework upgrade brings its 0.3.0 to 0.5.0 bug fixes with it.
- `/health` reports whether the framework's plugins loaded, so a monitor can see a plugin that failed to start.
- Lower memory use on small hosts: Thalor now drops users it no longer needs from its cache every 30 minutes.

No command, option, permission, gateway intent, database, cookie, environment variable or domain changes. Dashboard stays at 3.0.0. No new dependencies: `mythicalpluginmk3` has none of its own.

### Added
- `/health` has a `plugins` field: `{ ok, total, loaded, failed, errors }` from the framework's `health()`, counts only (no plugin names or error text). `publicPluginHealth()` in `src/framework/aegis.ts`, passed to the API routes as the optional `plugins` dependency.
- `/developer stats` shows the framework's plugin health (`formatHealth`): each plugin's status, listeners, timers and errors.
- At startup, a plugin that fails to load is logged once as a `framework:` warning with the framework's own description of the problem.
- Tests: `tests/framework050.test.ts` (the installed framework version, plugin health on `/health`, the user sweeper).

### Changed
- `mythicalpluginmk3` goes from `github:watispro1/MythicalPluginMk3#v0.2.0` to `^0.5.0` from npm (locked to 0.5.0 in `package-lock.json`). Nothing Thalor uses was removed or renamed between 0.2.0 and 0.5.0, so no plugin or bridge code had to change. Hot reload (`reloadPlugin`) is not used.
- Memory: `client.users` is swept every 30 minutes (`users` in `BOT_SWEEPERS`, `src/bot/cacheOptions.ts`), keeping only Thalor's own user. The user cache had no limit, so every message author and member seen since the last restart stayed in it. Every read of the cache already falls back to fetching the user. The memory guard also clears it, next to cached messages and trust scores, past 80% of the host's limit.
- `FRAMEWORK_CHANGELOG.md` says Thalor runs 0.5.0 since 4.7.0.

### Fixed
- Framework fixes picked up from 0.3.0 to 0.5.0 (see `/changelog/framework`): `unload()` at shutdown now waits for running plugin handlers and no longer runs `onUnload` for a plugin whose `onLoad` failed; a plugin that failed to load no longer receives events; `safeReply` after a button's `deferUpdate()` sends a private follow-up instead of overwriting the message; list and record config defaults can no longer be changed by one server for every other.

## [4.6.1] - 2026-12-12

### In short

- The framework changelog (`/changelog/framework`) now covers MythicalPluginMk3 0.3.0 to 0.5.0, including hot reload, plugin health and a test harness.
- The web dashboard is redesigned (dashboard 3.0.0): a sidebar grouped by job, a server home with quick on/off switches, and phone-friendly controls.
- Nothing changes in Discord: commands, permissions and stored data are exactly as in 4.6.0.

Website and dashboard only: no command, option, permission, database, cookie, environment variable or domain changes, and the bot behaves exactly as in 4.6.0. Thalor itself still runs MythicalPluginMk3 0.2.0; this release only updates the changelog the site shows.

### Changed
- `FRAMEWORK_CHANGELOG.md` brought up to date with the framework's own `CHANGELOG.md`: adds 0.3.0 (2026-12-07), 0.4.0 (2026-12-09), 0.4.1 (2026-12-10, first npm release) and 0.5.0 (2026-12-12), with links to the npm packages and the v0.5.0 GitHub release, and a line saying Thalor still runs 0.2.0.
- Dashboard 3.0.0 (see `DASHBOARD_CHANGELOG.md`).

## [4.6.0] - 2026-12-12

### In short

- The website has a new look: a stronger home page with clear Add to Discord, Open dashboard and support server buttons, and a section on what sets Thalor apart.
- A simpler header (Features, Commands, Docs, Pricing, plus Help and Updates menus) and a tidier footer with Product, Help, Updates and Legal columns.
- Every main page ends with the same short call to action, and the Pricing page is rewritten in plain words with accurate claims.
- Short links: `/discord` opens the support server, `/docs/quickstart` (or any guide section) jumps to it, and `/plans` and `/upgrade` go to Pricing.
- The stylesheet is about a fifth smaller to download, and tap targets in the menus and on the home page are at least 44px.

Website only: no command, option, permission, database, cookie, environment variable or domain changes, and the bot behaves exactly as in 4.5.0. Dashboard stays at 2.6.0. No page was removed, so every existing link (including `/docs#…` anchors) still works.

### Added
- Home page sections "What sets it apart" (Incident Mode, Trust Score and the web dashboard, from `HEADLINE` in `src/web/pages/featuresData.ts`) and a closing call to action; a "Join the support server" link in the hero.
- `src/web/theme/home.ts` (`cssHome`): the home page styles and the shared closing call to action (`.end-note`), mobile first (one column up to 720px, hero beside its Discord example from 960px).
- `src/web/theme/minify.ts`: a conservative CSS minifier (comments and extra whitespace only; quoted strings and spaces next to colons are left alone). `/assets/site.css` is served minified, about 19% smaller gzipped; `npm run preview:site` writes the same file.
- Redirects in `src/web/siteRoutes.ts`: `/discord` and `/support-server` (302 to the support server invite, or `/support` without one), `/docs/quickstart` and any other section name (301 to `/docs#quickstart`), and `/plans` and `/upgrade` (301 to `/pricing`).
- The mobile menu gains a "Join the support server" button next to Add to Discord and Open dashboard.
- `npm run preview:site` also writes `/pricing`, `/premium`, `/why` and `/roadmap`.
- Tests: `tests/siteRevamp46.test.ts` (header, footer, home calls to action, closing call to action, the redirects and the minifier).

### Changed
- Header: Features, Commands, Docs and Pricing, then a Help menu (Fix a problem, Status, Support server guide, Why Thalor, the support server) and an Updates menu; search, the theme picker, "Dashboard" and "Add to Discord" on the right. The header is a `<header>` landmark and stays on screen while scrolling. The dashboard's server picker, which uses the site header, gets the same menus.
- Footer: the brand with Add to Discord and Support server buttons and the version, RSS feed and status links, then labelled Product, Help, Updates (now with the release archive) and Legal columns, and one line of source and framework links.
- Home: a larger, tighter hero type scale, the "New in" line and the live status pill kept, compact feature cards with the command to try and a Guide link, and an accurate assurance line ("Free; Premium only raises limits").
- The closing call to action (`endNote` in `src/web/pages/shared.ts`) is a card with Add to Discord, Open dashboard and Support server, used on the home page, Pricing, Commands, Changelog, Roadmap, Troubleshooting and Why Thalor.
- Pricing: the heading is "Pricing", the table is "Free and Premium limits" with Limit, Free and Premium columns, and the copy no longer claims a levelling system (the economy has work levels) or "100%" wording; links to the Premium page.
- Public pages keep a stacked section heading even where a dashboard rule made it a row; the brand mark's fallback letter is "T"; the Discord example avatar on the home page reads "T".
- Help menu links, the live status pill and the home page's secondary links are at least 44px tall.

### Removed
- The header's "More" menu (Why Thalor moved to Help; Privacy, Terms, Security and Refunds are in the footer).
- The footer's row of theme buttons (the header theme picker does the same), its "Back to top" link (the floating button does the same) and its "API" link.
- Home page and header styles that the new ones replace in `site.ts`, `simple.ts`, `showcase.ts`, `pages.ts`, `responsive.ts` and `base.ts`, including the unused `.hero` grid and `.footer-theme-btn` rules.

## [4.5.0] - 2026-12-12

### In short

- New opt-in `/antinuke`: when one account deletes channels or roles, bans or kicks too fast, Thalor removes its dangerous roles or times it out.
- A public support server guide at `/support`, and a changelog archive at `/changelog/archive` that searches every release.
- A banner on every page while `/status` is degraded, and the site search finds releases ("when did X ship").
- Error replies end with one "Fix this" link, `/help` opens with what you can run here, and the bot's status line rotates a help line.
- Spanish names and descriptions for `/ban`, `/kick`, `/warn`, `/timeout`, `/unban` and `/help`; English command names keep working.
- Self-hosters get an optional `/metrics` endpoint (set `METRICS_SECRET`); the site links the now-public source repository.
- The changelog pages fit phone screens, release-note tables show as real tables, and the framework website is linked across the site.

One new slash command (`/antinuke`, Manage Server to view, Administrator to change) and one new MongoDB collection (`AntiNukeConfig`). One new, optional environment variable (`METRICS_SECRET`); no cookie, database name or domain changes. Existing commands, options and subcommands are unchanged. Dashboard stays at 2.6.0.

No change to the invite permissions. Anti-nuke needs **View Audit Log**, which is not on the invite: `/antinuke status` says when it is missing. Thalor now also subscribes to the non-privileged `GuildModeration` gateway intent, which needs no Developer Portal change.

### Added
- `/antinuke enable|disable|status|limits|action` and `/antinuke whitelist add|remove` (`src/commands/automod/antinuke.ts`, helpers in `src/commands/automod/antinuke/views.ts`). Off by default for every server. Counts channel deletes, role deletes, bans and kicks per executor in a sliding window (default 3 within 10 seconds, 2–20 within 5–300 s) from audit log entries; at the threshold it removes the member's roles that grant Administrator, Manage Server, Manage Roles, Manage Channels, Manage Webhooks, Ban, Kick or Moderate Members (`strip`, the default), or times them out (`timeout`, 1–40,320 minutes, default 60), each falling back to the other when it cannot work. The owner, Thalor and up to 25 whitelisted members and 25 whitelisted roles are never acted on. One response per account per five minutes, posted to the mod log (or DMed to the owner when there is no log channel). `/antinuke status` needs Manage Server; every change needs Administrator and is posted to the mod log. Rules in `src/services/antiNukeLogic.ts`, the audit-log handler in `src/services/antiNukeService.ts`, the listener in `src/bot/events/antiNuke.ts`.
- MongoDB collection `AntiNukeConfig` (`src/database/featureModels.ts`), included in the server data purge and the in-memory purge step (`channelFeatureCache`).
- `GatewayIntentBits.GuildModeration` (not privileged) for audit log entries; View Audit Log is listed as an optional permission (`OPTIONAL_BOT_PERMISSIONS`).
- An "Anti-nuke" card on `/features` (Automod & Safety), an Anti-nuke section on `/docs` (`src/web/pages/docsAntiNuke.ts`), worked examples on `/commands`, and the permission audit entry.
- `/support` (`src/web/pages/support.ts`): the public sections of `server.md` (layout, joining and verifying, rules, getting help, links), rendered by `src/web/supportGuide.ts`; staff-only sections are left out. Linked from the footer, the site search and the 404 page.
- `/changelog/archive` (`src/web/pages/changelogArchive.ts`): every bot release in one table with its date, number of changes and first "In short" line, linked to its notes, and a full-text search over all release notes that works without JavaScript (`?q=`).
- A site-wide status banner (`src/web/statusBanner.ts`): one line under the header on every public page (not `/status` itself) while `/status` is degraded, in a major outage or under maintenance. The overall state is cached for 30 seconds, and a failed read keeps the last one.
- The site search indexes bot releases (`releasesSearchIndex` in `src/web/client/core.ts`), by version number or a word from their "In short" lines.
- `FAQPage` structured data for the FAQ blocks on `/`, `/pricing` and `/docs` (`faqPageLd` in `src/web/pages/shared.ts`).
- Optional `GET /metrics` (`src/web/metricsRoute.ts`, counters in `src/services/botMetrics.ts`): off (404) unless `METRICS_SECRET` is set to at least 16 characters; requests must send it as `Authorization: Bearer` or `x-metrics-secret` (401 otherwise, compared in constant time). Servers, members, shards, ping, uptime, and commands run, refused and failed overall and per command, plus component errors. JSON, or Prometheus text with `?format=prometheus`. Counts only; disallowed in `robots.txt`.
- Command localisation scaffolding (`src/commands/localizations.ts`): Spanish (`es-ES` and `es-419`) names, descriptions and option descriptions for `/ban`, `/kick`, `/warn`, `/timeout`, `/unban` and `/help`, added to the registration payload only. English names stay canonical, so interactions, links and existing usage are unchanged.
- Lint rule `thalor/no-client-template-literals` (`tools/eslint-rules/no-client-template-literals.cjs`) on the browser scripts in `src/web/client/` and `src/web/dashboard/client*.ts`: no template literals inside the `String.raw` browser scripts, and only `*_JSON` constants may be spliced in.
- `src/web/siteRouteTable.ts` (split out of `server.ts`): each public page with its sitemap priority and its real last-change date.
- The 404 page offers "Open an issue" and "Read the source"; the footer links "Thalor source on GitHub" and the Terms link the repository and its `LICENSE`.
- `/docs`: an "Edit this page" link (GitHub's editor, which opens a pull request) and a table of contents that stays on screen while scrolling on phones and closes after a jump.
- `src/web/changelogBlocks.ts`: tables and paragraphs indented under a changelog item after a blank line. A pipe table becomes a `<table>` in a `.table-wrap.cl-table`, and each body cell carries `data-label` with its column heading; pipes inside inline code stay in their cell.
- `src/web/theme/changelogMobile.ts`, loaded last: phone rules for `/changelog`, `/dashboard/changelog` and `/changelog/framework`.
- `FRAMEWORK_SITE_URL` (`src/web/layout.ts`) for https://watispro1.github.io/MythicalPluginMk3/, linked from the footer ("Framework website", next to "Framework on GitHub"), the header's Updates menu, `/changelog/framework`, `/docs`, `/terms` and `/why`.
- Tests: `tests/antiNuke.test.ts`, `tests/antiNukeCommand.test.ts`, `tests/siteReview45.test.ts` (sitemap dates, status banner, `/support`, the archive), `tests/botReview45.test.ts` (metrics, localisation, the lint rule, presence) and `tests/changelogMobile.test.ts`.

### Changed
- `sitemap.xml` gives each page its own `lastmod`: the newest release for pages built from the changelog, `LEGAL_LAST_UPDATED` for Terms and Privacy, a hand-kept date (`PAGE_UPDATED`) for the rest, and none for `/status`. It used to be the server start date for every page.
- The presence alternates every minute between the server and member counts and "Use /help · Support: <link>" (`src/bot/presence.ts`), re-sent each minute so Discord does not drop it.
- Error replies with a matching `/troubleshooting` section end with one "🔧 Fix this" link (`fixThisLine` in `src/utils/errorReport.ts`) instead of a "Step-by-step fix" line.
- `/help` opens with "Commands you can run here": how many of the commands this member can run in this server (or DMs), then where to start (`hereLine`).
- `npm run test:coverage` measures only files under `src/` (`--test-coverage-include`), so CI time stays predictable.
- The source repository is public to read: the layout, `/terms`, `/why`, the FAQ, `README.md`, `context.md` and `LICENSE` section 1 ("Source available, not open source") say so. The licence stays proprietary and `UNLICENSED`.
- AegisDB is described as experimental and off by default in `README.md`, `.env.example` and `/docs`; `/docs` also says one process handles up to about 2,500 servers before sharding is needed.
- Privacy Policy (last updated December 12, 2026): the moderation (audit log) events, in-memory anti-nuke counting, and the stored anti-nuke settings.
- Anti-nuke and the changelog archive moved from the roadmap to shipped.
- Phones (640px and below): the product switch is a three-column grid of 48px tabs with the version under the name; feed links, "Copy link" and the no-JavaScript version list are at least 44px tall; the dots between feed links are dropped so a wrapped row leaves none dangling; lists indent less.
- Tables under a change are a normal grid on wide screens and one bordered card per row on phones, each value under its column name.
- `sectionKind` reads the change types from `CHANGE_KINDS` instead of one `if` per type.

### Fixed
- `README.md` said `BOT_ENV` was not used by any feature; it sets the development rules for AegisDB and the startup summary, and now says so.
- Public pages and notes still called the repository private and never linked it.
- Long inline code such as `src/commands/moderation/timeout/logic.ts` and `POST /dashboard/:guildId/settings/automod` wraps, so the changelog pages no longer scroll sideways on phones (up to 249px too wide before).
- The 3.7.1 permission audit table showed as one long line of pipes and ended its list item; it is now a table, with the paragraph after it kept in the same change.
- The changelog toolbar drew a solid dark block on the Glass theme's gradient on phones, where it is not sticky; it is now transparent there.

### Removed
- `fly.toml` (Fly.io is no longer used; production runs on FadeHost), and the internal notes `QOL_NOTES_SITE.md`, `QOL_NOTES_DASHBOARD.md` and `todo.md`. The open DCO question is linked from `CONTRIBUTING.md` (#106).

## [4.4.0] - 2026-12-09

### In short

- New opt-in tools: `/sticky` keeps a message at the bottom of a channel, `/autochannel` auto-threads or auto-publishes posts, `/dehoist` cleans hoisted names.
- Moderation fixes: `/massban` bans everyone in one request, and undoing a timeout also revokes its "+1h" extensions.
- The Commands page is rebuilt with search and filters, the Features page has ten areas, and the website starts in the Light theme.
- Dashboard sign-ins are safer (your session's Discord token is encrypted), and the activity log can be filtered by kind of change and member.
- Terms and Privacy links work again everywhere, and snoozing a reminder no longer fails on a slow database or makes two reminders.
- Thalor holds less in memory and writes less to the database: the page cache ignores tracking tags and shared rate limits are written in batches.

Three new slash commands (`/sticky`, `/autochannel`, `/dehoist`) and three new MongoDB collections; no environment variable, cookie or domain changes. Released alongside dashboard 2.6.0; the details are in `DASHBOARD_CHANGELOG.md`.

No change to the invite permissions. Auto-thread channels need **Create Public Threads**, which is not on the invite; `/autochannel thread add` checks for it in the channel and says how to grant it.

### Added
- `src/web/dashboard/tokenCrypto.ts`: AES-256-GCM sealing for the Discord access token in a dashboard session, keyed by HKDF-SHA256 from the raw session ID salted with `DASHBOARD_SESSION_SECRET`.
- `runMassBan` (`src/services/massBan.ts`) and `TimeoutActionState` (`src/commands/moderation/timeout/logic.ts`), with tests in `tests/botBackendFixes.test.ts`.
- `termsUrl()` and `privacyUrl()` in `src/config/links.ts` (optionally at a section anchor), used for the Terms and Privacy links built by the bot and the site.
- Dashboard activity filters: `?kind=` (Settings, Moderation, Messages, Community, Safety, Other) and `?user=` (a member ID) on `/dashboard/:guildId/activity`, filtered in the database query (`parseAuditFilter`, `auditKindPattern` in `src/web/dashboard/audit.ts`). `export.csv` applies the same filter and records it in the activity entry, and the pager keeps it.
- `docs/DOMAIN_MOVE.md`: what to change outside the code (Developer Portal Terms and Privacy URLs, bot lists, `SITE_URL`) when a Terms or Privacy link is dead.
- A coverage test for the Features page: every command in the registry (operator tools aside) must appear on a feature card, so the page cannot fall behind the bot.
- `/sticky set|remove|list` (Manage Messages, `src/commands/community/sticky.ts`): one sticky message per channel, as a card or plain text, re-posted at the bottom 8 seconds after the first new message and at most every 15 seconds per channel, with the previous copy deleted. Thalor's own posts and system messages never trigger a re-post, and a sticky never pings (`allowedMentions: { parse: [] }`). Capped by the new Premium limit `stickyMessages` (3 free, 10 Premium). Only the IDs of channels with a sticky are held in memory; the text is read from MongoDB when a re-post runs (`src/services/stickyService.ts`, `src/services/stickyLogic.ts`).
- `/autochannel thread add|remove`, `/autochannel publish add|remove` and `/autochannel list` (Manage Channels, `src/commands/automation/autochannel.ts`): auto-thread channels open a thread on each new message with a name template (`{user}`, `{content}`, `{date}`; mentions, links and markdown are stripped) and an archive time; auto-publish crossposts each new message in an announcement channel, staying inside Discord's 10 per channel per hour (`PublishLimiter`). Bot and webhook posts are skipped unless `include_bots` is set; Thalor's own messages are never handled. Up to 15 channels per server. Configured channels are held in memory, so other channels cost one map lookup (`src/services/autoChannelService.ts`, `src/services/autoChannelLogic.ts`).
- `/dehoist enable|disable|status|member|preview` (Manage Server, `src/commands/moderation/dehoist.ts`): when on, a member who joins or changes their name with a leading symbol or invisible character (zero-width spaces, Hangul fillers, the braille blank) gets a nickname without it, or the fallback name when nothing is left. Bots, the owner, staff with Manage Nicknames and members above Thalor's role are skipped. Settings are cached per server for a minute (`src/services/dehoistService.ts`, `src/services/dehoistLogic.ts`).
- New MongoDB collections `StickyMessage`, `AutoChannel` and `DehoistConfig` (`src/database/featureModels.ts`), registered in the server data purge with an in-memory purge step (`channelFeatureCache`). Gateway listeners for all three live in `src/bot/events/channelFeatures.ts`; deleting a channel removes its sticky and auto-channel settings.
- Create Public Threads is listed as an optional permission (`OPTIONAL_BOT_PERMISSIONS`) and on the docs page; the invite integer is unchanged.
- The Features page covers the new commands: a "Sticky messages and auto channels" card under Community (`/sticky`, `/autochannel`) and a "Name cleanup (dehoist)" card under Automod & Safety (`/dehoist`).

### Changed
- The public page cache (`src/web/pageCache.ts`, split out of `serverMiddleware.ts`, which still re-exports it) keys and renders each page from only the query parameters it reads (`/commands`: `q`, `cat`, `access`, `subs`, `auto`, `premium`; every other page: none), first value only, trimmed and length-capped, so `?utm_source=…`, `?fbclid=…` and junk parameters share one entry. It is also capped at 8 MB (HTML plus gzip) and sweeps expired entries on writes.
- Shared rate limits (`RATE_LIMIT_STORE=mongo`) no longer upsert on every request. Hits far below the limit are counted in memory and written in batches (a tenth of the limit, or every 2 s); within one batch of the limit every hit is written and checked against the shared total; once the total is over, the rest of the window is refused without writes. Each instance can let through at most one batch before it sees the shared total. A database failure answers from an in-memory count of every hit for 30 s.
- `/massban` uses Discord's bulk ban (`guild.bans.bulkCreate`) when Thalor has Ban Members and Manage Server, and falls back to one ban at a time (with progress) when it does not or the bulk call is refused. Each ban still gets its own case.
- `/commands` is generated from the command registry: grouped by category, each command a collapsible entry with who can use it, permissions, options, subcommands and Premium limits. Filters for search, category, who can use it and Premium limits work without JavaScript (query string `q`, `cat`, `access`, `subs`, `auto`, `premium`) and instantly with it; `/` focuses search and arrow keys move between commands. Every old `#cmd-<name>` and `#cmd-<name>-<sub>` anchor still resolves. Styles moved to `src/web/theme/commandsPage.ts`.
- `/features` is rebuilt around ten areas, each with cards that name their commands and dashboard page (`featuresData.ts`, styles in `src/web/theme/featuresPage.ts`).
- Light is the default site theme: `theme-init.js` and the theme picker use Light when nothing (or an unknown value) is saved, and follow the OS preference only when System is picked.
- `SITE_URL` pointing at a host that no longer answers (`DEAD_SITE_HOSTS`, currently `aegisdeno.fly.dev`) is ignored and the default address is used.
- `browsing-topics` dropped from the `Permissions-Policy` header (browsers warn on the unknown feature). The Content Security Policy is unchanged.

### Fixed
- Timeout Undo button: revokes the timeout's case and every "+1h" extension case made from the same buttons (they used to stay active and count toward history), and Undo and Extend presses run one at a time; a press after Undo is refused. Case History never waits behind them.
- Premium cache race: a lookup that started before a Stripe webhook cleared a server's cached answer no longer stores the stale answer for `PREMIUM_CACHE_MS`; concurrent lookups for one server share one read; an entitlement that moves to another server clears the old server's answer too.
- `TtlCache` kept expired entries until the cache was full (only a read of the same key dropped one). It now sweeps them at most once per TTL on writes. The `/unban` ban-list cache keeps at most 25 servers' lists (it was 500, each up to 1,000 bans).
- Gateway dedupe (`isDuplicateEvent`): edit keys holding a whole message are stored as a short hash, each key keeps its own expiry (a longer `ttlMs` used to be swept after 60 s), and both dedupe maps are capped at 50,000 keys.
- Reminder snooze acknowledges the press before reading and saving reminders (it could miss Discord's 3 seconds and show "This interaction failed" while still saving), and keeps the message locked for a minute after a saved snooze so a second press cannot add a second reminder.
- The in-memory dashboard `RateLimiter` evicts the least recently seen client when full instead of scanning every key on each new client.
- The database ping on `/status` clears its 2-second timer when the ping answers.
- Privacy page on phones: the data retention table becomes one card per record instead of a table that scrolled sideways.
- "an Thalor" corrected to "a Thalor" in the status page, the dashboard settings import and its errors.
- The changelog loader leaves out the pending section at the top (work merged but not yet released), so the public changelog page shows only shipped releases.

### Removed
- Dead CSS for the old Commands and Features layouts and other unused rules in `src/web/theme/`.

### Security
- Discord OAuth access tokens are no longer stored in plain text in `dashboardsessions`. A copy of the collection cannot be decrypted without the visitor's session cookie and the server's secret; a tampered or undecryptable token ends that session (the visitor signs in again). Sessions saved before this change keep working until they expire. The token never reaches the browser, and the cookie is unchanged.

## [4.3.0] - 2026-12-09

### In short

- Aegis is now Thalor: the bot's replies, the website, the dashboard and the docs use the new name. Commands and settings are unchanged.
- The database survives crashes better: damaged log lines are set aside instead of losing later writes, and three snapshots are kept as backups.
- Moderation fixes: ban, kick and timeout prompts survive a slow Discord, warn buttons answer in time, and role panels refuse staff roles.
- Premium is safer: an unpaid website checkout no longer turns Premium on, and a late Stripe update can no longer switch paid Premium off.
- Thalor uses less memory on small hosts: it trims caches near the memory limit, and DMs to ModMail no longer look you up in every server.

The rename keeps slash command names, environment variables, dashboard cookies,
stored data, database names and the web address as they were. Discord AutoMod rules
named `Aegis: …`, the `aegis help` trigger and the "Aegis Blue" colour name are still
recognised. Releases below keep the name they shipped under. No slash command
changes and no new bot permissions. Dashboard stays at 2.5.0.

### Added
- Memory guard for 256 MB hosts (`src/utils/memoryGuard.ts`): reads the container limit (cgroup v2 `memory.max`, then cgroup v1), and past 80% of it drops cached messages and trust scores (both rebuilt on demand) and logs a `memory:` warning at most every 10 minutes. At startup it warns, with the right `--max-old-space-size`, when V8's heap limit is above 75% of the container limit. `DEPLOYMENT.md` recommends `NODE_OPTIONS="--max-old-space-size=192"` on the FadeHost free plan.
- AegisDB guild index: `prefixScan` with a guild-scoped prefix (`case:<guildId>:`, `eco:<guildId>:`) reads only that guild's keys, so `listCases`, the leaderboard and the server purge no longer scan every key in the collection. New `guildKeys()` and `guildIds()` on the engine; `purgeAegisGuild` and `aegisGuildIds` use them and still fall back to a scan for an engine without them.
- CI: a `docker` job builds the production image and checks it starts as the `node` user, and a format ratchet (`npm run format:check:changed`, `scripts/format-changed.sh`) fails when a pull request adds an unformatted file or un-formats a file that was formatted. `npm run format:check` still reports the older drift.

### Changed
- Renamed from Aegis to Thalor in user-facing text: bot replies, embeds, footers and command descriptions, the website (copy, titles, meta and OG tags, badges), the dashboard and the docs. The package is now `thalor-discord-bot`. `AEGIS_*` variables, internal identifiers, cookies (`aegis_dash`, `aegis-theme`, …), database names, storage keys, domains, historical changelog entries and slash command names are unchanged.
- AegisDB compaction streams the snapshot to disk one record at a time (`snapshotJsonChunks`, `writeChunksAtomic`) instead of copying the whole database and building one JSON string, so it no longer doubles memory use. The file is byte-for-byte what `JSON.stringify` wrote before.
- ModMail looks up the servers a member shares with Thalor within a budget (`src/services/modmailEligibility.ts`): cached members first, at most 10 member fetches per DM and 60 per minute across all DMs, a 2-minute answer per member and a 10-minute "not a member" per server. An answer cut short is used for that DM but not remembered.
- Stripe webhook events for the same subscription are applied one at a time (`serializeByKey`), so two arriving together can no longer both start from the same stored entitlement.
- The Docker entrypoint only changes the owner of files under `/data` that the `node` user does not already own, instead of a recursive `chown` on every boot.

### Fixed
- AegisDB WAL corruption: only a torn final line (no newline) is truncated. A malformed line in the middle is logged, the WAL is first copied to `ts-wal.jsonl.corrupt-<ts>`, and the line is skipped so every later write is still replayed.
- AegisDB snapshot backups: each compaction writes `ts-snapshot.<ts>.json` and the newest three are kept; startup falls back loudly to the newest one that parses instead of refusing to start or starting empty.
- AegisDB idle compaction: the 5-minute compaction is skipped when the WAL is empty, so an idle bot no longer rotates good snapshots out for identical copies.
- Safe shutdown: the Mongo close (5 s) and the AegisDB mirror drain (4 s) are capped inside the 20 s shutdown deadline, so the engine always gets to checkpoint and close its WAL; the deadline and step timers stay referenced so a hung step still times out. `fly.toml` (for Fly deployments) stops with SIGTERM and a 30 s `kill_timeout`.
- Moderation prompts (ban, kick, timeout, softban) defer privately up front, and `replyEphemeralPrompt` accepts the `Message` the slow-command guard's follow-up returns, so their confirm buttons keep working when Discord is slow.
- Role panels, the verified role and the welcome auto-role refuse roles with staff permissions (the economy shop's `dangerousPermissionNames` list: Administrator, Manage Server, Ban Members and the like), when the role is chosen and again when it would be granted. A panel click can still take such a role away.
- `/warn` quick-action buttons (undo, 10-minute timeout) call `deferUpdate` right after the moderator check, so database and Discord lookups can no longer run past the three-second deadline.
- `/case edit` and `/case delete`: only the case's moderator, someone who outranks them, the owner or Manage Server may change a case (delete still needs Administrator too). Deletes go through `deleteModerationCase`, which mirrors the delete to AegisDB and refreshes the member's trust score.
- A routed button or menu that fails after acknowledging answers with an ephemeral follow-up instead of overwriting the public message (a suggestion, a poll).
- Escalation applies the highest step at or below the member's active warnings that is above every step already applied, instead of firing only on an exact match; a step is never repeated or followed by a lower one. It checks the member is moderatable, kickable or bannable first and skips the step when not.
- `TtlCache` kept a counter for every key ever deleted (for example every closed ModMail thread) and never pruned it. A load now stores its value only while it is still the registered load for its key, with the same protection against stale data and no per-key leftovers.
- Stripe: a late `customer.subscription.created` with status `incomplete` (the same second as the update that activated it, or a redelivery) no longer switches a paid server's Premium off. Stripe never moves a subscription back to incomplete, so it is ignored once the entitlement has moved on.

### Security
- An unpaid website checkout (`payment_status` `unpaid`, a delayed payment method) no longer unlocks Premium; it is recorded as incomplete until `checkout.session.async_payment_succeeded`.
- Dashboard case edit and revoke need Moderate Members as well as Manage Server.
- The Stripe webhook is exempt from the `/api` rate limiter and keeps its own 256 KB body limit, so Stripe's retries are never refused.
- IPv6 clients are rate-limited per /64 instead of per address, closing the dodge of rotating addresses inside one allocation; the `/api` limiter stays bounded without scanning on every request.
- Dashboard forms check the session before parsing the body.
- Stripe events are idempotent: each is claimed on the unique event-ID index before it is applied, and the claim is released if applying fails so Stripe's retry is applied.
- Lint tooling: `minimatch` 11.0.9 → 11.0.12 in `tools/lint` (GHSA-3924-r96c-gp9w, low; development only).

## [4.2.0] - 2026-12-07

### In short

- Over 190 quality-of-life improvements across bot commands, the public website, the web dashboard, and startup reliability.
- Moderation replies show member history, logs include copyable IDs and jump links, and `/diagnostics` and `/help` are easier to act on.
- The public site adds a changelog type filter and version jump, Premium limits filter on `/commands`, light print styles, and smarter 404 guesses.
- The dashboard (2.5.0) adds return-to-page login, offline/session banners, in-server 404s, activity CSV export, and transcript downloads.
- Cleanup: package renamed to `aegis-discord-bot`, `rustClient` renamed to `aegisDbClient`, AegisDB mirror off by default, and graceful shutdown.

No new bot permissions and no breaking command changes. Dashboard bumped to 2.5.0.

### Added
- Bot command QoL (`QOL` pass, ~58 improvements): member history summaries in moderation results, copyable IDs and jump links in server logs, readable channel types and slowmode labels, friendlier duration/reminder formatting, actionable fix links and role-position checks in `/diagnostics`, and category/subcommand/did-you-mean upgrades in `/help`.
- Public site QoL (`QOL_NOTES_SITE.md`, 51 improvements): changelog type filter, URL-synced version jump, per-release copy link, `/commands` Premium limits filter with live chip counts and pin hints, Pricing/Premium limits built from `PREMIUM_LIMITS`, 404 docs-section and near-command guesses, light print palette, and full FAQ printing.
- Reliability & cleanup: `src/utils/startupHints.ts`, `src/web/closeServer.ts` graceful HTTP shutdown, startup env warnings, and extended retention/health fields.

### Changed
- Renamed package to `aegis-discord-bot` in `package.json`, `package-lock.json`, `README.md`, and docs.
- Renamed `src/database/rustClient.ts` to `src/database/aegisDbClient.ts` and turned the secondary AegisDB mirror off by default (`AEGIS_DB_ENABLED=false` unless opted in).
- Dashboard bumped to `2.5.0` (see `DASHBOARD_CHANGELOG.md`).

## [4.1.1] - 2026-12-04

### In short

- Glass theme: the Help, Updates and More menus are frosted glass now, not see-through, and fade in instead of glitching.
- Fix a problem has new Logging and Aegis Premium and billing sections, plus a fix for running out of memory on small hosts.
- The guides have an Aegis Premium section: price, what it raises, buying in Discord or on the website, and cancelling or refunds.
- What's next lists Premium as shipped and adds anti-nuke protection, scam link blocking and a changelog archive to the plans.
- Why Aegis names the $4.99 price and both ways to buy; its comparison table gains two rows.

No slash command changes and no new bot permissions. Dashboard stays at 2.4.0.

### Added
- Troubleshooting groups `cat-logging` (uncached edit/delete logs, nothing in the log channel) and `cat-premium` (no "Pay on the website" button, paid but not showing, cancel/card/refund), and a self-hosting fix for memory (`AEGIS_DB_ENABLED=false`, Presence intent off). Cache numbers come from `src/bot/cacheOptions.ts`, the price from `PREMIUM_PRICE_LABEL` and the refund window from `WEB_REFUND_DAYS`.
- Docs section `#premium` (Reference group) built from `premiumBenefitLines()` and `HOW_TO_SUBSCRIBE_HTML`; the Logging section explains uncached messages; Self-hosting documents `AEGIS_DB_ENABLED`, `DISCORD_PREMIUM_SKU_ID` and the four `STRIPE_*` settings.
- `PREMIUM_SHIPPED` in `src/web/pages/roadmap.ts`: listed first under Shipped (linked to 4.1.0) when Premium is on sale. New planned items: Anti-nuke protection, Scam link blocking, Changelog archive.
- Two rows in `WHY_ROWS` (paywalled core features, online-status collection).

### Fixed
- Glass theme header dropdowns (`.nav-dropdown-menu`) used the translucent resting surface with no blur, so page content showed through the open menu. They now use the overlay material (`--glass-strong`, sheen, rim, 18px radius), blurred on desktop only inside `@supports`, opaque without backdrop-filter and solid under prefers-reduced-transparency. The open toggle keeps its pill, the tap highlight and mouse focus ring are gone, and the menu fades in (no animation under prefers-reduced-motion). In the phone menu sheet the dropdown stays flat and unblurred, since a blur nested in the blurred sheet does not render.

## [4.1.0] - 2026-12-04

### In short

- Aegis Premium can be bought on the website again, next to the Discord subscription: "Subscribe in Discord" or "Pay on the website".
- Premium is now $4.99 a month either way, matching the Discord price.
- Either route gives the server Premium; website buyers manage or cancel from the server's Premium page on the dashboard.
- Each option only shows when it is set up, and missing Stripe settings never stop the bot from starting.
- The Refund Policy, Terms and Privacy Policy describe both routes (updated December 4, 2026).

No slash command definitions changed and no new bot permissions. Dashboard bumped to 2.4.0. Web checkout turns on when STRIPE_SECRET_KEY, STRIPE_PUBLISHABLE_KEY, STRIPE_PRICE_ID and STRIPE_WEBHOOK_SECRET are all set and valid.

### Added
- Stripe web checkout for Aegis Premium next to the Discord in-app subscription (reverses PR #77). `webCheckoutEnabled()` in `src/config/stripe.ts` is true exactly when `readStripeConfig()` returns a full, valid config; the `WEB_CHECKOUT_ENABLED` constant is gone.
- `premiumPurchaseOptions()` and `stripeEnvWarnings()` in `src/config/stripe.ts`; `premiumOffered()` is true when either route is configured.
- "Pay on the website" on `/premium` and `/pricing` (to the dashboard), on the dashboard Premium page (a form POST that answers with a 303 to Stripe's hosted checkout, no Stripe.js) and as a link button on the `/premium` command, each hidden when web checkout is off.
- `checkoutUrl()` in `src/services/stripeApi.ts`: the checkout redirect only goes to `https://checkout.stripe.com`.
- `premium-already` dashboard notice: a server that already has Premium can't start a second checkout.

### Changed
- `PREMIUM_PRICE_LABEL` is "$4.99 / month" (Discord SKU and Stripe price are both USD 4.99/month), and the manage/cancel benefit line covers both routes.
- Shared billing copy (`src/web/pages/billingCopy.ts`) describes both routes: `premiumCtaHtml()`, `webBillingHtml()`, `PAY_ON_WEBSITE_LABEL`; `billingStatusText()` takes whether each route is on sale.
- `/refunds`, `/terms` and `/privacy` describe Discord and website purchases, refunds and cancellation; legal pages re-dated to December 4, 2026.
- The Premium CSP adds `https://checkout.stripe.com` to `form-action` (still no Stripe.js, frames or payment feature).
- Startup env validation never fails on Stripe: absent, partial or malformed `STRIPE_*` values only keep web checkout off and are logged; `SITE_URL` is no longer required by Stripe.
- The website subscription's buyer always gets the Stripe billing-portal buttons, even when the server also has a Discord subscription.
- README, DEPLOYMENT.md and `.env.example` document both routes.

## [4.0.1] - 2026-12-04

### In short

- Aegis uses much less memory: it no longer asks Discord for member presences, and its message, member and reaction caches are capped.
- `/userinfo` no longer shows a Status or Activity line, which needed presence data (it showed most members as Offline).
- A failing event handler is now logged instead of restarting the whole bot.
- Self-hosters can run without the AegisDB mirror with `AEGIS_DB_ENABLED=false`; it stays on by default.
- The roadmap lists Daily quests, Buy more than one and Slots as shipped instead of planned.

No slash command changes and no new bot permissions. The Presence intent can be
turned off in the Developer Portal. Dashboard stays at 2.3.0.

### Added
- `AEGIS_DB_ENABLED` (`src/config/aegisDbSwitch.ts`): on unless set to `false`
  (also `0`, `off`, `no`). Off skips AegisDB entirely: no in-process engine
  (`startAegisBackend` is not called), no mirror writes (`mirrorToAegis` skips
  and counts them), no health probe, and `AEGIS_BACKEND_URL` is ignored.
  `/health` reports `aegisDbEnabled: false` without a `rustBackend` reading,
  `/api/backend/stats` answers `{ enabled: false }`, the status page leaves
  out the AegisDB component, server deletion and the retention sweep skip
  AegisDB, and `AEGIS_BACKEND_SECRET` is no longer required. Documented in
  `env.ts`, the README, `DEPLOYMENT.md` and `.env.example`.
- `safeListener(label, fn)` (`src/utils/safeListener.ts`): wraps an event
  listener so a throw or rejection is logged with its label and counted
  instead of becoming an unhandled rejection.
- `src/bot/cacheOptions.ts`: the client's intents, cache limits and sweepers
  in one place.
- A Shipped section on `/roadmap` that links each item to its release.

### Changed
- The client no longer requests the `GuildPresences` intent. The comment that
  said `setPresence` needs it was wrong: a bot's own presence needs no intent.
  The docs, README and `DEPLOYMENT.md` no longer ask self-hosters to turn it on,
  and the privacy policy no longer lists member presence events (re-dated
  December 4, 2026).
- discord.js caches are bounded with `Options.cacheWithLimits`: presences 0,
  reactions 0, 50 messages per channel, 200 members per guild (the bot's own
  member is always kept). Sweepers drop cached messages after 30 minutes and
  archived threads after an hour. Edit and delete logs, automod on edits and
  the starboard keep working through partials and fetches.
- The starboard reads star counts from the message Discord returns
  (`src/services/starboardReactions.ts`) instead of the reaction cache, and
  leaves a post unchanged when the message can't be read.
- `/roleinfo` lists a role's members from its full member fetch, not from the
  capped cache.
- Unhandled promise rejections are logged and counted, and the bot keeps
  running. Uncaught exceptions still log, set exit code 1 and shut down.
- Every async Discord event listener (`client.ts`, `serverLogs.ts`,
  Discord entitlements, the startup `clientReady`), collector `end` handler
  and giveaway timer is wrapped with `safeListener`, and collector `collect`
  handlers call `void guardCollect(...)`. The 91 `no-misused-promises`
  warnings are gone and the rule is an error again in `eslint.config.mjs`.
- `/roadmap`: Daily quests (`/quests`, 4.0.0), Buy more than one
  (`/shop buy quantity`, 3.14.0) and Slots minigame (`/gamble slots`, 3.8.0)
  moved from Planned to Shipped.

### Removed
- The `/userinfo` Status and Activity fields when there is no presence data,
  which is now always the case.

## [4.0.0] - 2026-12-04

### In short

- New `/quests` gives 3 daily economy quests (5 with Aegis Premium), verified from your transaction log so they can't be farmed.
- New `/trade` lets two members swap coins and shop items atomically with both-sides confirmation.
- Shop items now have rarity tiers (Common to Legendary), plus 3 new economy badges and a 7-day account-age rule on `/pay`.
- `/leaderboard` adds `work_xp`, `streak`, Premium `gambling` and `messages` boards, and an opted-in Global board (rebuilt every 15 min).
- Premium economy perks are enforced: up to 25% daily bonus, 5 daily quests, 2 extra leaderboard categories, and 1,000-entry transaction history.
- Duration autocomplete added to `/automation`, `/poll`, and `/incident`, and MythicalPluginMk3 updated to `v0.2.0`.

Slash command definitions changed (83 commands total, adding `/quests`, `/trade`, and updated `/leaderboard`, `/shop`, `/pay`, `/automation`, `/poll`, and `/incident` options). Dashboard bumped to 2.3.0.

### Added
- `/quests` (economy, Beta): daily economy quests evaluated from today's UTC transaction log (`src/services/economyQuests.ts`), capped at 3 free / 5 Premium, with atomic claim and cap protection.
- `/trade` (economy, Beta): player-to-player coin and item swaps (`src/services/economyTrade.ts`) with deterministic member-ordered locking, dual confirmation buttons, and full rollback on failure.
- Item rarity (`common` → `legendary`) on `/shop add` and `/shop edit`, shown in shop listings and backed by locked global net-worth unit values (`RARITY_INFO`).
- Three new economy badges (`quest_master`, `trader`, `legendary_owner`) in `src/services/economyProgress.ts`.
- Extended `/leaderboard`: `category` (`total`, `wallet`, `bank`, `work_xp`, `streak`, Premium-only `gambling` and `messages`), `scope` (`server` or opted-in `global` rebuilt every 15 minutes), and `hide_from_global` (`globalOptOut`).
- Anti-alt `/pay` Discord account-age gate (`payMinAccountDays`, default 7 days).
- Duration autocomplete (`buildDurationSuggestions`) on `/automation` (`in`, `interval`), `/poll` (`custom_duration`), and `/incident` (`duration`).
- Public `/changelog/framework` page and `scripts/sync-framework-changelog.ts` syncing `FRAMEWORK_CHANGELOG.md`.

### Changed
- Upgraded `mythicalpluginmk3` dependency to `github:watispro1/MythicalPluginMk3#v0.2.0`.
- Enforced Premium economy perks: +25% `/daily` bonus (`dailyBonusPercent`), 5 daily quests, 1,000-entry `/transactions` history, and 2 extra `/leaderboard` boards.
- Public site navigation updated with top-level Pricing, Help/Updates/More dropdowns, 8/12px corners matching the dashboard, cross-fade theme switching, Mode/Style theme picker + footer row, and `Members` metric on `/status`.

## [3.16.1] - 2026-12-01

### In short

- The economy is in open beta: free for every server, on by default, and marked [Beta] in Discord, /help, the dashboard and the features page.
- New `/profile` shows a member's net worth, rank, work level, streak, badges and, for yourself, the last 7 days.
- `/leaderboard` now says how far you are from the next place up.
- Economy amounts are checked again inside the database layer, and a late gambling win no longer frees up the next day's loss limit.
- `/poll` takes any length from 1 minute to 30 days with `custom_duration`.
- If a kick, ban or softban fails after the member was told by DM, the DM is taken back.
- Safer role checks in `/giveaway`, `/starboard ignore` and `/temprole`, and clearer `/help` and `/escalation` messages.
- Security and logging fixes: patched ws and lint tooling, and every boot logs the release check.

Slash command definitions changed (economy descriptions, the new `/profile`
command and `/poll custom_duration`); Aegis registers them again when it
starts. No new bot permissions. Dashboard stays at 2.2.0.

### Added
- `/profile [user] [private]` (economy, Beta): net worth and rank, wallet and
  bank, work level with the XP left to the next level, daily streak, badges
  earned and the next one to aim for, and items owned. On your own profile it
  adds the last 7 days: earned, spent, net, the top three sources of income
  and your gambling record. Other members' weekly history stays private, as
  with `/transactions`.
- `/leaderboard` footer shows the gap to the next place ("1,200 behind #3"
  or "Tied with #2").
- `/poll custom_duration:` accepts lengths like `90m` or `2d 12h`, from 1
  minute to 30 days, and wins over the preset `duration`.

### Changed
- The economy is in open beta and on by default. Before, "off" was the
  default and was saved along with any other economy setting, so every server
  starts the beta with it on; from now on, turning it off with
  `/economy toggle` or the dashboard is remembered as the server's choice
  (`staffTurnedOff`). Every
  economy command and subcommand description starts with "[Beta]", economy
  result embeds carry an "Economy Beta" footer, `/help` lists the category as
  Economy (Beta) with a note, and the docs and features page explain the
  beta. Gambling and `/rob` stay off until a server manager turns them on.
- `/help command:` shows a category's release stage ("ECONOMY (BETA)").
- `/escalation` failures say what to check next and clear any open prompt.
- `/ping` and `/channelinfo` run on the new plugin framework
  ([MythicalPluginMk3](https://github.com/watispro1/MythicalPluginMk3), installed
  from its v0.1.0 tag; Aegis's plugins are in `src/plugins/info`). Their Refresh and Overwrites
  buttons are versioned and keep working after a restart instead of expiring
  a minute or two after the last press; Overwrites now also checks that the person pressing it
  can see the channel.
- The Aegis source is no longer described as public; the plugin framework is
  the open-source part, published as MythicalPluginMk3 under MIT.
- CI runs on pull requests and on pushes to main, not on every branch push
  twice.
- The repository is private now. The site footer, docs, terms, 404 page,
  roadmap and changelog link the support server or MythicalPluginMk3 instead of
  GitHub issues and the source. Security reports go to support server staff,
  and security.txt points there. FadeHost runs uploaded code: the on-demand
  "FadeHost upload bundle" workflow and `scripts/fadehost-bundle.sh` build the
  zip, and the `fadehost-deploy` branch is no longer used.

### Fixed
- The economy store refuses negative, fractional, non-numeric and oversized amounts
  in every credit, debit and update, and `/pay`, staff give/take, deposit and
  withdraw refuse them before touching a balance, so no caller can mint
  coins by passing a negative amount. Paying yourself is refused by the
  service as well as the command.
- A gambling win settled after another bet had started a new UTC day lowered
  the new day's loss counter, giving extra room under the daily loss limit.
  Winnings now only offset the loss of the day the bet was placed on.
- `/kick`, `/ban` and `/softban` DM the member before acting; if Discord then
  refused the action, the member had still been told. The DM is now deleted
  when the action fails.
- `/giveaway start` accepted @everyone as the required role, and the same
  role as both required and bonus role. Both are refused with an explanation.
- `/starboard ignore` could add @everyone, which kept every message off the
  starboard. It is refused (removing it still works).
- `/temprole add` and `remove` only checked the role against the moderator,
  not the member: a moderator could put a timed role on someone above them or
  on the server owner. The member must now be below the moderator (yourself
  is fine).
- The release announcer logs "already posted" and "busy" results at info
  instead of debug, so every boot's console shows that the release check ran
  (`resultLogLevel` in `src/services/releaseAnnounce/discord.ts`, tested in
  `tests/releaseAnnounce.test.ts`).

### Security
- `tools/lint/package-lock.json` moves cross-spawn from 7.0.6 to 7.1.2, which
  fixes the critical Dependabot alert for command injection on Windows when
  spawning batch files (cross-spawn below 7.1.0). It is lint tooling only and
  never ships with the bot. `npm audit` is clean for the root and `tools/lint`.
- `package-lock.json` moves ws (used by discord.js for the gateway) from
  8.22.x to 8.23.1, fixing a high-severity memory exhaustion issue from
  unbounded automatic pong replies (GHSA-37g9-w4hg-h9qr).

## [3.16.0] - 2026-11-30

### In short

- A moderation, dashboard, Premium and quality-of-life update.
- Aegis can create Discord's own AutoMod rules with `/automod discord setup`. They keep blocking spam, slurs and invite links while Aegis is offline.
- Aegis Premium (Alpha, free by request in the support server) now also raises automod lists, case history and exports, and how long ModMail transcripts stay.
- The dashboard revamp groups the sidebar by job, adds server health tiles, trims the stat cards and makes case tables readable on phones.
- The invite now asks for Manage Server. Servers that added Aegis earlier can give its role Manage Server, or open the invite again to approve it.
- When Aegis lacks a permission, it now says exactly what to grant. New releases are posted automatically in the support server's changelog channel.
- Fixes: AutoMod exempt roles past Discord's cap are reported, Premium grants no longer time out, and long word lists no longer lock the dashboard form.

Released alongside dashboard 2.2.0; the details are in `DASHBOARD_CHANGELOG.md`.
Live was 3.15.2, and this is the next release after it: Discord AutoMod, the
Premium alpha, its new perks and the dashboard revamp ship together as 3.16.0. The `/premium`
description, the new `/automod discord` group and the new `/developer`
subcommands (including `announce-release`) change slash command definitions,
so re-deploy commands (`/sync` or `npm run deploy`) after updating.

The invite permissions integer changes from `1460691659798` to
`1460691659830`: it adds Manage Server (`1 << 5`), which Discord AutoMod rules
and Incident Mode's invite pause need, and nothing else. Discord does not
change the permissions of servers that already have Aegis; their dashboard and
`/diagnostics` list Manage Server as missing, with a link that reopens the
invite for that server.

Two optional environment variables, `RELEASE_ANNOUNCE_CHANNEL_ID` and
`RELEASE_ANNOUNCE_ROLE_ID`, and no new secrets. Two new Mongo collections:
`discordautomodstates` holds rule IDs per server and is covered by the data
purge, and `releaseannouncements` is bot-wide with no member data. Premium
purchases still happen only in Discord, and only once `DISCORD_PREMIUM_SKU_ID`
and `DISCORD_APPLICATION_ID` are set; web (Stripe) checkout stays off in code.
The Premium perks need no new collections or settings: every one is a limit in
`PREMIUM_LIMITS`, and free servers keep the limits they had.

### Added
- `src/services/discordAutomod/`: `plan.ts` maps Aegis's automod settings to
  Discord AutoMod rule bodies within Discord's limits (6 keyword rules, one each
  of spam, keyword preset, mention spam and member profile; 1000 keywords of 60
  characters; 100 allow-list entries; 20 exempt roles; 50 exempt channels;
  28-day timeouts). `sync.ts` creates, edits and deletes only rules whose
  creator is Aegis, matching them by stored ID and then by name so repeat runs
  change nothing. `discordApi.ts` wraps the REST calls with audit-log reasons
  and turns 403, 429 and 400 answers into plain messages. `service.ts` runs one
  change per server at a time with a 15-second cooldown and posts a summary to
  the mod-action log channel.
- Recommended set from `/automod discord setup`: Discord's profanity, sexual
  content and slur lists; spam detection; mention spam with raid protection; an
  invite-link regex that allows the server's vanity and permanent invites and
  Aegis's allowed codes; and the blocked words when there are any. Each rule
  blocks the message (with an optional custom message) and alerts the log
  channel; words, invites and mentions also time out when that Aegis rule's
  action is timeout and Aegis has Moderate Members. An opt-in member-name rule
  blocks blocked words and staff impersonation in names.
- Staff exemptions: Aegis's global and per-rule exempt roles and channels, the
  ModMail staff role, and roles with moderation permissions. Roles with
  Administrator or Manage Server are left out because Discord already exempts them.
- `/developer automod-stats` (owner-only): enabled AutoMod rules Aegis created
  in each server and the total toward the 100 Discord's AutoMod badge needs.
- `DiscordAutomodState` model, listed in the guild data registry and the
  privacy table.
- Tests: `discordAutomodPlan`, `discordAutomodSync` and
  `discordAutomodCommands` cover the mapping, limits, idempotency, permission
  and rate-limit errors, owner-only stats and the dashboard routes.
- `src/config/premiumAlpha.ts`: `PREMIUM_STAGE` (a code constant, `"alpha"`),
  `premiumDashboardEnabled()`, and the alpha-grant entitlement helpers. A
  grant is one `PremiumEntitlement` row per server with subscription ID
  `alpha_<guildId>`, no customer ID, and an end date of 1 to 90 days
  (default 30). The grace period does not stretch it.
- `src/services/premiumAlpha.ts`: `grantAlphaPremium()` and
  `revokeAlphaPremium()`, which save the row and clear the cached `isPremium`
  answer so the higher limits apply at once.
- `/developer premium-grant server:<id> [days]` and
  `/developer premium-revoke server:<id>`, behind `BOT_OWNER_IDS`. Replies are
  ephemeral with no mentions, and each grant or revoke is logged.
- `tests/premiumAlpha.test.ts` covers the stage switch, grant and revoke, the
  setup checklist, the alpha copy on the dashboard and in `/premium`, and the
  `/developer` subcommands.
- `src/services/discordAutomod/autoSync.ts`: after any saved automod change
  (slash command, dashboard, preset or settings import), servers that set up
  Discord AutoMod get one sync 10 seconds after the edits stop. A run that hits
  the 15-second cooldown is retried up to three times. Servers that never set
  it up are not touched.
- Tests: `discordAutomodFixes` covers the automatic sync, leaving a server,
  failed list and delete calls, set up keeping earlier choices and the
  one-minute timeout floor; `premiumAlpha` covers a lapsed entitlement.
- `src/permissions/missingPermissions.ts`: `permissionGaps()` sorts what Aegis
  lacks into role gaps and channel gaps (a channel override that removes a
  permission the role has), and `missingPermissionSteps()` turns them into
  steps that name Aegis's role, the channel and, for role gaps, the invite.
  Server-wide permissions (bans, kicks, timeouts, roles) are checked against
  the role alone, so an unrelated channel override never blocks them.
- `guildInviteLink(guildId)` in `src/config/links.ts`: the invite with the
  server preselected, used by the command pre-check, `/diagnostics` ("Approve
  missing permissions") and the dashboard.
- `actionColor()`, `caseFooter()`, `confirmFooter()` and `noticeFooter()` in
  `src/utils/embedStyle.ts`, plus `COLORS.caution`, `COLORS.revoked` and
  `COLORS.info`.
- Join welcome: `JOIN_SETUP_STEPS` (`/diagnostics`, `/logging channel`,
  `/preset apply` and `/automod discord setup`) as embed fields, a timestamp,
  and a "Missing permissions" field from `missingInvitePermissions()`.
- Release announcements (`src/services/releaseAnnounce/`): on startup Aegis
  posts one embed for the running version to the release-notes channel when
  it is newer than the last version recorded for that channel. The embed has
  the release date, the "In short" lines (trimmed to fit Discord's limits with
  a link to the rest), the dashboard version when it changed, and a link to
  `/changelog`. Mentions are off; `RELEASE_ANNOUNCE_ROLE_ID` adds one role
  ping. Announcement channels are published to followers. The channel is
  `RELEASE_ANNOUNCE_CHANNEL_ID`, or `#changelog` in the support server when
  unset; `off` turns it off. A database lease keeps two processes from
  posting, and with no record yet a post already titled for this version in
  the last 20 Aegis messages counts as announced, so restarts never repost.
  Missing permissions or no channel log one line and skip.
- `/developer announce-release [version]` reposts a release's notes (the
  running version by default). Bot owners only.

- Premium perks, each a limit in `PREMIUM_LIMITS` checked through
  `premiumLimit()` (the one `isPremium` check): automod blocked words 500 to
  1,000; automod allowed domains or invites per list 50 to 100; cases per member
  in `/case user` 100 to 250; cases per export 5,000 to 10,000 (`/case export`
  and the dashboard CSV); days a closed ModMail transcript is kept 90 to 180.
  The transcript length is fixed when it closes, so a server whose Premium ends
  keeps the date it was given. `/premium` and the public Premium and pricing
  pages list them from the same table.
- `premiumUpsell()` in `src/services/premiumLimits.ts`: one wording for "this
  is the cap; Aegis Premium raises it to N; see /premium", used by every capped
  command and dashboard form while Premium can be had (alpha or on sale).
- `premiumLimitQuick()` for replies that can't wait on the database; slow means
  the free cap for that reply.

### Changed
- `/preset apply` shows an "Also add Discord AutoMod rules" button after the
  preset is saved. Nothing is created unless it is pressed.
- `/premium` works without the Discord SKU: it shows the server's status, what
  Premium adds, "Purchases open soon" with a "Request alpha access" link to the
  support server, and a link to the dashboard setup page. Its title and
  description say Alpha. With the SKU set it still shows Discord's Subscribe
  button.
- The dashboard Premium route no longer answers 404 when neither the Discord
  SKU nor Stripe is configured, while `PREMIUM_STAGE` is `"alpha"`.
- `/automod discord sync` and the dashboard card say the rules now update on
  their own; Sync still runs it at once.
- Invite: `/automod` and `/incident` declare Manage Server as a feature
  permission, so the computed invite is `1460691659830`.
  `OPTIONAL_BOT_PERMISSIONS` is now empty, `BOT_PERMISSION_WHY` explains Manage
  Server, and the README, DEPLOYMENT.md, server.md, the docs permissions table
  and the `/automod discord` help text no longer call it optional.
- `/ban`, `/kick`, `/softban`, `/timeout`, `/unban`, `/removetimeout`, `/warn`
  and `/temprole` use the shared colours and footers ("Aegis · Case …",
  "Aegis · This confirmation expires in 30 seconds"). `/case` colours come from
  the same `actionColor()`.
- `/diagnostics` has a footer and timestamp, and its re-invite button and line
  preselect the server.

- A server whose Premium ends keeps lists saved above the free cap. It can
  still edit its other automod settings on the dashboard, and remove entries,
  but can't add more until it is under the cap.
- `/case export` replies point to the dashboard Cases page, which can filter by
  date and type, when the server has more cases than one export holds or the
  file would pass Discord's 10 MiB attachment limit.
- `/premium` and the pricing page no longer promise priority processing:
  Aegis runs as one instance, so there is no priority lane to sell. Scheduled
  messages and role panel choices are no longer listed as Premium perks; neither
  had a working Premium limit, and a role panel menu holds at most 25 choices.
- The privacy page gives the 180-day ModMail transcript period for Premium
  servers; its "Last updated" date is 2026-11-30. The docs and features page
  say the same.

### Fixed
- When Aegis leaves a server, native AutoMod is turned off for it and the
  stored rule IDs are dropped at once, so no sync runs against a server Aegis
  is not in. Discord keeps the rules a bot made after the bot is removed, and a
  bot that has left can't delete them; the privacy page says staff can delete
  them in Server Settings → AutoMod. The rest of the record goes with the
  server's data after the 14-day grace period.
- A sync or remove that failed part way no longer forgets the IDs of rules
  still in Discord: a failed rule list keeps every stored ID, and a stopped or
  failed delete keeps the ones not deleted. Renamed rules stay findable.
- Setting up again from the dashboard or the `/preset` button keeps the rule
  kinds the server chose before (such as the member-name rule) instead of
  resetting them to the recommended set.
- A native timeout action is never shorter than 60 seconds.
- The `/preset apply` opt-in button no longer reports the preset as failed when
  Discord drops the button press.
- `/developer premium-grant` and `premium-revoke` defer their reply, so a slow
  database write no longer ends in "The application did not respond".
- The command pre-check read Aegis's server-wide permissions first, so a
  channel override that removed Send Messages, Embed Links or another channel
  permission passed the check and the command failed afterwards. Channel
  permissions sent with the interaction are now checked for those.
- `/case` showed softbans in the ban colour while `/softban` used the kick
  colour; both now use the kick colour.
- Discord AutoMod sync dropped every exempt role past Discord's 20 per rule
  without saying so, so members in roles the server exempted could still be
  blocked. Configured exemptions now come before the staff roles Aegis adds,
  and anything still over the cap (roles or channels) is listed in the sync
  notes, once per problem with the rules it affects.
- Lint tooling: ESLint 10 and `@eslint/js` 10, `typescript-eslint` 8.74
  (Dependabot PR #86 without its TypeScript 7 bump, which typescript-eslint
  can't load). Dependabot now skips TypeScript majors in `tools/lint`.

- The command loader warned "Skipping invalid command module" on every boot
  for `developer/announceRelease.ts`, `developer/automodStats.ts` and
  `developer/premiumGrant.ts`. They are `/developer` subcommand helpers, not
  commands, so `/developer` worked, but the warning hid real load failures.
  They now live in `src/commands/developer/parts/`, and a test checks that no
  command folder file is skipped.
- `/automod words add` had no limit while the dashboard allowed 500 words, so a
  list grown by command made the whole dashboard Automod form refuse to save.
  The command now has the same cap, and the form accepts a saved list that is
  already longer as long as it doesn't grow.
- The autoresponder cap message only mentioned Premium once the Discord SKU
  was set, so during the alpha it never did. ModMail snippet, shop and
  autoresponder caps now all name `/premium` the same way.
- `/case export` told a server with too many cases to "narrow the export",
  but the command has no filter.
- The new permission pre-check blocked commands in servers where Aegis's role
  lacks Send Messages or Embed Links but the channel allows them, a common
  locked-down setup. Channel permissions decide in-channel work again, both
  ways.
- The "approve the missing permissions" link rewrote a custom `BOT_INVITE_URL`
  with `+` for spaces in its scope and only preselected the server on
  discord.com links. It now builds the link the same way as `/invite`.
- A settings import could lift a free server past its automod list caps (a
  file exported from a Premium server kept all 1,000 words). Imported lists are
  cut to this server's caps, with a warning.
- A release post whose first "In short" bullet was longer than the embed allows
  showed only "and 1 more"; the bullet is now shortened to fit.
- The startup release post and `/developer announce-release` shared one lease
  owner per process, so if they overlapped both could post the same release.
  Each attempt now has its own owner and the second one reports busy.
- When `/case user` loads only a member's newest cases, its footer pointed to
  `/case export`, which refuses a server over its export cap. It now points to
  the dashboard's Cases page filtered to that member, which exports CSV.

## [3.15.2] - 2026-11-29

### In short

- The Aurora theme is gone. If you had picked it, the site and dashboard go back to your system's light or dark theme.
- Glass is marked Beta again while it gets more work.
- Steel & Ink has slightly brighter secondary text and clearer dividers, and the theme menu stands out better on dark pages.
- Support server links work again: the old invite had expired, and every link now uses the permanent one.
- `server.md` is rewritten as a guide to the real support server: each channel, the rules, the roles and where to get help.

A small release for the website, its themes and the support server guide.
Released alongside dashboard 2.1.2; the details are in `DASHBOARD_CHANGELOG.md`.
No slash command definitions changed, so no re-deploy of commands is needed,
and no new bot permissions. If `SUPPORT_SERVER_URL` is set to
`https://discord.gg/HwTbCYC4PM`, change it to `https://discord.gg/kyRXD5S89N`
or unset it.

### Changed
- `server.md` now describes the AegisDeno Support Server as it is: every
  category and channel with its real topic, who can see and post where, the
  eight rules from the rules channel, the roles in order, how to get help and
  report bugs, and the links. Staff sections list the setup commands and the
  gaps found on the server on 2026-11-29. `tests/serverDocs.test.ts` checks the
  commands, topics and links against the live definitions.
- The default support server invite (`SUPPORT_SERVER_URL` unset) is
  `https://discord.gg/kyRXD5S89N`, the server's permanent invite, in the site,
  README, docs, issue templates and LICENSE contact line.
- The Glass theme is labelled Beta again in the picker and the dashboard
  account menu (`BETA_THEMES` in `src/web/layout.ts`).
- Steel & Ink: `--faint` is `#979995` and `--border` is `#2a2d31`, for more
  contrast on hover and selected fills. The theme menu has a deeper shadow in
  Dark and Steel & Ink.

### Removed
- The Aurora theme: its tokens and styles (`src/web/theme/aurora.ts` and the
  leftover rules in `themes.ts`), its picker option, swatch and icon. A saved
  `aegis-theme` value of `aurora` falls back to the system theme and is
  cleared from localStorage by `theme-init.js`.

## [3.15.1] - 2026-11-29

### In short

- The website and dashboard moved to https://aegis-d7af.fadehost.app. The old aegisdeno.fly.dev address is no longer used.
- `/config delete-data` now also clears an external AegisDB.
- A running Premium subscription's record is kept until it ends, instead of coming back after a deletion.
- Servers Aegis was removed from while offline are found even when they never saved settings.
- Reminders and timed actions are not sent twice while an older and a newer copy of the bot overlap during a deploy.
- Rate limits no longer trust the Fly-only `Fly-Client-IP` header, so a visitor can't fake their address to dodge or fill a limit.

Hosting moves from Fly.io to FadeHost, and this release fixes five review
findings on pull requests #82 and #83 in server data deletion and task claims. The
bot now runs on FadeHost's free plan from the `fadehost-deploy` branch, which
the new "Deploy to FadeHost" workflow rebuilds from `main` on every push.
Upgrade notes: in the Discord Developer Portal, add
`https://aegis-d7af.fadehost.app/dashboard/callback` as an OAuth2 redirect and
point the Terms and Privacy URLs and the top.gg webhook at the new address. If
`SITE_URL` or `DASHBOARD_REDIRECT_URI` were set, set them to the new address
or unset them. The `FLY_API_TOKEN` repository secret is no longer used. No
slash command definitions changed, so no re-deploy of commands is needed, and
no new bot permissions. Released alongside dashboard 2.1.1; the details are in
`DASHBOARD_CHANGELOG.md`.

### Added
- AegisDB: `DELETE /api/guilds/:guildId/data` deletes every key for one
  server and `POST /api/db/retention` runs the retention sweep, so the bot can
  reach an external AegisDB (`AEGIS_BACKEND_URL`) for both.
- `docs/DOMAIN_MOVE.md` and `DEPLOYMENT.md` describe the FadeHost setup.

### Changed
- Website, dashboard, bot links and docs use https://aegis-d7af.fadehost.app.
  The default `SITE_URL` and `DASHBOARD_REDIRECT_URI` follow it.
- Deploys: the "Deploy to FadeHost" workflow builds `dist/` on every push to
  `main` and force-pushes it with `main` to the `fadehost-deploy` branch. The
  Fly.io deploy job is gone; `fly.toml` is kept but no longer used.
- `aegisdeno.fly.dev` can be sent to the new address by setting
  `LEGACY_HOSTS=aegisdeno.fly.dev`; the redirect stays off by default.
- Privacy Policy and Terms name FadeHost as the host, and the Privacy Policy
  says a running Premium subscription's record is kept until it ends (last
  updated 2026-11-29).

### Fixed
- Server data deletion: with `AEGIS_BACKEND_URL` set, the purge and the
  retention sweep go through the external AegisDB instead of skipping it. An
  AegisDB that does not support the new route leaves the deletion incomplete
  and queued for a retry.
- Offline departures: the startup check finds servers from every guild-scoped
  store, not only saved settings, so a server with only moderation records is
  queued for deletion too.
- Offline departures: a startup check that fails (for example while MongoDB is
  down) runs again on the next sweep.
- Premium: an owner's deletion keeps the record of a running subscription and
  says so, since Discord or Stripe would write it back; ended records are
  deleted. The startup entitlement sync skips ended and deleted entitlements.
- Scheduled tasks: a run claim is written and checked under both
  `claimedBy`/`claimedUntil` and the `leaseOwner`/`leaseUntil` fields older
  builds use, so a rolling deploy never delivers a run twice.

### Security
- Rate-limit client IP: the dashboard and `/api` limits no longer read
  `Fly-Client-IP`, which any client could send now that the app is not behind
  Fly. They use Express's `req.ip` with `trust proxy` set from the new
  `TRUST_PROXY` variable (default `1`: the last X-Forwarded-For hop, added by
  the proxy in front of the app). The new `TRUSTED_PROXY_HEADER` variable
  (for example `cf-connecting-ip`) names one header to read the address from
  instead; it is off by default and an invalid value falls back to `req.ip`.
  Both are checked at startup. `src/web/clientIp.ts`; tests in
  `tests/clientIp.test.ts`.

## [3.15.0] - 2026-11-20

### In short

- Aegis Premium ($5 a month) will be sold only inside Discord. Until it is set up there, it shows "Coming soon on Discord".
- The bot starts up, shuts down and restarts its timers more safely, so unbans and reminders are not missed after a restart.
- Votes on polls and suggestions, giveaway entries and role panel buttons are more reliable when lots of people click at once.
- Scheduled posts and server logs can go to announcement channels and threads.
- The website loads faster, and all five themes have clearer colours and focus outlines.
- Paddle and the website Subscribe button are gone. No new bot permissions and no command re-deploy needed.
- The website has a simpler design and stays at https://aegisdeno.fly.dev.

Premium billing moves from Paddle to Stripe and then to Discord: Aegis
Premium ($5 a month) is sold only as a Discord native in-app subscription,
and web checkout is turned off. Premium stays not for sale ("Coming soon on
Discord") until `DISCORD_PREMIUM_SKU_ID` and `DISCORD_APPLICATION_ID` are set.
This release also removes the Rust AegisDB crate, hardens the bot's startup,
shutdown and scheduler, speeds up the website, and polishes all five themes.
The repository is renamed from `AegisDeno` to `aegis-discord-bot`. No slash
command definitions changed, so no re-deploy of commands is needed, and no
new bot permissions. Upgrade notes: the `PADDLE_*` environment variables and
`/api/paddle/webhook` are gone. `DISCORD_PREMIUM_SKU_ID` is now required for
Premium to be granted at all. `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`,
`STRIPE_PRICE_ID` and `STRIPE_WEBHOOK_SECRET` only keep the webhook and
billing portal working for a Stripe subscription, and leftover values never
stop startup while web checkout is off (set `SITE_URL` for canonical links). With `DISCORD_CLIENT_SECRET` set,
`DASHBOARD_SESSION_SECRET` must be at least 32 characters, and outside
development `AEGIS_BACKEND_SECRET` is required; a missing value now stops
startup with one error listing every problem. Set `AEGIS_BACKEND_URL` only to
use an external AegisDB store, and `RATE_LIMIT_STORE=mongo` when running more
than one instance. Owner IDs come from `BOT_OWNER_IDS`. See `DEPLOYMENT.md`.
Released alongside dashboard 2.1.0; the details are in
`DASHBOARD_CHANGELOG.md`.

### Added
- Premium: Discord native in-app subscriptions. `/premium`, `/pricing` and
  the dashboard Premium page show Subscribe in Discord, linking to the
  Discord store page for `DISCORD_PREMIUM_SKU_ID`, with how-to copy; the
  `/premium` command shows Discord's own Premium button. The bot applies
  entitlement create, update and delete events and syncs entitlements on
  startup. Without the SKU, every surface says "Coming soon on Discord".
- Premium: Stripe Billing replaces Paddle, with a signed webhook at
  `/api/stripe/webhook` (503 until `STRIPE_WEBHOOK_SECRET` is set) and
  Stripe's customer portal, kept for any Stripe subscription. Stripe and
  Discord entitlements share one record per subscription.
- Startup: a declarative environment schema checks every variable at once
  and fails with one error that lists each problem without its value.
  `dotenv` loads only outside production.
- Logging: `LOG_FORMAT=json` writes one JSON object per line (the default in
  production), `LOG_LEVEL` is a real threshold, and command and component
  errors carry an `errorId`.
- Owners: `BOT_OWNER_IDS` (a comma list) sets who may run `/developer` and
  `/sync`; the legacy `DISCORD_OWNER_ID` still works, and the built-in
  fallback ID is used only when both are unset.
- `/health` reports the AegisDB write-mirror queue as `aegisDbMirror`: pending,
  in flight, dropped and superseded jobs and the age of the oldest pending
  one, as counts only. `/developer stats` adds the mirror's last failure.
- Tooling: ESLint (type-aware typescript-eslint) and Prettier configs with
  `npm run lint` and `npm run format:check`; `npm run test:coverage` with a
  coverage summary in CI; and `npm run check:versions`, which fails CI when
  `package.json`, `src/version.ts`, the README and the two changelogs
  disagree. CI runs the version check, lint, typecheck, unit tests with
  coverage, build and web smoke test.
- Dependabot checks npm packages and GitHub Actions weekly, and CI fails on a
  high or critical advisory in a production dependency (`npm audit`).
- `/config delete-data`: the server owner deletes everything Aegis stores
  about the server, after a confirmation.
- Each release now starts with a short "In short" list in plain words; the website shows it first and folds the technical notes away.
- `LEGACY_HOSTS` (off by default) lets the main app send old hostnames to `SITE_URL`; a host that matches `SITE_URL` is never redirected.

### Changed
- Premium is sold only through Discord. Web checkout is hard-disabled in code
  (`WEB_CHECKOUT_ENABLED = false`, not an environment variable), and
  `POST /dashboard/:id/premium/checkout` answers 403 even with every Stripe
  setting in place. Only an entitlement to the configured
  `DISCORD_PREMIUM_SKU_ID` grants Premium: any other SKU, or no SKU
  configured, never does, and startup sync is skipped without it.
- Website: the Premium, Pricing, Refund Policy, Terms, Privacy Policy,
  Roadmap and Security pages say Premium is sold through Discord in-app
  subscriptions, with billing, cancellation and refunds handled by Discord
  under its terms. The Terms and Privacy Policy are dated November 20, 2026.
- Repository renamed from `watispro1/AegisDeno` to
  `watispro1/aegis-discord-bot`. The README, contributing and security
  guides, the website's source links and this changelog's compare links
  point at the new name.
- AegisDB: MongoDB is the authoritative store and AegisDB (the TypeScript
  engine) the secondary one; the bot keeps working when AegisDB is down. The
  bot calls the engine in-process instead of over loopback HTTP, and HTTP is
  used only for an external store at `AEGIS_BACKEND_URL`. If the engine's
  optional 127.0.0.1 port is taken it runs embedded.
- AegisDB: case ids come from a per-guild counter and references from an
  index, so creating and looking up a case is O(1) instead of a scan. Data
  from earlier versions is backfilled once per guild on first use.
- Crashes: an uncaught exception or unhandled rejection now runs the normal
  shutdown and exits with code 1, so Fly restarts a clean process.
- Scheduler: tasks are restored per type. Overdue unbans, temporary role
  removals and slowmode reverts always run, whatever their age, and do not
  count against the restore cap; anything left unloaded by the cap is logged
  by type.
- Scheduled posts and guild logs accept announcement channels and threads
  instead of dropping them.
- Deferrals: ticket claim defers before database work, poll votes are
  deferred, and the verify button answers in text instead of expiring when
  its configuration read takes more than two seconds.
- Website: static assets are gzipped once at boot and served with a
  content-hash ETag (304 on revalidation), and are cached for a year only
  when `?v` matches the current build. Public pages are cached for 45
  seconds (`X-Page-Cache` shows hit, miss or bypass); `/status` and the
  dashboard never are. Dynamic gzip runs off the main thread and skips
  responses under 1 KB.
- Dashboard rate limiting keeps its counters in memory by default;
  `RATE_LIMIT_STORE=mongo` shares them across instances.
- `/status`: periods with no samples say Not recorded instead of counting as
  up, the page says when monitoring history starts, and AegisDB is a
  non-critical component that cannot mark the whole service down.
- Themes: contrast tokens and hover, pressed, disabled and focus states
  across Light, Dark, Steel, Glass and Aurora, with a Steel, Glass and Aurora
  polish pass.
- Mongoose updates use `returnDocument` instead of the deprecated `new`
  option.
- Scheduled tasks are claimed with a short lease before they fire, so two bot
  processes overlapping during a deploy cannot send a reminder or lift a ban
  twice. With `RATE_LIMIT_STORE=mongo` the public `/api` limit is shared too.
- When Aegis is removed from a server, all of that server's records are
  deleted 14 days later unless it is added back; Premium records are kept
  until deletion is requested. Removals while the bot was offline are caught
  at startup.
- One registry lists every store with per-server data; a test fails when a
  model with a `guildId` is missing from it.
- Privacy and Terms (updated 2026-11-28) describe deletion on removal and
  `/config delete-data`, and mention the AegisDB copy of settings, cases and
  warnings.
- Links, the dashboard login callback and the sitemap follow `SITE_URL`.
- Simpler website: four links in the header, Add to Discord and Open dashboard buttons, a shorter home page and plain-language page intros.
- The changelog page shows one card per release with the plain list first.
- The site stays at https://aegisdeno.fly.dev (Fly app `aegisdeno`). The planned move to aegis-bot-live.fly.dev was reverted on 2026-11-29, `LEGACY_HOSTS` is off by default, and the standalone redirect app is removed.

### Fixed
- AegisDB mirror: a write never overtakes an earlier write for the same key
  that is still in flight, a newer settings snapshot replaces older queued
  ones, and the shutdown drain has a time budget so a down store cannot use
  up the whole shutdown deadline.
- Polls and suggestions: vote message edits are serialized and re-read the
  latest state, so a late edit no longer reopens a closed poll or a reviewed
  suggestion.
- Giveaways: a late entry edit no longer puts back the running embed on an
  ended or cancelled giveaway.
- Role panels: a stale or malformed panel button gets an answer instead of
  failing silently.
- Automod: threads inside a safe-listed channel are exempt, and the
  duplicate and penalty trackers sweep idle members instead of only being
  size-capped.
- Database: added indexes for suggestions and role panels by guild and for
  the giveaway restore at startup.
- Website: the Aurora theme keeps the status and action colours on tags;
  tables no longer overflow on 360 to 414 px screens; `/commands` subcommand
  links land below the sticky toolbar.
- Giveaways: ending a giveaway with a message ID from another server (or
  one that was already ended) no longer cancels that giveaway's auto-end
  timer.
- Scheduler: each run of a reminder, scheduled post or timed action is
  claimed before it is delivered, so two bot processes (a rolling deploy or a
  second machine) no longer send it twice; a claim left by a process that
  died lapses after 10 minutes.
- Incident Mode: if the bot restarted right after pausing invites at the
  start of an incident, invites now resume when the incident ends instead of
  staying paused.
- Incident Mode: after a restart cut a start short, the end report no
  longer says channels the start never reached were changed by hand.
- Bans: two moderators confirming /ban for the same user at the same moment
  (or /ban and the dashboard) now ban once, with one case and one appeal
  code, and banning an already-banned user from the dashboard no longer adds
  a second ban case.

### Removed
- Paddle billing: its configuration, API client, IP allowlist, signature
  check, webhook and settings.
- Web checkout for Premium: the Subscribe button, Stripe.js and
  `/assets/premium.js`.
- The Rust AegisDB crate (`crates/aegis-db`), the `backend:*` npm scripts and
  the cargo steps in CI.
- 19 CSS classes nothing rendered, with a test that fails when the stylesheet
  defines a class no source file uses.
- The deprecated `/trustscore` alias. Use `/trust user`.

### Security
- Dashboard: state-changing requests are rejected when `Sec-Fetch-Site` says
  they are cross-site, before the CSRF token check.
- Dashboard: every response is `Cache-Control: private, no-store` with
  `Vary: Cookie`, including the cases CSV export.
- The Premium page's content security policy no longer allows Stripe's
  scripts, frames or the payment feature; only the billing portal stays
  reachable.
- `/health` exposes only mirror queue counts, never job names or error text.
- Input validation: every database query passes a check that refuses
  `$where`, `$function`, `$accumulator` and prototype keys; settings imports
  are limited in depth, string length and list size; every free-text command
  option and modal field has a maximum length. The audit is in `SECURITY.md`.
- Dashboard: a session unused for 48 hours now signs out, and the account
  menu has Sign out everywhere, which ends every dashboard session for your
  Discord account.
- A retention sweep every six hours enforces the privacy page's periods even
  where a TTL index is missing, deletes expired watchlist entries, and
  expires the AegisDB copies of cases and warnings after one year.

## [3.14.1] - 2026-11-18

### In short

- The dashboard got a full redesign with its own sidebar and top bar.
- The Glass theme is out of beta.
- New Aurora theme (beta): a bright, light look.
- The theme button shows only the icon for the theme you picked.

Website and dashboard release: the redesigned dashboard 2.0.0, the Glass
theme out of beta and a new Aurora theme in beta. No bot command changes, so
no re-deploy of commands is needed. No migration, permissions or environment
variables. Released alongside dashboard 2.0.0; the details are in
`DASHBOARD_CHANGELOG.md`.

### Added
- Website: the Aurora theme (beta) in the theme picker, a light theme with a
  still dawn wash, marked with a Beta badge.
- `scripts/preview-dashboard.ts` writes every dashboard fixture page with the
  real stylesheet and scripts to `dist/dashboard-preview/` for visual checks.

### Changed
- Dashboard: redesigned as a full-height app with its own sidebar, top bar
  and footer, a server health card and quick actions on the overview, and one
  set of cards, tables, fields and empty states across every page.
- Website: Glass is generally available, with rebuilt materials and a smaller
  blur budget. The Beta label moves from Glass to Aurora.

### Fixed
- Website: the theme button no longer shows the sun icon next to the chosen
  theme's icon (every theme except Light was affected).

## [3.14.0] - 2026-11-14

### In short

- Lots of commands got easier: autocomplete for /unban, paged lists instead of cut-off text, and clearer errors.
- Aegis asks before risky actions like removing a shop item or closing a ticket.
- New /suggest list, plus jump buttons after you post with /announce, /embed, /giveaway or /poll.
- /help has back, next and Home buttons.
- Many bug fixes: /ban, /kick, /warn, /daily, /ticket setup, /automod and more.
- /automod no longer posts blocked words in public.

Command upgrades across moderation, general and community, economy, and
config, automod and server setup, with the bug fixes found along the way.
Nothing was renamed or removed: every existing command, subcommand and option
keeps its name, type, order and required flag, and new options are optional.
Upgrade notes: new autocompletes, options and subcommands (`/suggest list`,
`/logging category`, `/welcome role`, `/automod words list` and `words clear`),
so commands are re-registered on deploy (or run `npm run deploy`). No
migration, new permissions or environment variables. Released alongside
dashboard 1.9.0.

### Added
- Moderation: `/unban` autocompletes `user_id` from the server's ban list,
  searchable by name, ID or reason (no Developer Mode needed). Reason presets
  on `/purge`, `/unban`, `/removetimeout`, `/clearwarnings`, `/lock`,
  `/massban` and `/case edit`. `/purge` `before_message` and `after_message`
  accept a message link as well as an ID. `/removetimeout` gets optional
  `reason` and `notify`, and `/clearwarnings` an optional `reason`.
- `/help` navigation: ◀ / ▶ and Home buttons, paged categories, and buttons
  from a command's manual back into its category and the hub.
- Jump buttons after posting with `/announce`, `/embed`, `/giveaway`, `/poll`
  and `/suggest`, and on `/remindme set` (with Later (+1h) and Cancel
  reminder).
- New `/suggest list` subcommand (status filter, paged, votes and jump links).
- `/serverinfo` Stickers list and a paged channel tree; `/channelinfo`
  Overwrites list and Open channel link; optional `private` on `/ping`,
  `/about` and `/channelinfo`, and `view` on `/about`.
- Economy: optional `quantity` on `/shop buy` and `/shop sell`, and amount
  autocomplete on `/deposit`, `/withdraw`, `/pay`, `/gamble` and `/use`.
  Amounts accept `2.5k`, `1m`, `1,500`, `all`/`max` and `half`.
- Setup: `/automod words list` and `words clear`, `/logging category`,
  `/welcome role` for the auto-role, and dashboard links on the setup
  commands. `/rolepanel delete` autocompletes panel IDs.

### Changed
- Paged lists instead of cut-off text: `/warn` history, `/timeout` case
  history (up to 25), `/userinfo` roles, warnings and cases, `/giveaway list`,
  `/starboard list`, `/case search` (up to 50), `/dashboard` roles,
  `/autoresponder list`, `/automation list`, `/rolepanel list` and
  `/developer guilds`.
- Up-front checks with clear errors: hierarchy and membership on `/kick`
  confirm, channel types and Aegis's permissions on `/announce`, `/embed`,
  `/logging`, `/welcome`, `/config`, `/ticket`, `/verify`, `/rolepanel` and
  `/automation`, and wallet, stock and limits on `/shop buy`.
- Confirmations before destructive actions: `/shop remove`, `/ticket close`
  and `remove`, `/verify disable`, `/preset apply` (shows what will change),
  `/autoresponder remove` and `delete`, `/automation cancel`,
  `/rolepanel delete` and `/sync`.
- Economy replies are embeds that show your wallet (and bank where it
  matters); cooldowns read "in 2h 13m (at 14:05)".
- `/automod` replies are private, and every change shows the rule's current
  settings.
- `/dashboard` shows warning and case totals, mod log, escalation,
  verification and watchlist to staff only, and `/activitysummary` is listed
  for staff only.
- `/case view` finds warning IDs too, and `/case` colours each action and
  greys out revoked cases.
- `/automation` durations accept `1h30m` and `2 days`.

### Fixed
- `/ban`: the temp-ban DM now says how long the ban lasts, and confirming a
  ban another moderator already made no longer bans twice.
- `/kick`: a member who left or changed roles during the prompt no longer gets
  a "you were kicked" DM before the kick fails.
- `/warn`: the quick "Timeout (10m)" action no longer shortens a longer
  timeout, and can be retried after a failure.
- `/case view` no longer says "No case" for warning IDs.
- Economy: two `/shop buy` calls for the same role item at once could charge
  twice. Balance-changing commands now run one at a time per member.
- `/daily` "next claim" and "keep the streak" now agree; `/balance` no longer
  promises crime protection where crime is off; `/shop edit` refuses
  contradictory options instead of silently picking one.
- `/embed` and `/announce`: invalid colours and links are refused with a clear
  error instead of being replaced, crashing the post or failing at send; the
  preview no longer expires while the edit form is open.
- `/dashboard` no longer shows staff settings to every member.
- `/ping` Refresh pressed by someone else no longer says "This interaction
  failed"; `/about`'s database ping can no longer hang; `/avatar` Open full
  size links the view on screen.
- `/giveaway` removes the posted message if saving fails; `/poll` and
  `/suggest` refuse whitespace-only text; `/starboard` checks the trigger
  emoji and no longer overflows its config field.
- `/automod` no longer posts blocked words publicly.
- `/logging channel` and `toggle` no longer overwrite dashboard edits, the
  status card's toggle updates after a click, and Send Test reports real
  failures.
- `/welcome message` is capped at 1000 characters, the most the config
  stores, instead of silently falling back to the default.
- `/ticket setup` no longer times out, and `/ticket rename` handles Discord's
  rename limit instead of hanging.
- `/preset apply` keeps the server's own blocked words and warning expiry.
- `/rolepanel list` and `/developer commands` stay within embed limits;
  `/automation repeat` needs at least 1 minute between runs; `/config view`
  no longer shows `<#null>`.

## [3.13.0] - 2026-11-14

### In short

- A Trust Score bar (ten coloured squares) in /trust user and /userinfo.
- Aegis is now proprietary: the code can be read but not reused.
- Updated Terms of Service and Privacy Policy, including how long reminders and activity data are kept.
- Setup docs now ask for Node.js 22.

Trust Score bar, licence change and updated Terms and Privacy. **From this
version Aegis is proprietary: the licence changed from MIT to "all rights
reserved".** The source stays public so it can be read and reviewed, but
copying, modifying, redistributing or running your own copy, public or private,
needs the maintainer's written permission. Versions before 3.13.0 were
published under MIT. No command changes, so no re-registration is needed. No
migration, new permissions or environment variables. Released alongside
dashboard 1.8.0.

### Changed
- Trust Score bar in `/trust user` and `/userinfo`: ten emoji squares coloured
  by band (🟩 80+, 🟦 60+, 🟨 40+, 🟧 20+, 🟥 below 20, ⬛ empty), outside a
  code span, so it renders cleanly on desktop and mobile in both Discord
  themes. The examples on the website draw the same bar from the same
  `scoreBar()`.
- Licence: `LICENSE` is now a proprietary, all-rights-reserved licence worded
  like section "Source code and licence" of the Terms, and `package.json` says
  `"license": "UNLICENSED"`. The README, contributing guide, docs, `/why`, FAQ,
  footer and structured data say the same.
- Terms of Service (updated 2026-11-14): the licence wording matches `LICENSE`,
  the support server (https://discord.gg/HwTbCYC4PM) is listed as a contact,
  and security problems go through `/security`.
- Privacy Policy (updated 2026-11-14) now covers personal reminders
  (`/remindme` and Remind Me About This: message link, note, due time), timed
  slowmode and other timed actions, proof attachment links stored with
  warnings and cases, ModMail transcripts (90 days after closing), Incident
  Mode reports (90 days), economy transaction history (types, 90 days), join
  and leave counts (120 days), the Get started checklist flag, the dashboard
  activity log, a theme choice kept only in the browser (no cookie) and status
  badges with no tracking. It also says that direct messages to Aegis are read
  for ModMail.

### Fixed
- Privacy Policy: member activity counters are deleted 180 days after a
  member's last message (it said they never expired), and direct messages are
  received for ModMail (it said Aegis did not read DMs).
- Setup docs ask for Node.js 22, which `package.json` requires (they said 20).

## [3.12.1] - 2026-11-14

### In short

- The Support server button now points to the new invite: discord.gg/HwTbCYC4PM.
- Self-hosters can still set their own support link.
- Nothing else changed in this release.

Support server link update. The bot's Support server buttons (`/help` and the
welcome message) now open the new invite when `SUPPORT_SERVER_URL` is not set.
No command changes, so no re-registration is needed. No migration, new
permissions or environment variables.

### Changed
- Default support server invite is now https://discord.gg/HwTbCYC4PM. A
  configured `SUPPORT_SERVER_URL` still takes precedence.

## [3.12.0] - 2026-11-12

### In short

- New "Remind Me About This": right-click any message to get a reminder later.
- Slowmode can turn itself off after a set time.
- /purge can target invites, attachments, mentions or stickers, and small purges happen right away.
- Economy lists (/leaderboard, /transactions) have page buttons.
- /remindme understands times like "1d 12h" or "2 weeks".
- When the role order blocks an action, Aegis names both roles so you know what to fix.

Moderation, utility and economy commands overhaul: quick purges, a Remind Me
About This context menu, timed slowmode, richer `/roleinfo` and `/serverinfo`,
and paging and filters across the economy commands. Upgrade notes: a new
context menu (Remind Me About This) and new or removed options on `/purge`,
`/slowmode`, `/roleinfo`, `/kick`, `/shop view` and `/transactions`, so
commands are re-registered on deploy (or run `npm run deploy`). No migration,
new permissions or environment variables.

### Added
- Remind Me About This, on any message: a form asks when and for an optional
  note, and the reminder DM has a Jump to message button.
- Timed slowmode: `/slowmode set` and `/slowmode custom` take `for:` (1 minute
  to 7 days, autocompleted). The previous rate comes back afterwards, even
  after a restart, unless someone changed it in the meantime. `/slowmode check`
  shows when it is due.
- `/purge` filters `invites`, `attachments`, `mentions` and `stickers`, and
  `after_message` to delete everything after a message. The result and the
  mod log show who was removed and the human, bot, file and link counts.
- `/roleinfo` shows the role kind and icon, with All permissions (grouped the
  way Discord groups them) and Members buttons, and an `ephemeral` option.
- `/serverinfo` shows boost progress and the next level's perks, features, key
  channels, the member breakdown, and Roles and Emojis buttons with paged
  lists.
- `/kick` takes an optional `proof` attachment, saved with the case.
- Economy paging: `/leaderboard` gets First, Prev, Jump to me, Next and Last,
  with the viewer's rank in the footer; `/shop view` is paged with sort, show
  and `affordable` options and a Buy menu; `/inventory` is paged with sell
  values and Use and Sell menus.
- `/transactions` is paged, with `type` (earnings, transfers, gambling, shop,
  bank, crime, staff) and `period` (24h, 7d, 30d, all) filters and an earned,
  spent and net summary.

### Changed
- Quick purges: `/purge` deletes 10 or fewer matches straight away. Larger
  purges still show the preview first, and `preview: true` always asks.
- `/remindme` accepts friendly durations like `1d 12h` or `2 weeks`, with
  autocomplete showing how the input reads, and the list is paged.
- `/warn`, `/kick`, `/timeout` and `/ban`: a role order refusal names both top
  roles, whose role is too low and how to fix it. The checks are unchanged.
- `/balance` shows your leaderboard rank, the streak deadline and what the next
  `/daily` pays; `/daily` shows the next payout and the streak deadline.
- `/gamble` asks for confirmation on a bet of half your wallet or more that is
  also over the server's large-amount threshold.

### Removed
- The `/transactions` `count` option. Paging and the `type` and `period`
  filters replace it.

## [3.11.0] - 2026-11-12

### In short

- When something fails, you get a short error ID to share with support.
- Right-click a member for User Info and Avatar, or a message to Report it to staff.
- Friendlier messages for missing permissions and role order problems.
- Cooldowns show exactly when you can use a command again.
- /userinfo was rebuilt and has a private option.

Command improvements and quality of life: error IDs on failures, plain-word
explanations for Discord refusals, reworked `/userinfo` and `/avatar`, and
right-click (Apps) commands. Upgrade notes: three new context menus (User
Info, Avatar, Report Message) and new options on `/userinfo` and `/avatar`,
so commands are re-registered on deploy (or run `npm run deploy`). No
migration, new permissions or environment variables.

### Added
- Error IDs: when a command, context menu, button or menu fails, the member
  sees a short ID like `AE-7K3QX9` and the same ID is written to the log, so
  support can find the exact failure.
- Right-click (Apps) commands on a member: User Info and Avatar open the same
  views as `/userinfo` and `/avatar`, privately.
- Report Message, on any message: privately flags it to the server's log
  channel with the author, reporter, channel and a jump link. The reporter is
  told when the server has no log channel set up. 30-second cooldown, and
  members cannot report their own messages.
- `/avatar` switches between the main avatar, server avatar and profile
  banner with buttons, links every format, works for users outside the
  server, and gains `banner` and `private` options.
- `/help` gains an Apps section and page listing the right-click commands.

### Changed
- Friendlier Discord errors: missing permissions, role hierarchy, hidden
  channels, closed DMs, deleted messages, members who left and the 14-day
  bulk-delete limit are explained in plain words with what to fix. Expired
  interactions are logged quietly instead of showing an error.
- `/userinfo` is rewritten and gains a `private` option: it works for users
  who are not in the server, shows boosting, highest role and activity, and
  moderators get warnings, recent cases, ban status and the Trust Score in a private reply, with a
  link to the member's cases on the dashboard.
- Cooldown messages show the exact time left and when the command is ready
  again. Context menus share the slash commands' permission, cooldown and
  error handling.
- A failed button or menu tells the member to run the command again for a
  fresh one instead of showing "Interaction failed".

### Fixed
- `/help` showed a 1.5s cooldown for commands with the cooldown turned off,
  and rounded real cooldowns to whole seconds. It now shows the actual
  cooldown, "None", or the 1.5s default.

## [3.10.0] - 2026-11-11

### In short

- Economy: work levels, daily bank interest and a dice game.
- /rob is new and off by default. Only wallet money can be stolen.
- Shop items you can /use, like a rob shield.
- /transactions shows your recent money history.
- Fixes that stop people from cheating the economy.

Economy expansion and exploit hardening: work levels, daily bank interest,
optional robbing, shop effect items, dice, personal transaction history and
server economy stats. Upgrade notes: three new slash commands (`/rob`,
`/interest`, `/transactions`) and new options on `/gamble`, `/economy`,
`/shop add` and `/shop edit`, so commands are re-registered on deploy (or run
`npm run deploy`). No migration, new permissions or environment variables.
Robbing stays off until a manager turns it on.

### Added
- Work levels: each paid `/work` earns 1 XP, levels run 1 to 10 with job
  titles, and each level adds a pay bonus (5% by default, 0 turns it off).
- `/interest` claims daily bank interest (0.5% by default), capped per claim
  and by the bank limit. Nothing builds up while it goes unclaimed.
- `/rob`, off by default (`/economy risk rob:true`). Only wallets can be
  robbed, never the bank, with a 4-hour cooldown, minimum wallets on both
  sides, 6 hours of protection for the target and a cap of 20% or 1,000
  coins. A failed rob fines the robber 20% of their wallet, and the fine is
  removed rather than paid to the target.
- Shop effect items used with `/use`: a rob shield (up to 30 days ahead) and a
  work boost (+1 to 100% `/work` pay for a set number of hours; boosts do not
  stack). An item cannot carry both a role and an effect.
- `/gamble dice`: pick a face from 1 to 6, pays 5.88x (2% house edge).
- `/transactions` shows your own recent history privately; staff with Manage
  Server can view any member.
- `/economy stats` shows members with coins, wallet and bank totals, and the
  last 7 days of activity for this server.
- `/balance` shows badges for savings, streaks, work level, bank and
  collection. They pay nothing. Active shields and boosts are shown only to
  the member.
- The dashboard's economy settings gain work level bonus, interest and rob
  settings, and the shop item form gains effect, duration and boost options.

### Changed
- `/work` uses a cryptographic random number generator, and its pay, XP and
  cooldown are one guarded update, so running it twice at once pays once.
- Refunds (a failed role grant or a failed `/pay`) and gamble winnings go to
  the bank when the wallet is at its maximum instead of being lost.

### Security
- Shop roles with staff permissions (Administrator, Manage Server, Roles,
  Channels, Messages or Webhooks, Kick, Ban, Timeout, Mention Everyone, View
  Audit Log and similar) are refused in `/shop add`, `/shop edit` and on the
  dashboard, even for the owner. The check runs again when the role is handed
  out, so a role that gains permissions later is never granted and the buyer
  is refunded or keeps the item.
- `/economy reset` removes the balance in one update, so a credit landing at
  the same moment can no longer go missing from the audit log.
- Bets that are not whole positive numbers, and invalid dice faces, are
  refused before any coins move.

## [3.9.0] - 2026-11-11

### In short

- /massban bans up to 50 users at once.
- The join log warns about likely alt or throwaway accounts.
- /case user has filters and page buttons.
- Automod no longer stacks punishments when someone spams a burst of messages.
- The website changelog got a new timeline look.

Moderation reliability and quality-of-life. Upgrade notes: one new slash
command (`/massban`) and new options on `/case user`, so commands are
re-registered on deploy (or run `npm run deploy`). Mongo builds three new
indexes on the case and warning collections the first time the bot starts.
No new permissions or environment variables.

### Added
- `/massban user_ids: reason:` bans up to 50 user IDs or mentions at once for
  raid clean-up. It uses the same hierarchy rules as `/ban`, skips you, Aegis,
  the owner and anyone already banned, asks for confirmation, checks roles
  again before acting, records one case per ban and posts one mod-log entry.
  Members get no DM and no appeal code.
- `/case user` has `action:` and `hide_revoked:` filters, First and Last
  buttons when there are more than two pages, and shows the real total when a
  member has more than 100 cases.
- The Member Joined log flags likely alt or throwaway accounts: accounts under
  a day, a week or 30 days old, no profile picture, generated-looking names,
  and members who come back with earlier bans, kicks, timeouts or warnings in
  the server. The entry turns orange or red. These are hints only; nothing
  happens automatically.
- Discord rate limits, gateway errors and shard disconnects are now logged
  (rate-limit lines at most once a minute per route).

### Changed
- `/infractions` counts cases and warnings separately (warnings used to be
  counted twice), marks revoked cases, and shows full case and warning IDs
  that work with `/case view` and `/case edit`.
- Batch verification (`/verify batch`) looks members up in one request
  instead of one per ID, and says up front when the verified role is missing,
  managed or above Aegis's role.
- Website redesign. `/changelog` and `/dashboard/changelog` share one
  timeline with a Bot and Dashboard switch, version badges, change-type
  filters, search down to single entries and a new `/changelog.json` feed.
  `/status` has a live banner with auto-refresh, active incidents at the top
  and a gateway latency chart (`/api/status` adds `pingMs` history). The home,
  commands, docs, troubleshooting and 404 pages are rebuilt: permission badges
  and copyable usage on `/commands`, filters that work without JavaScript,
  copy buttons on docs command blocks, deep links to each troubleshooting fix
  and command search on the 404 page. The Content Security Policy is unchanged.

### Fixed
- An automod burst no longer stacks penalties. Ten quick messages over the
  spam limit used to give ten warnings (enough to trigger an escalation ban),
  ten timeout cases and ten log entries. Now the first hit punishes and logs,
  and further hits in the next 60 seconds are only deleted; the next log entry
  says how many were folded in. A member who is already timed out is not timed
  out again.
- Shutdown runs once even when Fly sends a second signal, disconnects from
  Discord before closing the database, cancels giveaway timers, and exits
  after 10 seconds if a step hangs.
- `/case view` no longer fails on a reason or details longer than an embed
  field allows.
- The bot used the deprecated `ready` event for startup work; it now uses
  `clientReady`.

## [3.8.0] - 2026-11-05

### In short

- Economy: a bank, /weekly rewards, /crime and optional gambling.
- Shop items can give a role for a set number of hours.
- Media that Discord flags as explicit or gory is hidden automatically (on by default).
- /pay has limits to stop abuse, like needing 24 hours in the server first.

A bigger economy with a bank, weekly rewards, crime, optional gambling and
usable shop items, plus moderation and privacy fixes. Released alongside
dashboard 1.3.0 (see `DASHBOARD_CHANGELOG.md`).

Upgrade notes: six new slash commands (`/weekly`, `/deposit`, `/withdraw`,
`/crime`, `/gamble`, `/use`), so commands are re-registered on deploy. No
migration, new permissions or environment variables. Existing accounts start
with an empty bank. In servers that already have the economy on, `/pay` now
needs 24 hours in the server and is limited to 10,000 coins a day by default.
Gambling stays off until a manager turns it on.

### Added
- Economy bank: `/deposit` and `/withdraw` take a number, `all` or `half`. An
  optional bank limit, and `/leaderboard` ranks by wallet plus bank, or by
  wallet or bank alone with `sort:`.
- `/weekly` pays 500 coins every 7 days by default. `/crime` has a 50% success
  chance, a 50 to 250 coin reward and a fine on failure that is never more
  than your wallet, with a 2-hour cooldown.
- Optional gambling with `/gamble coinflip`, `/gamble slots` and
  `/gamble info`, off by default, with minimum and maximum bets, a cooldown, a
  daily loss limit and a 2 to 3.6% house edge.
- Shop items can give a role for a set number of hours, give it on `/use`, and
  have a per-member limit. `/shop sell` buys items back at 50% by default.
- `/economy risk` holds the crime and gambling settings. `/economy config`
  gains weekly, bank, pay and sell-back settings.
- Flagged media guard, on by default: media Discord flags as explicit, gore or
  self-harm is left out of starboard posts, ModMail relays and ticket
  transcripts in channels that are not age-restricted, with a note saying why.
  `/config media-safety` turns it off or switches to spoilered links.
- When Discord flags a starred message's media after it reached the
  starboard, the starboard post is edited to remove it (or deleted if the edit
  fails). A starboard post Discord flags itself loses its image too.

### Changed
- `/pay` needs 24 hours in the server by default, has a daily sending limit
  and an optional tax, and records the tax in transactions.
- `/balance` shows wallet, bank, total, streak and when weekly and crime are
  ready. `/inventory` shows quantities. `/economy reset` clears the bank too.
- The daily streak bonus length is now a setting (7 days by default).
- The invite filter matches allowed invite codes exactly, since Discord codes
  are case-sensitive. The server's vanity link still passes in any case.
- The AutoMod button on `/dashboard` shortens long exempt role and channel
  lists ("and N more") so it always fits in one message.
- `/config view`, `/config overview` and `/diagnostics` show the flagged media
  setting.

### Fixed
- `/softban` stops with a clear message when Discord can't confirm whether the
  user is already banned, so it can no longer lift an existing ban.
- When a reminder's DM can't be delivered, the channel message only pings you
  and asks you to allow DMs. A private reminder's text stays private.
- `/starboard top` no longer looks up deleted messages again on every load.
- The `scripts` folder is typechecked again, and the dashboard fixture script
  compiles with the newer automod settings.

## [3.7.3] - 2026-11-04

### In short

- /temprole gives a member a role for a set time.
- /softban removes a member's recent messages without keeping them banned.
- /starboard top shows the most-starred posts.
- Fixes for the link filter, voice logs and bulk-delete logs.

Temporary roles, softbans and a starboard leaderboard, with dashboard
additions in 1.2.5 (see `DASHBOARD_CHANGELOG.md`).

Upgrade notes: two new slash commands (`/temprole`, `/softban`) and a new
`/starboard top` subcommand, so commands are re-registered on deploy. No new
environment variables or permissions. Requires Node 22 or newer.

### Added
- **`/temprole`** gives a member a role for a set time (`add user role
  duration`, 1 minute to a year) and takes it off when it runs out, even after
  a restart. Re-adding moves the end time later; `/temprole remove` ends one
  early and `/temprole list` shows what is running. Each one is logged and
  recorded as a case.
- **`/softban`** bans and immediately unbans a member to clear 1 to 7 days of
  their messages (default 1). It DMs them first unless `silent`, follows the
  same role checks as `/ban`, refuses members who are already banned, and
  records a `softban` case.
- **`/starboard top`** ranks the server's most-starred posts for the past
  week, past month or all time, with links to the original and the starboard
  post, a short excerpt, and the members with the most stars. Add `user` to
  see one member's posts, or `share:true` to post the list in the channel.

### Changed
- `softban` and `temprole` are new case types in `/case search`,
  `/modhistory`, `/infractions`, `/modstats` and `/modreport`.
- Starboard entries now save a short excerpt of the original message and the
  channel they were posted in; older entries fill in their excerpt the next
  time they are starred or listed.

### Fixed
- An allowed link followed by punctuation, such as `(https://youtube.com)` or
  `https://youtube.com.`, is no longer treated as a blocked domain by the link
  filter.
- The link filter's allowed-domains list could be bypassed with a backslash:
  `https://evil.example\.youtube.com` opens evil.example in a browser but
  passed as a youtube.com subdomain. A backslash now ends the hostname.
- Pinning a message Aegis no longer had cached, starting a thread on it, or a
  late link preview was logged as a "Message Edited" entry (and re-ran automod
  on it). Without the old text, an update now counts as an edit only when the
  message was edited in the last few minutes.
- The voice activity log named voice channels Aegis can't see. Moving into
  or out of one now reads as a plain leave or join of the visible channel.
- A bulk-delete log entry was lost entirely when Aegis lacked Attach Files in
  the log channel, because Discord refused the transcript. The entry is now
  posted without the file and says why.
- `/welcome test` said a text-only welcome or goodbye would fail when Aegis
  lacked Embed Links in its channel. Embed Links is now only required when the
  message has an embed.
- `/config overview`, `/diagnostics` and `/dashboard` ignored the invite,
  duplicate-message and emoji rules, so a server using only those was told
  automod was off. They now count all eight rules.
- `/giveaway list` failed with ten running giveaways once their prizes and
  bonus roles pushed the reply past Discord's 2000-character limit. It now
  lists what fits and says how many more there are.
- The `/giveaway reroll` picker offered cancelled giveaways, which can't be
  rerolled. It now lists only giveaways that ended with a draw.
- In servers with membership screening, a member held back by Incident Mode's
  join gate still got the welcome auto-role once they passed screening. A
  member under a timeout no longer gets it.
- A temporary role that ran out right after a restart could be reported as
  "not removed" and dropped, because Aegis had not loaded its own member yet.
  It now loads itself first, and a failed lookup is retried.

## [3.7.2] - 2026-11-04

### In short

- /case search finds cases by member, moderator, action or reason.
- /config overview shows every module at a glance.
- New automod rules, including an invite filter and an allowed-links list.
- Message edit logs show what changed.
- Giveaways can give bonus entries to a role, and /giveaway cancel stops one without winners.

Stronger automod, full server activity logs, new lookup commands, giveaway
bonus entries and cancelling, plus reliability fixes and quality-of-life
improvements across moderation, trust, diagnostics and the dashboard.
Includes additions to dashboard 1.2.4 (see `DASHBOARD_CHANGELOG.md`).

Upgrade notes: three new slash commands (`/avatar`, `/roleinfo`,
`/channelinfo`) and new subcommands, so commands are re-registered on deploy.
No new environment variables or permissions. Requires Node 22 or newer. The
new invite, duplicate and emoji automod rules start off. Voice activity
logging starts off; edit, bulk-delete, role, nickname and channel logs follow
each server's existing category toggles.

### Added
- **`/case search`** finds cases and warnings by member, moderator, action,
  reason text and date (`since:7d`, `until:2026-10-31`), showing the newest
  ten and the total.
- **`/config overview`** shows every module at a glance (on, off, or on but
  missing a channel or step) with the permissions Aegis lacks.
- **`/remindme edit`** changes a pending reminder's text, time or repeat
  without cancelling it.
- **New automod rules.** `/automod invites` blocks invites to other servers
  (catching zero-width tricks and short links like dsc.gg) while your own
  vanity invite and codes you allow pass. `/automod duplicates` acts on the
  same message sent over and over. `/automod emoji` limits emoji walls and
  catches zalgo text without flagging Vietnamese or Hindi.
- `/automod links allow` and `unallow` keep an allowed-domains list; a domain
  passes with its subdomains, lookalikes such as `youtube.com.evil.example`
  do not.
- `/automod timeout minutes:` sets how long the timeout action lasts
  (1 to 10,080 minutes; it was always 5).
- **Server activity logs.** Message edits now show before, after and what
  changed. Bulk deletes are logged with a text file of every cached message.
  Role and nickname changes, channel creates, deletes and updates, and voice
  joins, leaves and moves are logged too. Voice activity is a new log
  category that stays off until a server turns it on in `/logging status`.
- **`/avatar`**, **`/roleinfo`** and **`/channelinfo`** look up a member's
  avatar (or server avatar) with download links, a role's colour, members and
  notable permissions, and a channel's type, topic, slowmode and settings.
- **`/welcome test`** posts the saved welcome or goodbye message for real in
  its channel, with you standing in for the member and no pings, after
  checking the channel and Aegis's permissions there.
- New welcome and goodbye variables: `{memberOrdinal}` (for example
  "1,204th") and, for goodbyes, `{timeInServer}` (for example "3 months").
- **Giveaway bonus entries.** `/giveaway start bonus_role: bonus_entries:`
  gives holders of a role 2 to 10 entries, stacking with the booster bonus.
- **`/giveaway cancel`** ends a giveaway without drawing winners. A cancel
  and an end pressed together cannot both win, and a cancelled giveaway can
  never be rerolled.

### Changed
- **The low-trust role follows the score.** With the Trust Score role set in
  `/trust config`, Aegis now re-checks a member a few seconds after one of
  their cases or warnings is added, revoked or removed, and gives or takes
  away the role to match. A slow background sweep (every six hours, up to
  1,000 members and 50 role changes per server per pass, one change a second)
  catches scores that change with time. Only the configured role is touched,
  never one that is managed or above Aegis, and nothing happens while the
  integration is off. Changing the trust settings re-checks the server.
- **`/diagnostics` checks channels.** Every channel a module posts in (logs,
  welcome, goodbye, suggestions, starboard, ticket transcripts, verification,
  staff digest) is checked for View Channel, Send Messages and Embed Links,
  with hidden and deleted channels called out, ahead of Discord hiding
  channels from bots without View Channel on 2026-11-16. When ModMail is set
  up, its staff channel is checked for Create Private Threads, Send Messages
  in Threads and Manage Threads (or the forum equivalents). The automod line
  now counts the caps rule too.
- Ticket transcripts list who took part (with message counts), how long the
  ticket ran from first to last message, and a divider for each day.
- **`/purge` result is simpler.** It says "Deleted X of Y" and, when some
  were skipped, why: already gone, older than 14 days, or failed. The
  progress bar is gone.
- **Health check.** `GET /health` now returns 503 when the Discord gateway or
  the database has been down for over a minute (never in the first two
  minutes after start), and `fly.toml` checks it every 30 seconds. The JSON
  also reports `gateway` and `database`.
- **Failed DMs and posts are logged.** Notice DMs, welcome and goodbye posts,
  ModMail relays, starboard posts and reminder pings that Discord refuses are
  logged with what failed and why (closed DMs only at debug level).
- Requires Node 22 or newer (`engines` in `package.json`). Updated
  discord.js 14.28.0, mongoose 9.11.4, express 5.3.0 and dotenv 18.0.9.
- Split the largest command, service and web files into smaller modules.
  No behavior change.
- `/automod status` covers all eight rules, with toggle buttons in two rows.
- Settings import on the dashboard now brings over the invite, duplicate and
  emoji rules and the timeout length.
- Winner DMs name the server, link to the giveaway and name the host.

### Fixed
- **`/purge`:** if one batch of deletions failed (a rate limit or a
  permission change mid-run), the whole result was lost: no case, no mod-log
  entry, and the moderator was told nothing was deleted. Each batch now runs
  on its own, and the case and log are recorded whenever anything was removed.
- **Welcome role after membership screening** was skipped when the member was
  not in Aegis's cache (for example after a restart), because Discord sent the
  update without the old pending state. A member who joined in the last 7
  days, is no longer pending and lacks the role now gets it.
- **Kick, ban and timeout results** said "DM Sent: Yes" even when the member's
  DMs were closed. They now say whether the DM went through, and a ban says
  when the appeal code DM did not arrive so staff can share it.
- **Reminders** were lost when the DM failed and the reminder was DM-only.
  Aegis now pings the member in the channel the reminder was set from.
- **Mod-log categories:** automatic escalations, unbans, expired temporary
  bans, `/removetimeout` and `/clearwarnings` ignored the moderation-actions
  category, so they went to the main log channel even when moderation actions
  had their own channel or were turned off.
- Automod "warn" added a warning but never ran escalation, so automod
  warnings never reached your escalation thresholds.
- Automod "timeout" left no moderation case; it now records one and logs the
  result, including a failure.
- Imported automod settings with an unknown action (for example `ban`) were
  saved as-is and the rule then did nothing; unknown actions now fall back to
  the rule's default.
- The Message Edits, Role Changes and Channel Events log toggles were offered
  but nothing ever posted to them.
- Giveaway winner DMs were only sent when the giveaway channel was still
  reachable.

## [3.7.1] - 2026-11-02

### In short

- A simple economy you can turn on per server (off by default).
- Mention @Aegis on its own to see where to start.
- Automod rules can skip certain roles or channels, one rule at a time.
- Slow commands no longer fail with "This interaction failed".

The economy release. Servers can turn on a simple, per-server economy with
daily rewards, work, payments, a shop that can sell roles and a leaderboard,
managed from slash commands or the new dashboard Economy page. It also adds a
clear starting point for people new to Aegis (from the top.gg review) and a
round of improvements and fixes. Includes dashboard 1.2.4 (see
`DASHBOARD_CHANGELOG.md`).

Upgrade notes: eight new slash commands (`/balance`, `/daily`, `/work`,
`/pay`, `/leaderboard`, `/shop`, `/inventory`, `/economy`), so commands are
re-registered on deploy. The economy is off in every server until a server
manager turns it on. No new environment variables. The invite's permissions
changed after the top.gg permission review (integer `1099645938774` →
`1460691659798`: adds Manage Roles, Attach Files and the ModMail thread
permissions, drops Add Reactions). Servers that already have Aegis keep the
permissions they granted; `/diagnostics` lists anything missing, and
re-inviting from `/invite` grants the rest without kicking the bot.

### Added
- **Economy (opt-in, per server).** Off by default; a server manager turns it
  on with `/economy toggle` or on the dashboard.
  - `/balance [user]` shows coins, and for yourself when `/daily` and `/work`
    are next ready.
  - `/daily` pays once every 24 hours (configurable) with a streak bonus for
    up to 7 days in a row; `/work` pays a random amount once an hour. Both
    say exactly when you can try again ("in 3 hours"), and cooldowns are kept
    in the database, so a restart never resets them.
  - `/pay user amount` sends coins to another member. It refuses yourself,
    bots and people who aren't in the server, and asks you to confirm large
    amounts (1,000 or more by default). Only the recipient is pinged.
  - `/leaderboard` lists the richest members ten per page with Prev and Next
    buttons, and never pings anyone.
  - `/shop view`, `/shop buy item` (the item list suggests names, prices and
    stock as you type) and `/inventory [user]`. Items can have limited stock
    and can hand out a role.
  - Staff (Manage Server): `/economy config` sets the currency name and
    emoji, daily and work amounts, cooldowns and the pay confirmation amount;
    `/economy give|take|reset` adjust a member's balance and are posted to the
    mod log with who did it and why; `/shop add|remove|edit` manage the shop.
  - Balances are whole coins, never negative and capped at one trillion.
    Transactions are kept for 90 days.
- **Economy settings in the dashboard backup.** The Modules & backup export
  now includes the economy's settings (currency, amounts, cooldowns and the
  pay confirmation threshold), and importing a file restores them. Balances,
  inventory and shop items are deliberately not exported.
- **A clear starting point for new users.** Mentioning Aegis on its own
  (`@Aegis`, or `@Aegis help`) now answers with a short help card: "I use
  slash commands. Start with /help", the main areas with example commands,
  and Commands, Dashboard, Support server and Invite buttons. The card never
  pings, answers each channel at most once every 10 seconds, stays silent
  where Aegis can't send embeds, and runs after automod and before
  autoresponders.
  - Typing exactly `a!help`, `!help` or `aegis help` (any case) shows the
    same card. This is not a prefix-command system; nothing else is read.
  - In DMs, `help`, `/help`, `!help`, `hi` or `hello` get the help card with
    a note on how to reach a server's staff through ModMail, instead of
    opening a ticket. A greeting sent during an open ModMail conversation is
    still passed to the staff. Someone whose first DM finds no ModMail server
    in common also gets the card.
  - When Aegis is added to a server it posts one short welcome ("Thanks for
    adding Aegis! Run /help to get started", with a Dashboard button) in the
    system channel, or the highest text channel it can post in. It never
    pings, skips silently without permission, and is not repeated if the
    server re-adds Aegis within 30 days. Set `JOIN_WELCOME=off` to turn it
    off.
  - `/help` has a "New here?" line pointing at `/dashboard` and
    `/diagnostics` when the member can run them.
- **Per-rule automod exemptions.** `/automod exempt addrole|removerole|
  addchannel|removechannel` take an optional `rule:` (blocked words, links,
  mention spam, message spam, caps and floods), so a role or channel can skip
  one filter and still be covered by the others, for example links allowed
  in #links. Without `rule:` an exemption still covers every rule. A thread
  follows its parent channel's exemptions, and `/automod status` lists the
  per-rule ones.
- `/help`, the commands page, the features page and the docs have an Economy
  section.

### Changed
- Tidied code comments, log lines and the operator docs (no behavior change).
  Startup and registration log lines are plain text without emoji.
- Server-only commands are registered for servers only, so Discord no longer
  lists them in the slash menu in DMs. Commands that work in DMs (`/help`,
  `/about`, `/ping` and the like) are unchanged.
- A command that takes longer than about 2.5 seconds now acknowledges itself
  before Discord's three-second deadline, so the member gets the real answer
  instead of "The application did not respond". Replies the command marks
  private stay private.
- `/userinfo` shows when a member's timeout ends, and their balance when the
  economy is on.
- `/serverinfo` shows the creation date as well as how long ago it was.
- The privacy policy lists what the economy stores and for how long.
- Internal: the ticket service is split into smaller modules (closing,
  transcripts and auto-close; settings). No behaviour change.
- `/warn` now lists Kick Members and Ban Members under "some parts use" (its
  escalations can kick or ban), so `/help`, the commands page and the
  permission audit match what it does. The invite is unchanged
  (`1460691659798`); both were already requested for `/kick` and `/ban`.
- `/appeal submit` with an unknown code now says no appeal with that code was
  found for your account, instead of "no pending appeal".

### Fixed
- **Ticket creation works without Attach Files (top.gg review).** Discord
  refuses a permission overwrite that grants a permission the bot does not
  hold, so a server invited before Attach Files was added could not create a
  ticket at all. Ticket channels now only grant permissions Aegis itself has;
  Attach Files stays optional and transcripts still work without it.
  - If Aegis is missing **Manage Channels**, pressing Create Ticket says so by
    name and explains how to fix it, instead of a generic error. An existing
    open ticket is reused and linked rather than reported as a failure.
  - `/ticket setup` checks View Channel, Send Messages and Embed Links in the
    target channel first, and reports a refused panel post with the reason
    instead of failing silently.
- **Buttons that are no longer active say what to do (top.gg review).** A
  button or menu from before a restart, or one whose timer ran out, now
  answers "Run the command again to get a fresh one" instead of leaving the
  member with Discord's "This interaction failed". Buttons owned by a running
  command keep working normally.
- `/pay` now finds a recipient who has not spoken recently (they were reported
  as "not in this server" when not cached). `/leaderboard` tells other members
  that only the person who ran the command can change pages, rather than
  ignoring them. Resetting an already-empty balance no longer writes a
  zero-value transaction to the log.
- **`/lock` asked for the wrong permission (top.gg review).** It declared
  that Aegis needs Manage Channels, but a lock only changes @everyone's Send
  Messages override, which Discord gates on **Manage Roles** (called *Manage
  Permissions* in a channel's settings). `/lock channel`, `/lock category`,
  `/lock unlock`, `/lock server`, `/lock status`, the timed auto-unlock, the
  Undo button and Incident Mode's lockdown now need Manage Roles, plus View
  Channel and Send Messages in each channel (Discord only lets a bot deny a
  permission it holds itself), and never Manage Channels. The code only edits
  permission overwrites; nothing renames or otherwise edits the channel.
  - Aegis checks those three permissions in the target channel before it
    posts anything and explains what to fix, privately. A refused edit says
    whether it was Missing Permissions or Missing Access instead of "Check my
    permissions". `/lock category` and `/lock server` skip channels where
    Aegis lacks them and say how many.
  - Members running `/lock` still need **Manage Channels** (unchanged): it is
    the usual channel-moderation permission and, unlike Manage Roles, doesn't
    also let a moderator hand out roles.
- **Permission audit of every command (top.gg review).** Each command's
  declared bot permissions were checked against the Discord API calls it
  makes. Permissions only a subcommand, button or background feature uses are
  now declared separately (`featurePermissions`): they are requested on the
  invite and listed on the command reference ("Some parts use"), but checked
  where they are used, so the rest of the command works without them.

  | Command | Aegis needed (before) | Aegis needs (after) |
  |---|---|---|
  | `/lock` | Manage Channels | Manage Roles (+ View Channel, Send Messages in the channel) |
  | `/purge` | Manage Messages | Manage Messages, Read Message History |
  | `/giveaway` | Send Messages, Add Reactions | Send Messages, Embed Links (entries are a button) |
  | `/automod` | Manage Messages, Moderate Members (blocked every subcommand) | none up front; parts use Manage Messages, Moderate Members |
  | `/ticket` | none | parts use Manage Channels, Manage Roles, Attach Files |
  | `/modmail` | none | parts use Create Private Threads, Send Messages in Threads, Manage Threads |
  | `/incident` | none | parts use Manage Channels, Manage Roles, Moderate Members, Kick Members |
  | `/escalation` | none | parts use Moderate Members, Kick Members, Ban Members |
  | `/verify` | none | parts use Manage Roles, Kick Members |
  | `/appeal` | none | parts use Ban Members |
  | `/warn` | none | parts use Moderate Members (quick timeout) |
  | `/welcome`, `/trust`, `/rolepanel`, `/shop` | none | parts use Manage Roles |

  Every other command was already right (`/slowmode` Manage Channels,
  `/timeout` and `/removetimeout` Moderate Members, `/nickname` Manage
  Nicknames, `/ban` and `/unban` Ban Members, `/kick` Kick Members).
- **The invite asks for the right permissions.** Permissions integer
  `1099645938774` → **`1460691659798`**. Added: Manage Roles (locks, roles
  and ticket members were missing from the invite entirely), Attach Files
  (ticket transcripts), Create Private Threads, Send Messages in Threads and
  Manage Threads (ModMail). Removed: Add Reactions (nothing reacts in a
  server). Administrator, Manage Server and View Audit Log are not requested;
  Manage Server is documented as optional (Incident Mode's "pause invites").
- `/diagnostics` and the dashboard's missing-permission notice now check
  exactly the invite's permissions, with what each one is for. They used to
  ask for View Audit Log (unused) and report it missing on every fresh invite.
- Permission errors named some permissions as raw numbers (for example
  `/nickname` said "134217728"), and `/help` showed "Required permission" for
  them. Both now use Discord's names.
- The docs' "What Aegis needs" table explains why each permission is
  requested; README and DEPLOYMENT list the permissions and the integer.
- The Security button on `/serverinfo` showed Discord's raw numbers (for
  example "Verification Level: 2") instead of names; it now reads like the
  main card. The Roles button no longer runs past Discord's message limit on
  servers with many or long role names, and "Forum Forums" reads "Forums".
- Applying a preset (`/preset apply`) reset the caps filter to off and
  cleared every automod role and channel exemption. Automod saves now only
  change the fields they name, so presets, the dashboard form and commands
  keep everything else.
- The quick-toggle buttons under `/automod status` saved the settings as they
  were when the message was posted, undoing any change made elsewhere in the
  three minutes the buttons stay active. Each press now reads the current
  settings first.
- `/help` in a DM with Aegis answered "I couldn't verify my permissions in
  this server" instead of the help menu. Bot permissions are now only checked
  in servers, and `/help` is registered explicitly for servers and DMs.
- A `/help` category page with very many commands is cut at Discord's embed
  limit instead of failing to load.
- **Ban appeals:** an appeal decided by staff while the member was still
  typing in the appeal form had its text changed afterwards. The text is now
  saved only while the appeal is pending, and the member is told it was
  decided. Closing the form is no longer logged as an error.
- **Escalation:** when a warning reached a timeout or kick threshold after the
  member had already left, `/warn` said the action was "applied
  automatically" although nothing happened. It now reports no escalation.
  Escalation bans also carry the audit-log reason like the other actions.
- **`/warn` quick timeout** now records a moderation case and a mod-log entry
  (it left no record before), and a second press doesn't time the member out
  twice.
- **`/warn` history button** failed for members with many long warnings (the
  reply passed Discord's 2,000-character limit). Reasons are shortened in
  that list.
- **`/watchlist list`** failed with a long watch list (over Discord's
  4,096-character embed limit). It shows the newest 25 and counts the rest.
- **Reminder snooze:** pressing Snooze twice quickly created two reminders.
- **ModMail:** a second DM sent while Aegis was still opening the
  conversation was dropped with ⚠️. It now waits for the thread and is
  relayed.
- **Member joins:** if the server's settings couldn't be read (a brief
  database error), the verification auto-kick for that join was skipped
  along with the welcome. Only the welcome is skipped now.
- `/sync` (owner only) could fail once the list of registered commands passed
  Discord's 1,024-character field limit; the list is now shortened to fit.

### Security
- Every balance change is one atomic database update with its guard in the
  query (enough coins, under the cap, cooldown not already claimed), so two
  commands at once can't spend the same coins twice, overdraw a balance or
  claim `/daily` twice.
- Shop roles must be below Aegis's highest role and below the staff member's
  own (the server owner is exempt), never @everyone or an integration role.
  Aegis checks again at the moment of purchase and refunds the buyer if the
  role can't be given.

## [3.7.0] - 2026-11-02

### In short

- ModMail: members DM Aegis to reach your staff.
- Incident Mode: one command locks things down during a raid.
- Trust Score v2 explains why a member got their score.
- An optional weekly staff digest.
- A public status page and undo buttons for quick changes like /lock and /slowmode.

The safety and staff-tools release. It adds ModMail (members DM Aegis to reach
staff), Incident Mode (raid protection that puts the server back exactly as it
was), Trust Score v2 (an explainable 0–100 score per member), an opt-in weekly
staff digest and a reworked public status page, plus a large round of command
fixes, quality-of-life improvements across the bot, dashboard and website, and
a rewritten official-server playbook. Includes the rest of dashboard 1.2.3 (see
`DASHBOARD_CHANGELOG.md`).

Upgrade notes: Aegis now asks for the non-privileged Direct Messages intent
(for ModMail); no privileged intents were added and no environment variables
are required. Incident Mode uses Manage Channels, Manage Roles and Manage
Server when they are granted and skips what it can't do. Several commands
gained subcommands or options, so slash commands are re-registered on deploy;
existing options keep their names.

### Added
- **ModMail (`/modmail`).** Members DM Aegis to reach a server's staff. If
  they share one server with ModMail on, a private thread (or forum post)
  opens in the staff channel; if several, Aegis asks which server.
  - Staff answer with `/modmail reply`, the Reply and Reply anonymously
    buttons, saved snippets (`/modmail snippet add|remove|use|list`) or by
    starting a thread message with the relay prefix (default `=`). Ordinary
    thread chat is never sent to the member.
  - `/modmail close [reason]` asks for confirmation, tells the member, locks
    the thread, posts a summary to the mod log and keeps the transcript for
    90 days.
  - `/modmail setup` (Manage Server) picks the staff channel and staff role;
    `/modmail block` and `/modmail unblock` stop or allow a member.
  - One open conversation per member per server, rate limits on DMs and new
    conversations, and attachments relayed as links up to 25 MB.
- **Incident Mode (`/incident start|end|status|auto`).** One command applies
  slowmode, locks every public channel (or one channel, or the channels saved
  on the dashboard), gates new accounts younger than a set age (time out or
  kick) and can pause server invites.
  - It ends on its own after a set time (up to 24 hours, default 1 hour) or
    with `/incident end`, and restores exactly what it changed, even after a
    restart mid-incident.
  - Every step is recorded on the incident's timeline.
  - `/incident auto` can start it when many accounts join at once (off by
    default; the join count and window are configurable).
- **Trust Score v2 (`/trust user`, `/trust config`).** An explainable 0–100
  score per member built from account age, time in the server, verification,
  active days in the last 30, cases and warnings (weighted by severity and
  how recent they are), automod hits and Incident Mode join-gate flags. Each
  factor is listed with its points.
  - `/trust user` needs Moderate Members and is always private.
  - `/trust config` (Manage Server) sets the weights preset (strict, balanced,
    lenient), the low-trust threshold and three integrations, all off by
    default: link filtering only for low-trust members, a trust threshold for
    Incident Mode's join gate, and a low-trust role on join.
  - `/userinfo` shows the same score to moderators.
- **Weekly staff digest (`/digest setup|preview|disable`).** Opt-in. One
  embed a week in the mod log or a chosen channel: cases by type and
  moderator, joins and leaves, automod hits, incidents, the change in
  low-trust members, open tickets, appeals and ModMail, top moderators and the
  lowest-trust members (named, never pinged). Day and hour are set in your
  time zone (default UTC); it posts at most once a week per server and
  survives restarts.
- **Public status page.** `/status` shows each component (bot gateway,
  Discord API latency, database, command registration, dashboard and
  website) with live metrics, 24-hour and 7-day uptime bars and posted
  incident or maintenance notices. The same data is available as JSON at
  `/api/status`.
- **Links into the dashboard and docs from Discord.**
  - Warn, timeout, kick, ban and purge confirmations and their mod-log
    entries carry buttons for the case page, the member's case history and
    the server dashboard.
  - `/userinfo` has a Member page button.
  - `/help` links each command to its docs section and its entry on the
    website, shows the permissions each command needs, and has an Add Aegis
    button.
- **Undo for quick changes.** `/lock` (one channel), `/slowmode` and
  `/nickname` replies have an Undo button for 60 seconds. Only the moderator
  who made the change can press it; it checks their permissions again and
  puts back exactly what was there before (the previous slowmode, nickname
  or channel permission).
- **Pick IDs instead of pasting them.** `/automation cancel` suggests your
  scheduled tasks (every task in the server with Manage Server), and
  `/appeal view` and `/appeal review` suggest appeal codes to members with
  Ban Members (`review` only offers pending appeals).
- **Giveaway requirements:** `/giveaway start` takes `min_account_age` and
  `min_server_days`, shown on the giveaway post. Members who don't qualify
  are told privately how many days they have left.
- **`/ping`** shows 24-hour uptime and explains a slow or still-connecting
  gateway in plain words.
- **New options:** `/nickname reason:`, `/serverinfo ephemeral:`, reason
  suggestions on `/kick`, and note-ID suggestions on `/note delete`.
- **Website.**
  - A reworked `/features` page, organised by category with in-page
    navigation, "on the dashboard" badges, a comparison section and invite
    and dashboard buttons. Every command it names links to its entry on
    `/commands`.
  - Search (Ctrl/Cmd+K) matches loosely, groups pages, commands and
    subcommands, works with the arrow keys, remembers recent searches and
    jumps straight to a subcommand.
  - The commands page filters by who can use a command (everyone, moderator,
    admin) and by subcommands or autocomplete, lets you pin commands, and
    keeps the filters in the address bar so a filtered view can be shared.
  - Docs headings have copy-link buttons, `/command` mentions link to the
    command reference, and a previous/next pager follows the section you are
    reading.
  - The changelog can be filtered by version, command or fix, marks the
    newest release as Latest, and has a copy link per release.
  - The footer links back to the top, Features, Commands and Docs.
- **Official-server playbook (`server.md`).** Every channel now has a
  paste-ready topic, its slowmode and permissions, and what Aegis posts there,
  plus channel conventions, a setup order using real commands and a
  pre-launch checklist. A test checks every command it documents against the
  live command definitions.

### Changed
- `/trust user` is the main Trust Score command. `/trustscore` still works
  (same options) and now shows the v2 score with a note pointing at
  `/trust user`.
- Permission errors name the missing permission, say where to fix it (Server
  Settings → Roles or Integrations, or the channel's permissions), link the
  permissions guide and point at `/diagnostics`.
- Replies share one footer style, and `/note delete` asks for confirmation.
- `/nickname` shows the old and new name, logs the reason, says when nothing
  would change and refuses the server owner up front.
- `/slowmode` shows custom values as "1 minute 30 seconds" (was "1.5
  minutes"), and its channel pickers only offer channels that support
  slowmode.
- Purge and timeout extensions record their case first, so the confirmation
  can link to it.
- Activity tracking also keeps the days a member was active in the last 30
  days (dates only, never message content) for Trust Score.
- Links to the website, docs, cases and the support server come from the
  deployment's own settings, so a staging copy no longer links to production.
- Large source files were split into smaller modules (channel locking, guild
  settings, the web server, database models, giveaways, the scheduler and the
  dashboard data layer). Behaviour is unchanged.

### Fixed
- **Giveaways:** ending and rerolling at the same moment, or two ends at once
  (a moderator pressing End as the timer fires), could overwrite the winners.
  Each step now happens in one database update, the slower action gets a
  short explanation, and a giveaway left half-ended by a restart is finished
  when Aegis starts.
- **Scheduled messages:** a repeating message whose run was missed by more
  than a day (bot offline) silently stopped; it now resumes at its next slot
  without a burst of old posts. One-off tasks too old to run are cleaned up
  instead of staying in the database forever.
- `/lock server` skips channels hidden from Aegis, private channels and
  channels that are already locked. Timed unlocks survive a restart, and
  giving both `duration` and `duration_minutes` is refused instead of picking
  one.
- The welcome auto-role is no longer given to members still in Discord's
  membership screening (it let them skip the rules); they get it once they
  pass. A role above Aegis is skipped with one warning instead of an error on
  every join.
- Buttons and menus that expired or hit a Discord error answer with a short
  notice instead of "This interaction failed".
- `/slowmode` checks Manage Channels in the target channel, for you and for
  Aegis, so channel overrides are respected; the quick-adjust buttons too.
- `/announce` and `/embed` refuse to post where you can't post yourself, and
  `/announce` pings need Mention Everyone in that channel.
- `/note delete` rejects malformed IDs with a clear message, and deleting
  another moderator's note needs Manage Server.
- `/userinfo` and `/serverinfo` no longer time out on large servers or a slow
  database, and the `/userinfo` trust field no longer counted only the five
  newest cases.
- `/ping` reports "Timed out" after 2 seconds instead of hanging when the
  database stalls.
- `/autoresponder` toggling reports the real result, and embed size limits
  are checked after placeholders such as `{user}` are filled in.
- `server.md` no longer documents removed command forms (`/logging setup`,
  `/automod exempt role`, the old `/starboard` and `/welcome message` syntax)
  and uses the option labels Discord shows.

### Security
- ModMail and the digest never ping anyone (the only exception is the
  optional staff-role ping on a new ModMail thread), never use channels
  hidden from Aegis, check staff access on every command, button and form,
  and validate every ID they receive.
- Incident Mode records each change before making it and restores only what
  it recorded, so a crash part-way through still puts back everything it
  touched.
- Trust Score stores no message content, only counts and dates. Activity
  records of members silent for 180 days expire, and a server's records are
  deleted when Aegis is removed. Trust settings changes are logged.
- The website's Content Security Policy allows images from
  `https://cdn.discordapp.com` only (for avatars and server icons), and avatar
  hashes are validated before use.
- Data kept for these features expires on its own: ModMail transcripts 90
  days after closing, status samples after 8 days, daily join and leave counts
  after 120 days, and digest run records after 400 days.

## [3.6.2] - 2026-10-31

### In short

- Goodbye messages when a member leaves (off until you turn them on).
- Each type of log can go to its own channel.
- Temporary bans: /ban duration:7d.
- Timeouts of any length up to 28 days.
- Security fixes across the bot, website and dashboard.

Bug fixes, security hardening across the bot, website and dashboard, upgrades
to `/ban`, `/timeout`, `/giveaway`, `/suggest`, `/autoresponder`, `/lock` and
`/starboard`, goodbye messages, a redesigned module-based dashboard with a
role-hierarchy fix, and the website code split into smaller modules. Discord permissions, intents and environment variables are unchanged,
and the command count is the same; a few commands gained optional options
(listed below), so slash commands are re-registered on deploy. Existing options
keep their names and still work. Includes dashboard 1.2.3 (see
`DASHBOARD_CHANGELOG.md`).

### Added
- **Goodbye messages:** Aegis can post a message when a member leaves (off
  until turned on in the dashboard). It never pings anyone. Welcome and
  goodbye messages can also send an embed, and understand `{memberCount}`
  as well as `{count}` and `{member_count}`.
- **Log channel per event type:** each log category can be sent to its own
  channel (set in the dashboard); categories without one use the log channel.
- **Server-wide autoresponder switch:** autoresponders can be switched off for
  a whole server without deleting them (dashboard). On by default.
- `/autoresponder toggle id: [enabled:]` turns one autoresponder on or off
  without deleting it (leave `enabled` empty to flip it). `/autoresponder list`
  marks switched-off ones and shows when they are off server-wide.
- `/lock channel` and `/lock category` take `duration:` as well as
  `duration_minutes:`: `90m`, `6h`, `1d 12h`, up to 7 days. Giving both is
  refused rather than guessing.
- The web dashboard was redesigned around modules, with new pages for
  autoresponders, scheduled messages, announcements (embed builder),
  giveaways, suggestions, Ghost Watch and goodbye messages. See dashboard
  1.2.3 in `DASHBOARD_CHANGELOG.md`.
- `/ban duration:` makes a **temporary ban**: type `12h`, `7d`, `2 weeks` or
  `1d 12h` (one minute to one year; empty means permanent, as before). Aegis
  lifts the ban when it runs out, also after a restart, logs it and records an
  unban case. A new ban, `/unban`, the Undo button or an approved appeal
  cancels a pending automatic unban, so an old temporary ban can never lift a
  later permanent one. The ban reason starts with a `[temp:…]` marker and the
  automatic unban only lifts a ban that still carries it, so a member who was
  unbanned and banned again outside Aegis (for example in Discord's member
  menu) stays banned. If Discord can't be reached when the ban runs out, the
  unban is retried instead of dropped. The option suggests lengths and shows
  how what you typed reads ("1d12h → 1 day 12 hours").
- `/timeout custom_duration:` takes any length up to Discord's 28-day limit
  (`90m`, `1d 12h`, `2 weeks`), with the same suggestions. The `duration`
  presets still work; one of the two is needed.
- `/giveaway end` and `/giveaway reroll` suggest the server's running or
  ended giveaways by prize as you type `message_id`, and accept a pasted
  message link as well as an ID.
- `/suggest approve`, `deny`, `consider` and `info` suggest suggestions by
  title as you type `id` (review choices only for staff with Manage Server).

### Changed
- `/starboard setup` refuses a channel Aegis can't see and names the
  permissions it is missing there (View Channel, Send Messages, Embed Links)
  instead of saving a channel it can't post to; the reply shows the threshold
  and warns when the starboard is switched off.
- `/autoresponder add` stops at 50 autoresponders per server (the dashboard
  uses the same limit).
- Welcome messages only ever ping the member who joined.
- `/ban`: says when the member is already banned (with the existing reason)
  instead of asking to ban again; shows the ban length in the confirmation,
  result and log; and checks role positions again when you press Confirm, in
  case they changed during the 30 seconds.
- `/timeout`: the expiry is counted from when you confirm, not from when you
  typed the command, and role positions are checked again on Confirm. The
  case-history button shortens long reasons so the list always fits.
- `/giveaway start`: `duration` also takes forms like `1d 12h` or `3 days`;
  the channel picker only offers text and announcement channels; Aegis checks
  it can view, send and embed links in that channel before posting; a managed
  (integration) role is refused as the required role. The required-role
  message names the role, and `/giveaway list` shows the entry count.
- `/suggest setup` only accepts text and announcement channels (the picker
  filters them, and the command checks again), refuses a channel Aegis can't
  see, and says which permission is missing (View Channel, Send Messages or
  Embed Links) before saving. Suggestions can now be posted in an
  announcement channel.
- `/purge` checks View Channel, Read Message History and Manage Messages in
  the channel itself (not just server-wide) before scanning.
- Automod no longer acts on members with Administrator or Manage Server (the
  same staff Discord's own AutoMod exempts), and its mention-spam rule counts
  role mentions and @everyone/@here as well as users.
- Ghost Watch only sends an alert to a watcher who is still in the server,
  still has Moderate Members and, for message and voice events, can view that
  channel at that moment; otherwise the alert is skipped and not counted.
  When the event happened in a private channel, the copy posted to a staff
  alert channel leaves out the message text and link (the watcher's DM keeps
  them).
- The website code is split into smaller modules (one per page for the site
  and the dashboard, the dashboard routes by section, and the stylesheet and
  site script by area). The split itself changed no page; the dashboard
  changes below are listed separately.

### Fixed
- **A message that matched an auto-responder skipped automod and Ghost
  Watch.** The auto-responder ran first and stopped all further checks, so a
  blocked word or link next to a trigger phrase went through. Automod now
  runs first, and the auto-responder only answers messages automod left up.
- A link preview or pin counted as an edit: Discord's update re-ran automod
  on the message and sent a Ghost Watch "edited" alert. Only real text
  changes count now. Edits also no longer count toward the spam-rate rule.
- Ghost Watch could lose a watch added (or bring back one removed) during
  its once-a-minute refresh; changes made while the refresh reads the
  database are now kept. A failed refresh keeps the current watches instead
  of dropping them.
- Pressing a giveaway's Enter button twice quickly said "You are entered"
  both times. Entry is now one atomic step: the second press says you are
  already entered. The button also acknowledges before looking you up, so it
  no longer shows "This interaction failed" on a slow lookup.
- Two Reroll presses at once could draw and announce winners twice; only one
  reroll goes through now.
- A giveaway prize longer than about 240 characters made the post fail
  (embed titles are limited to 256); the title is shortened instead.
- `/suggest setup` accepted any channel (voice, category, forum), so
  submissions failed later. If posting a suggestion fails, the stored
  suggestion is removed instead of being left without a post.
- `/ban silent:true` still sent the appeal-code DM; silent now means no DMs.
- Moderation actions with a long reason could fail: Discord limits audit-log
  reasons to 512 characters, and Aegis appended the moderator's name. Reasons
  sent to Discord are now shortened to fit (the case keeps the full text).
  Covers ban, kick, timeout, unban, appeal unbans, escalation and warn quick
  actions.
- The timeout Extend (+1h) button recorded a case and logged an extension
  even when the timeout change failed; it now reports the failure instead.
- A recurring `/automation` post whose channel was briefly unavailable was
  deleted for good after three failed tries. It now skips that run and keeps
  its schedule.
- Task listings (`/automation list`, `/remindme list`, auto-unlock lookups)
  are capped at 200 rows instead of reading every row.
- The deleted-message log showed a broken author mention for messages Aegis
  had not cached; it now says the author is unknown. Message text in logs and Ghost
  Watch alerts can no longer break out of its code block (a ``` inside the
  message ended it early), and auto-responder replies are cut to Discord's
  2,000-character limit.

- **Dashboard role choices ignored your own role position.** The verified
  role, the join role and role panel re-posts only checked Aegis's role, so
  someone with Manage Server could pick a role above their own and then take
  it. The dashboard now applies the same rule as `/rolepanel create` and
  `/verify setup`: roles must be below your highest role (the server owner is
  exempt; Administrator is not). See dashboard 1.2.3.
- `/clearwarnings` could show "This interaction failed" on a slow lookup: it
  now acknowledges the command before checking the member, role order and
  warnings, then shows the confirmation in that reply.
- `/clearwarnings` counted only active warnings but deleted revoked ones too,
  so the prompt, the logged case and what was deleted disagreed. The prompt
  now lists every record it will delete, exactly those records are deleted (a
  warning issued while the prompt is open is kept), and the reply, the case
  and the log channel all give the same count.
- `/case edit` and `/case delete` could show "This interaction failed" on a
  slow database: both now acknowledge the command before looking up the case,
  and `/case delete` shows its confirmation in that reply.
- Forms opened by a command (`/suggest submit`, `/rolepanel create`, `/verify
  setup` and `batch`, `/welcome message`, `/note add`, `/appeal`, the `/embed`
  and announcement editors, and the kick reason editor) could be answered by
  the wrong run: after closing a form and running the command again, one
  submit was picked up by both runs, so the old run acted on its old options
  (for example posting a role panel with the previous roles) and the new run
  failed. Each form now only answers the run that opened it.
- `/rolepanel create` and `/verify setup` accepted roles at or above your own
  highest role, which anyone, you included, could then take by clicking. They
  now refuse those roles (the server owner is exempt), and refuse a channel
  Aegis cannot see before opening the form.
- A ticket closed at the same moment by the Close button, `/ticket close` or
  the inactivity check could be closed twice, posting the notice and
  transcript twice. Only the first close goes through now.

### Security
- **Mentions are safe by default.** Every message, reply and webhook Aegis
  sends now blocks @everyone, @here and role pings unless that message is
  meant to ping: `/announce` with a ping choice and the ticket staff-role
  ping opt in. Before, text from members or configuration (a reminder, an
  auto-response, a suggestion, a giveaway prize, a welcome message with a
  server name) could ping everyone if Aegis had Mention Everyone. User
  mentions still ping.
- Website and dashboard headers: the Content Security Policy no longer allows
  inline styles (no page needs them), and adds `base-uri 'none'`,
  `frame-src 'none'`, `worker-src 'none'`, `media-src 'none'` and
  `manifest-src 'self'`; HSTS is two years; `Cross-Origin-Opener-Policy`,
  `Cross-Origin-Resource-Policy` (cross-origin only for the public API and
  share images), `X-Permitted-Cross-Domain-Policies`, `Origin-Agent-Cluster`
  and `X-DNS-Prefetch-Control` are set; the deprecated `interest-cohort`
  directive is replaced.
- Dashboard cookies use the `__Host-` prefix on the live site
  (`__Host-aegis_dash`, `__Host-aegis_oauth`), so only this host, over HTTPS,
  can set them. Signed-in browsers are moved from the old `aegis_dash` cookie
  on their next visit without being signed out. See dashboard 1.2.3.
- Logging in now ends the browser's previous dashboard session (session
  rotation), so a session someone planted in your browser can't carry over.
- Dashboard requests whose query string or form contains Mongo-operator-like
  keys (`$where`, `user[$ne]`, dotted keys) are refused before any database
  call, and failed CSRF/origin checks are logged.
- The public API rate limit counted every visitor as one, because behind
  Fly's proxy it keyed on the proxy's address. It now uses the visitor's
  address (`Fly-Client-IP`).
- Requests larger than 600 KB are refused before parsing, and a final error
  handler answers with a generic message: no error text or stack trace is
  ever sent to the browser.
- The Top.gg webhook secret is compared in constant time, and the vote log
  line only includes plain, shortened fields from the request.
- `/commands/<name>` redirects only keep letters, digits, `-` and `_`.
- Logs redact secrets: the bot token, client secret, session secret, database
  URL, Top.gg secrets, passwords inside connection strings, Discord tokens
  and Authorization header values.
- The Docker image's app files are owned by root and only readable by the
  `node` user the bot runs as.
- `npm audit` reports no known vulnerabilities; no dependency changed.

## [3.6.1] - 2026-10-30

### In short

- The commands page shows who can run each command and what it needs.
- The docs were reorganised into Getting started, Guides, Reference and Help.
- A security page on the website.
- The 404 page suggests the page you probably meant.
- More autocomplete, for case IDs and autoresponders.

Website, legal pages and repository docs, a rebuilt command reference and docs
page, safer and easier moderation commands, and two fixes for hidden channels.
Discord permissions, intents and environment variables are unchanged. Slash
command definitions changed (`/warnings`, `/case`, `/autoresponder`); they are
re-registered automatically when the bot starts. Includes dashboard 1.2.2 (see
`DASHBOARD_CHANGELOG.md`).

### Added
- Official Aegis Support Discord Server blueprint (`server.md`) detailing the complete role hierarchy, channels, category architecture, permission overrides, automations, and staff SOPs.
- In-Discord `/dashboard` upgrades: live auto-escalation status, verification gatekeeper inspector, and watchlist monitoring count.
- Added `before_message` parameter and snowflake validator to `/purge` for incident-specific bulk deletion.
- Open-source MIT license (`LICENSE`).

- **Commands page:** each command opens to a summary of who can run it, what
  Aegis needs, its cooldown and whether it works in DMs, all read from the
  command definitions. Every subcommand has its own block with its options
  (type, required, choices, ranges, length limits, autocomplete), a link
  anchor such as `/commands#cmd-automod-words-add`, and examples you can copy.
  Hand-written examples are checked against the definitions by the tests;
  commands without them get generated ones. A sticky search and category bar,
  a "Jump to" list, Copy link and Expand all buttons, and a "Did you mean"
  suggestion with a Clear button when nothing matches. Keyboard: `/` focuses
  the search, Enter opens the first match, the arrow keys move through results
  and Escape clears. The search is kept in the address bar (`?q=`) as you type.
- **Docs page:** reorganised into Getting started, Guides, Reference and Help,
  with a grouped table of contents (collapsible on phones) and a copyable link
  on every heading. New sections: a step-by-step setup, the web dashboard,
  hidden channels and how to fix them, auto-responder, permissions checked
  inside subcommands, the permissions Aegis itself needs, an FAQ and links into
  the troubleshooting page. Existing section links still work.
- Troubleshooting has an entry for "Aegis can't see this channel".
- `/case`: the `case_id` option on view, edit and delete suggests the server's
  recent cases as you type (action, age and reason). Only members with
  Moderate Members get suggestions.
- `/autoresponder`: the `id` option on remove and delete suggests your
  triggers as you type (Manage Server only).
- `/warnings` has an `ephemeral` option.
- A `/security` page and an RFC 9116 `/.well-known/security.txt` (with
  `/security.txt` redirecting to it) explaining how to report a vulnerability
  privately through GitHub. Both are linked from the footer and listed in the
  sitemap and the site search.
- The 404 page suggests the page you probably meant (`/comands` offers
  Commands, `/ban` offers the `/ban` command) and has a command search box. The
  requested path is never echoed back.
- `/commands?q=ban` opens the command reference already filtered, so searches
  can be shared and the 404 search box lands on results.
- `SECURITY.md`, `CODE_OF_CONDUCT.md` (Contributor Covenant 2.1),
  `CONTRIBUTING.md`, and issue and pull request templates in `.github/`.

### Changed
- `/warnings` pages through every active warning, five at a time with Prev and
  Next buttons, instead of showing only the newest five, and shows each
  warning's ID for `/case edit`. Only you see it unless you set
  `ephemeral:false`.
- `/case delete` shows the case and asks you to confirm before deleting it,
  then posts the deletion to the log channel. `/case` errors for a wrong or
  unknown ID say where to find IDs.
- `/clearwarnings` shows how many warnings it will delete and asks you to
  confirm. It now works for members who have left the server, and refuses to
  clear your own warnings.
- `/escalation clear` lists the thresholds and asks you to confirm; with none
  set it says so.
- `/autoresponder add` refuses an empty trigger or one that already exists
  with the same match type, limits triggers to 100 characters and responses to
  2,000, and `/autoresponder list` stays inside one message (the first 20, then
  a count).
- Confirmation prompts are shared by these commands: ephemeral, only the
  person who ran the command can answer, and Cancel or a 30-second timeout
  changes nothing.
- Permission names on the site and in `/api/commands` use Discord's wording:
  "Manage Server" instead of "Manage Guild". Each command in `/api/commands`
  also lists its `cooldownSeconds`.
- The Terms of Service and Privacy Policy are rewritten in plain language and
  dated October 30, 2026. The privacy policy now lists every kind of record
  Aegis stores and how long each is kept, as the code does it: one year for
  warnings, cases and staff notes, 180 days for dashboard activity, 7 days for
  dashboard sessions, about a minute for hashed rate-limit records, and no
  automatic expiry for appeals, tickets, automod hits, member activity and
  community records. It names the dashboard's OAuth scopes and cookies, the
  services that receive data, how to ask for deletion, and Discord's minimum
  age. Both pages have a summary and a table of contents.
- The legal pages no longer show `support@aegisdeno.fly.dev`, which was only a
  fallback and not a working inbox. Contact goes through GitHub issues, the
  support server when `SUPPORT_SERVER_URL` is set, and an email address only
  when `CONTACT_EMAIL` is set.
- The footer links Security, Report a problem (GitHub issues), the release
  notes for the running version and the dashboard changelog.
- The docs "Data and storage" section matches the privacy policy, and the
  self-hosting section covers `SITE_URL` and the dashboard settings.
- README rewritten around the current release: features, links, every
  environment variable, Fly.io deploys, tests and the new repository docs.

### Fixed
- **Add to Discord could hang on "Opening Discord app".** Aegis also allows
  user installs, so an invite link without an install type sent Discord into
  its "Add App" flow, which hands off to the Discord app and can spin forever
  when the app does not take it. Every invite button (site header, mobile menu,
  home page, docs and the dashboard) now links straight to Discord's https
  authorize page with `integration_type=0` (add to a server), the `bot` and
  `applications.commands` scopes (written `bot%20applications.commands`) and the
  computed permissions, so it opens in the browser on desktop and phones and
  Discord offers the app from there. It is a plain link: no script, nothing for
  the CSP or a popup blocker to stop. `BOT_INVITE_URL` is only used when it is
  an https discord.com link (a `discord://` or mistyped value falls back to the
  standard URL), and `response_type`/`redirect_uri` are removed from it. New
  `/invite` link (and `/invite?guild_id=<server id>`) redirects to the same
  invite, so it can be shared; `/add` points to it.
- Hidden channels are detected from Discord's `CHANNEL_OBFUSCATED` flag only.
  A real channel named `___hidden___` was treated as hidden: left out of
  pickers and refused by send and moderation commands.
- A ticket whose channel became hidden from Aegis could be closed by the
  inactivity check, because Aegis stops seeing its messages. The check now
  waits a full auto-close window and tries again while the channel is hidden,
  and closing (by command, button or timer) refuses a hidden ticket channel
  before changing the ticket's record, with a message saying to give Aegis View
  Channel there.
- The docs said warn asks for confirmation (it applies straight away; timeout,
  kick and ban confirm) and showed a suggestion ID as `12` (IDs are long codes
  shown in the suggestion's footer).
- The privacy policy said configuration is deleted when Aegis is removed from
  a server and that no copy of audit records is kept. Nothing is deleted on
  removal, and the dashboard keeps its own activity log for 180 days; both are
  now stated correctly.

## [3.6.0] - 2026-10-30

### In short

- Aegis tells you when it can't see a channel you set up.
- The web dashboard at /dashboard launched (see the dashboard changelog).
- The website changelog now comes straight from this file.
- Bigger buttons and links that are easier to tap.

Pull requests #8 onward. Includes dashboard 1.2.0 and 1.2.1, the removal of
the plugin framework (see "Removed") and handling for Discord's channel
obfuscation, which Discord turns on for every bot on 2026-11-16. Slash command
definitions are unchanged.

### Added
- **Hidden channels:** support for Discord's
  [channel obfuscation](https://docs.discord.com/developers/resources/channel#channel-object-obfuscated-channels).
  Channels Aegis lacks View Channel on now arrive named `___hidden___` with the
  `CHANNEL_OBFUSCATED` flag and placeholder permissions. One shared check,
  `isObfuscatedChannel()`, spots them (by the flag or the placeholder name).
  Aegis leaves them out of channel pickers and channel counts (`/serverinfo`,
  `/dashboard`, `/about`), never sends to them, and never edits their
  permissions: `/lock server` and `/lock category` skip them, and `/lock`,
  `/lock status`, `/slowmode`, timed auto-unlocks and ticket member changes
  refuse them instead of overwriting the channel's real permissions with the
  placeholder ones.
- Where a configured channel has become hidden, Aegis says so: "Aegis can't
  see this channel. Give Aegis the View Channel permission there." This shows
  in `/diagnostics`, in `/suggest`, `/automation` and `/lock` replies, in the
  bot's log for welcome messages and log entries it had to skip, and in the
  dashboard settings and Panels pages.
- A web dashboard at `/dashboard`. Its changes are listed separately in
  `DASHBOARD_CHANGELOG.md` (on the site at `/dashboard/changelog`).
- A self-hosting section in the docs and the README, with the real setup steps,
  the intents the bot needs, and the licence terms. The site footer links to the
  source on GitHub.
- A PNG social preview image (`/assets/og.png`). Discord and most link previews
  ignore SVG, so shared links had no image before.

### Changed
- `/dashboard` no longer redirects to `/features`. The site footer, home page,
  FAQ and privacy policy now describe the dashboard and the login cookies it
  sets.
- `/case edit` and the dashboard share one `editCaseReason()` service function.
- `/appeal review`, `/unban` and `/ticket setup` now run through shared service
  functions (`reviewBanAppeal()`, `unbanMember()`, `postTicketPanel()`) that the
  dashboard uses too. What they do is unchanged, except that an appeal can no
  longer be reviewed twice at the same moment.
- `/changelog` on the website is rendered from this file, so the site and the
  repository can no longer disagree. The Atom feed at `/changelog.xml` uses the
  same entries. The hand-written release list in `pages.ts` is gone.
- The command reference notes which options suggest values as you type and the
  allowed range for numeric options, read from the command definitions.
- The site no longer loads IBM Plex from Google Fonts. It uses the system font
  stack (Plex is still used if installed), which removes the only third-party
  request and lets the content security policy drop Google's domains.
- Buttons, filter chips, copy buttons and nav links are at least 44px tall; on
  touch screens, sidebar and footer links get the same target size.
- The faint text colour is slightly darker so it passes 4.5:1 contrast on code
  backgrounds too. Footer column titles are headings in the right order.
- The 404 page links to troubleshooting and the changelog as well.
- README rewritten: shorter, no emoji headings, and every feature description
  checked against the code.
- Ticket settings and the roles-per-panel limit are stored in the server's
  config. Values saved before are copied over automatically the first time the
  server's config is loaded.
- Guild, automod, starboard and autoresponder settings are cached for up to a
  minute and refreshed as soon as they are changed, so ordinary messages and
  reactions no longer read the database. A ticket's last-activity time is
  written at most once a minute instead of on every message. New database
  indexes cover warning, case, ticket and scheduled-task lookups.
- The Docker image runs as the unprivileged `node` user and no longer ships the
  npm cache.
- Buttons, select menus and forms are handled by one small router keyed on
  each component's ID, with the same IDs as before. If a handler fails, the
  member gets a short private error message instead of no reply. Servers that
  had switched a feature off with `/plugins toggle` get a warning in the bot's
  log the first time their config is loaded.
- After the one-time copy into the server's config, nothing reads the old
  `pluginconfigs` collection. `OPERATIONAL.md` explains how to check that every
  server was copied and then drop it.
- **Site on phones:** the viewport extends under notches and rounded corners,
  and the header, page edges, menu, footer and toasts keep clear of them
  (`env(safe-area-inset-*)`). The open mobile menu scrolls on its own when it
  is taller than the screen.
- **Site on phones:** search boxes and form fields use 16px text on small and
  touch screens, so iOS Safari no longer zooms in when you tap them.
- **Site on phones:** on touch screens the logo, breadcrumb, footer, sidebar,
  changelog version and "See all" links are at least 44px tall, and the search
  button in the header is 44px wide.
- **Site on phones:** long inline code in the docs, legal pages and callouts
  wraps instead of running off the screen. Code in tables still scrolls with the
  table.

### Fixed
- The README said the trust score reacts to "message behaviour" and that you can
  "configure auto-actions when a score drops below a threshold". No score-based
  action exists; the score only counts how many messages a member has sent and
  when they last posted. It also called `/poll` a native Discord poll (polls use
  buttons since 3.1.0) and described `/modreport` as having keyword trends,
  new-member risk events and a 7-day chart, none of which exist.
- The features page said Discord caps timeouts at 7 days. Discord allows 28;
  the `/timeout` choices stop at one week.
- The starboard never posted anything: the bot did not request the message
  reactions intent, so Discord never sent it reaction events. Two stars landing
  at the same moment can no longer post a message twice, and removing the last
  star still updates the count.
- Two quick clicks on a multi-choice `/poll` could lose one of the votes.
- Results of a closed `/poll` with many voters could leave out options at the
  end. Every option is always listed now; voter names are shortened instead.
- Member activity counted in the last 30 seconds before a restart is saved
  instead of lost.
- Opening a command on `/commands` on a phone made the whole page scroll
  sideways (to about 2,000px wide for `/remindme`): the usage block and option
  tables now stay inside the screen and scroll on their own.

### Removed
- The Knub plugin framework the bot was built on. Buttons, menus and forms on
  existing messages keep working.
- `/plugins` (`list`, `toggle` and `info`) and the `/api/plugins` endpoint.
  Features can no longer be switched off per server with `/plugins toggle`;
  every feature is on in every server. To hide a command from members, use
  Server Settings, Integrations, Aegis in Discord.

## [3.5.0] - 2026-10-28

### In short

- Role panels can use buttons or a dropdown.
- Tickets: a Claim button, auto-close after 48 quiet hours, and a saved transcript.
- Verification can kick members who never verify.
- Reminders can repeat daily or weekly.
- Moderation reasons autocomplete, and /lock category locks a whole category.

Pull requests #2 to #7. This release changes how several existing commands
behave; read "Changed" before deploying. Slash command definitions changed, so
commands are re-registered on the next start.

### Added
- **Role panels:** `/rolepanel create` takes `style` (buttons or a dropdown),
  `exclusive` (a member can hold only one role from the panel) and
  `required_role` (only members with that role can use the panel). The
  per-server limit on roles per panel (25 by default) is now enforced.
- **Tickets:** a staff-only Claim button; a ticket can only be claimed once and
  shows who claimed it. `/ticket claim` does the same.
- **Tickets:** tickets with no messages for 48 hours close on their own. Change
  or turn it off with `/ticket settings autoclose_hours:` (0 = off). The check is
  stored as a scheduler task, so it survives restarts.
- **Tickets:** closing a ticket builds a self-contained HTML transcript (up to
  1,000 messages), posts it to the ticket log channel set with
  `/ticket settings log_channel:` and DMs it to the member who opened the ticket.
  `/ticket transcript` returns the same file.
- **Verification:** optional kick for members still unverified after a set
  number of minutes (`/verify autokick minutes:` or `kick_unverified_minutes` on
  setup). Off by default, stored as a scheduler task, cancelled when the member
  verifies.
- **Reminders:** `/remindme set` has a `repeat` option (once, daily, weekly).
  Reminder DMs have Snooze buttons for 10 minutes and 1 hour.
- **Reminders:** `/remindme list` and `/remindme cancel` (with ID autocomplete).
  Up to 25 pending reminders per member.
- **Moderation:** the `reason` option on `/warn`, `/timeout` and `/ban`
  autocompletes presets (Spam, NSFW, Harassment, Advertising, Raiding, Other) and
  still accepts any text. A new optional `proof` attachment is stored with the
  warning or case and shown in `/case view`.
- **Moderation:** `/lock category` locks every channel in a category, and
  `/lock unlock category:` reverses it. `/lock channel` and `/lock category`
  take an optional `message` posted in each locked channel.
- **Moderation:** `/escalation expiry days:` sets how many days a warning counts
  toward escalation thresholds (0 = never expires).
- **Moderation:** `/case user` has Prev/Next buttons (5 per page, up to 100
  cases) and marks revoked cases and cases with proof.
- **Watchlist:** voice joins and first-message-of-the-day are new event types,
  with a "First Message of the Day + Voice Joins" preset. `alert_channel` also
  posts alerts to a staff channel, with mentions turned off.
- **Trust score:** message activity adds up to 15 points: 2, 4, 7 or 10 points
  at 10, 50, 250 and 1,000 messages, plus 5 for posting in the last 7 days (2
  for the last 30). The reply opens with a "Why" list, biggest factor first.
  Only a message count and a last-active time are stored per member, never
  message content.
- **Giveaways:** `/giveaway start` takes `booster_multiplier` (1 to 10): server
  boosters get that many entries. Ended giveaways have a Reroll button for the
  host and anyone with Manage Server.
- **Suggestions:** Approve, Deny and Consider buttons for staff with Manage
  Server. Each opens an optional reason form and DMs the author.
- **Welcome:** `{count}` placeholder (`{member_count}` still works).
- Unit tests (`node:test` via `tsx`) for durations, timer chunking, trust score,
  escalation, role hierarchy, community helpers, purge filters, moderation undo,
  case paging, role panels, ticket transcripts, verification and `/help`
  filtering.
- GitHub Actions CI: `npm ci`, typecheck and tests on Node 22 for every push and
  pull request. Pushes to `main` deploy to Fly.io after the checks pass. The
  Docker image now uses Node 22.

### Changed
- **Breaking:** `/remindme` is now `/remindme set`, alongside the new `list` and
  `cancel` subcommands. It accepts durations up to 365 days (was 24).
- **Breaking:** the 60-second Remove Timeout and Revoke Ban buttons, and the Undo
  Warning button that deleted the warning, are replaced by one Undo button that
  stays on the `/warn`, `/timeout` and `/ban` confirmation for 5 minutes. Only
  staff with the matching permission (Moderate Members, or Ban Members for bans)
  can press it. Undo lifts the timeout or ban, or revokes the warning, and marks
  the case revoked instead of deleting it. Revoked warnings no longer count
  toward totals, escalation or the trust score.
- **Breaking:** polls are now stored in MongoDB, so their buttons keep working
  after a restart, and timed polls close through the scheduler and post a
  results message. Polls posted before this release reply "This poll is no
  longer active" when their buttons are pressed. `/poll` is now server-only and
  is posted as a normal channel message; the poll creator can end their own poll.
- **Behaviour:** `/userinfo` shows the warning count and trust score only to
  members with moderation permissions, in a reply only they can see. The Warn
  History and Mod Cases buttons are moderator-only.
- `/help` lists and searches only the commands the member can use, and its
  `command` option also matches subcommand names.
- `/verify` CAPTCHA mode asks a small math question in a pop-up form. Answers
  are held in memory, expire after 5 minutes and lock after 3 wrong tries.
- `/purge`: `keyword` narrows any filter and `user` combines with every filter.
  It looks back through up to 1,000 messages, deletes up to 500, skips pinned
  messages, and reports how many were skipped for being older than Discord's
  14-day bulk-delete limit.
- `/case edit` also works on warning IDs and logs the old and new reason.
- Trust score: only active warnings, and timeout, kick or ban cases that were not
  undone, count against the score. Before, every case counted.
- Giveaway rerolls (button or `/giveaway reroll`) skip members who already won.
- The slash-command form of `/suggest approve|deny|consider` also DMs the author,
  and two moderators can no longer both finalise the same suggestion.
- Message activity counts are kept in memory and written to MongoDB in one batch
  every 30 seconds instead of on every message.
- `/lock channel duration_minutes:` auto-unlocks and `/remindme` reminders are
  stored through the scheduler and restored on startup. Overdue auto-unlocks,
  poll closes, ticket auto-closes and verification kicks are applied on boot
  however late.
- `/automation list` and `/automation cancel` only show reminder and
  scheduled-message tasks.
- The website was redesigned (#2): a plain, docs-first look with a light theme
  by default and an optional dark theme, one accent colour, no gradients, glow,
  emoji headings, icon tiles or scroll effects. Copy was rewritten to match the
  code, and command examples use real option names.
- The status page shows only values read from the running bot. It no longer
  shows the process ID, Node version or hard-coded "operational" cards.
- Replaced the deprecated `ephemeral: true` reply option with
  `flags: MessageFlags.Ephemeral`.

### Fixed
- A restart or deploy no longer leaves a channel locked or drops a reminder.
- Timers longer than Node's ~24.8-day limit are re-armed in chunks instead of
  firing immediately.
- Starboard: the author's own star no longer counts when self-starring is off;
  the first non-spoiler image is shown, other files are listed as links, and
  embed-only messages keep their text and image. Removing stars updates an
  already-posted entry.
- Welcome templates are filled in a single pass, so a member name containing
  `{server}` is not expanded again.
- Website: the command category filter works again (the markup and script used
  different ids), and the troubleshooting filter no longer relies on an inline
  script the content security policy blocked.

### Removed
- Website: the theme picker, the interactive "lab" demos and the five colour
  themes from 3.4.0.
- The leftover `fix.js` codemod; `server.md` is no longer tracked.

## [3.4.0] - 2026-10-27

### In short

- /watchlist lets staff quietly keep an eye on a member.
- /trustscore gives each member a 0 to 100 score.
- Banned members get an appeal code they can use with /appeal.
- /modreport shows a 24-hour or 7-day summary.

### Added
- `/watchlist`: watch a member without telling them. The moderator who adds the
  watch gets a DM when the member posts, edits or deletes a message, joins,
  leaves or has their roles changed. Watches last 1 hour, 6 hours, 24 hours,
  7 days or until removed. Active watches are cached in memory, so messages from
  unwatched members don't hit the database.
- `/trustscore`: a 0 to 100 score from account age (up to 25 points at two
  years), time in the server (up to 25 at one year), a tenure bonus (6, 12 or 20
  points at 180 days, one year and two years), minus 5 per warning (capped at
  30) and minus 4 per case (capped at 20). Replies privately by default.
- `/appeal`: `/ban` DMs the banned member an appeal code (`AGS-` plus four
  characters). They file the appeal with `/appeal submit`; staff use
  `/appeal list`, `/appeal view` and `/appeal review`. Approving an appeal
  unbans the member and DMs them.
- `/modreport`: a 24-hour or 7-day digest with four views switched by buttons:
  overview, top offenders, moderator activity and automod hits.

### Changed
- Licence changed from ISC to proprietary (`UNLICENSED`). The source stays
  readable on GitHub.
- Website: removed the frosted-glass styling and `backdrop-filter` blur in
  favour of solid surfaces, added five colour themes and an interactive demo
  section on the home page. (Both were removed again in 3.5.0.)

### Fixed
- Production hardening: scheduler exports, the Top.gg webhook handler,
  configuration loading and `/case` edge cases.
- Committed SQLite database files were removed from the repository.

## [3.3.3] - 2026-10-23

### In short

- /warn, /timeout and /ban have ready-made reasons.
- /case user lists a member's recent cases.
- /purge records a case with a reason.
- Caps and character spam are regular automod rules now.

### Added
- `/warn`, `/timeout` and `/ban` have a `preset` option with common reasons.
  `/warn` has a Timeout (10m) button; `/timeout` has a Case History button; the
  `/ban` confirmation shows account age and join date.
- `/case user` lists a member's recent cases.
- `/purge` takes a `reason` and records a case.

### Changed
- Caps and character-flood detection are now regular automod rules for every
  server (`/automod caps`), no longer tied to the beta program.
- Top navigation trimmed to Features, Commands, Docs and Status.

### Removed
- `/beta`, the Command Lab simulator and the beta database models.
- `CHANNEL_CONTENT.md`, `KNUB_CHANGELOG.md` and `DISCOVERY.md`.

## [3.3.2] - 2026-10-20

### In short

- Starboard: popular messages get reposted to a highlight channel.
- Autoresponders have more variables, like the user's tag.
- Extending a timeout adds time instead of starting over.

Includes the changes earlier drafts listed as 3.3.1.

### Added
- Starboard (`/starboard`): reposts messages that reach a reaction threshold,
  with a custom emoji, ignored channels and roles, a self-star setting and a
  list of recent entries.
- `/beta lab` message checks (caps, character flood, invite links, mass
  mentions) and beta feedback triage. (Removed in 3.3.3.)
- Website: a toggle for the glass styling and one-click copy for command names.

### Changed
- `/dashboard` and `/playground` web pages removed; both paths redirect to
  `/features`.
- Auto-responder variables gained `{tag}`, `{user_id}`, `{server_id}` and
  `{channel_id}`.

### Fixed
- Timeout extension adds to the remaining time instead of resetting it to one
  hour, capped at Discord's 28-day limit.
- `/lock server` skips threads, and `/lock channel` inside a thread points you
  to the parent channel instead of failing.

## [3.3.0] - 2026-10-17

### In short

- The website got a new look.
- Leaving members no longer cause errors.
- Welcome messages arrive even when the channel was not loaded yet.

### Changed
- Website restyled with frosted-glass panels.

### Fixed
- Leaving members that were not cached no longer crash the member-remove
  handler.
- Welcome messages are delivered when the welcome channel is not in the cache.

## [3.2.0] - 2026-10-15

### In short

- /about has a menu with more details.
- Fixed messages sometimes posting twice.
- /remindme no longer fires early for long reminders.
- Several giveaway, suggestion and /warn fixes.

### Added
- `/about` has a menu with overview, runtime, network and database views.

### Fixed
- `/embed quick` and the embed builder could post twice; `/announce` could send
  twice on a double click.
- Duplicate gateway deliveries of the same interaction are dropped.
- `/purge` failed when exactly one message matched.
- `/remindme` durations over ~24.8 days fired immediately; capped at 24 days.
- The `/warn` undo button now checks role hierarchy.
- `/suggest` could be finalised more than once, piling up staff-note fields.
- Giveaways ended or rerolled in an uncached channel failed silently.

## [3.1.0] - 2026-10-13

### In short

- Giveaways with role requirements and more than one winner.
- /remindme and /infractions are new.
- Polls with vote buttons and live results.
- /announce shows a preview before posting.
- A troubleshooting page and site search (Ctrl K).

### Added
- `/giveaway start|end|reroll|list`, with role requirements and multiple
  winners. Winners are drawn with `crypto.randomInt`.
- `/remindme` and `/infractions`.
- `/beta` program for the Aegis home server. (Removed in 3.3.3.)
- `/troubleshooting` page and a site-wide command search (Ctrl/Cmd+K).

### Changed
- `/poll` rebuilt with vote buttons, live result bars, anonymous and
  multi-select modes.
- `/announce` shows a preview before posting.

### Fixed
- Role-panel clicks are checked against the stored panel and role before any
  role changes, and panels refuse roles the bot can't manage.
- Only the opener, support staff or channel managers can close a ticket.
- Active giveaways are restored on startup.
- Ticket, role-panel, suggestion and auto-responder IDs use UUIDs.
- The Top.gg webhook stays disabled until `TOPGG_WEBHOOK_AUTH` is set.

## [3.0.0] - 2026-10-09

### In short

- New commands: /embed, /lock, /note and /sync.
- Buttons on /userinfo, /serverinfo and /warn for more details.
- /verify user verifies a member by hand.
- /suggest reject is now /suggest deny.

Includes the changes earlier drafts listed as 2.1.1.

### Added
- `/embed`, `/dashboard`, `/lock`, `/note` and `/sync`.
- Buttons on `/userinfo`, `/serverinfo` and `/warn` for details and history.
- `/suggest consider`, and the aliases `/autoresponder create` and
  `/autoresponder delete`.

### Changed
- `/suggest reject` is now `/suggest deny`.
- `/verify user` for verifying a member by hand.

## [2.1.0] - 2026-10-07

### In short

- Tickets and verification panels (button or captcha).
- Ready-made setups with /preset.
- View, edit, delete and export cases with /case.
- Activity summaries for 1, 7 or 30 days.

### Added
- Tickets (`/ticket`), verification panels with button or captcha mode
  (`/verify`), auto-responders (`/autoresponder`) and button role panels
  (`/rolepanel`).
- `/preset apply|view` with casual, community, gaming and strict presets.
- `/case view|edit|delete|export`.
- `/activitysummary` for 24-hour, 7-day and 30-day digests.
- Top.gg vote webhook.

## [2.0.0] - 2026-10-06

### In short

- Warnings can lead to an automatic timeout, kick or ban.
- Recurring messages with /automation repeat.
- A role given to new members when they join.
- Suggestions with vote buttons.
- Polls use Discord's own poll feature.

### Added
- `/escalation`: warning thresholds that trigger a timeout, kick or ban.
- `/modstats` and `/diagnostics`.
- Automod spam limit, role and channel exemptions, and checks on edited
  messages.
- `/automation repeat` for recurring messages. Failed tasks retry up to 3 times.
- Welcome role assigned on join.
- `/suggest setup|submit|approve|reject` with vote buttons.
- `DEPLOYMENT.md`, `OPERATIONAL.md` and `TROUBLESHOOTING.md`.

### Changed
- `/poll` uses Discord's native polls.

## [1.2.0] - 2026-10-01

### In short

- New /userinfo, /serverinfo and /nickname.
- The bot and website share one version number.
- Small fixes.

### Added
- `/userinfo`, `/serverinfo` and `/nickname`.
- `src/version.ts` as the single version string for the bot and site.

## [1.0.1] - 2026-09-30

### In short

- Every moderation action is saved as a case, viewable with /modhistory.
- Moderation commands respect the role order.
- The website's command list is built from the bot itself.
- Safer developer commands.

### Added
- A shared command executor that handles permission checks and errors.
- Moderation case records and `/modhistory`.
- The website's command reference is generated from the command definitions.
- Gzip, versioned assets and security headers on the website, plus the
  `smoke-web` and `audit-site` scripts.

### Fixed
- `/ban`, `/kick`, `/timeout`, `/removetimeout` and warning removal check role
  hierarchy.
- Database writes are awaited before replies report success.
- `/purge` and `/announce` validate the channel first.

### Removed
- Runtime `eval` from `/developer`; developer commands require a configured
  owner ID.

## [1.0.0] - 2026-09-29

### In short

- The first version of Aegis.
- Warnings, timeouts, kicks and bans.
- Automod for bad words, links and mass mentions.
- Reminders, scheduled messages, polls, suggestions and welcome messages.

First version.

### Added
- Moderation: `/warn`, `/warnings`, `/clearwarnings`, `/timeout`,
  `/removetimeout`, `/kick`, `/ban`, `/unban`, `/purge`, `/slowmode`.
- Automod with word, link and mention filters.
- `/automation` reminders and scheduled messages.
- `/announce`, `/poll`, `/suggest`, `/welcome`, `/config`, `/logging`,
  `/about`, `/help`, `/ping` and `/developer`.
- MongoDB storage (the SQLite dependency was dropped the same day).
- Express website and Fly.io config.

[3.6.2]: https://github.com/watispro1/aegis-discord-bot/compare/18611d0...main
[3.6.1]: https://github.com/watispro1/aegis-discord-bot/compare/b292b9f...18611d0
[3.6.0]: https://github.com/watispro1/aegis-discord-bot/compare/87e33cb...b292b9f
[3.5.0]: https://github.com/watispro1/aegis-discord-bot/compare/6f05a0d...87e33cb
[3.4.0]: https://github.com/watispro1/aegis-discord-bot/compare/4c2a46a...6f05a0d
[3.3.3]: https://github.com/watispro1/aegis-discord-bot/compare/c87cfd5...4c2a46a
[3.3.2]: https://github.com/watispro1/aegis-discord-bot/compare/5d357ba...c87cfd5
[3.3.0]: https://github.com/watispro1/aegis-discord-bot/compare/09f9b81...5d357ba
[3.2.0]: https://github.com/watispro1/aegis-discord-bot/compare/c7e8dc6...09f9b81
[3.1.0]: https://github.com/watispro1/aegis-discord-bot/compare/ae88f40...c7e8dc6
[3.0.0]: https://github.com/watispro1/aegis-discord-bot/compare/b6aa280...ae88f40
[2.1.0]: https://github.com/watispro1/aegis-discord-bot/compare/87d3b15...b6aa280
[2.0.0]: https://github.com/watispro1/aegis-discord-bot/compare/96fac06...87d3b15
[1.2.0]: https://github.com/watispro1/aegis-discord-bot/compare/da6d893...96fac06
[1.0.1]: https://github.com/watispro1/aegis-discord-bot/compare/be095b7...da6d893
[1.0.0]: https://github.com/watispro1/aegis-discord-bot/commits/be095b7
