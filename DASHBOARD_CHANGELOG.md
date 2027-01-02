# Dashboard changelog

Changes to the Thalor (formerly Aegis) web dashboard at `/dashboard`, newest first. Each release
starts with "In short", a few plain-English lines; the lists below it hold the
technical detail. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Changes to the
bot itself are in `CHANGELOG.md`.

The dashboard has its own version numbers, separate from the bot's. The first
release is 1.2.0. The running version is shown at the bottom of every dashboard
page.

## [3.2.0] - 2027-01-01

### In short

- The Logging page has a new **Mod log and /voice** card: where moderation actions (including `/voice`) are posted, whether voice activity is logged, and which voice permissions Thalor is missing.
- **Tick all**, **Untick all** and **Defaults** buttons on the Logging page, with a live count of the event types that are on.
- Nothing else changed: every page, setting and permission works as before.

Dashboard 3.2.0, released with bot version 4.10.1 and Website 1.3.0.

### Added
- "Mod log and /voice" card on `/dashboard/<server>/settings/logging` (`src/web/dashboard/views/voiceModeration.ts`): reads the saved logging settings (`logRoute()`) to say whether Moderation actions and Voice activity are posted and to which channel (its own channel, the main log channel, or why it is off), notes that `/voice` actions are not cases, so the mod log is their only record, and lists the optional voice permissions Thalor's role lacks (`missingVoicePermissions()`: Move Members for disconnect, move and moveall; Mute Members; Deafen Members). Read-only.
- `botVoicePermissions()` on the bot view (`src/web/dashboard/botView.ts`), optional like `botMissingPermissions()`; Administrator counts as all three.
- Bulk buttons for the Logging page's event types (`src/web/dashboard/clientLogging.ts`, part of `/assets/dashboard.js`): Tick all, Untick all and Defaults (everything except Voice activity, which is opt-in). They fire `change`, so the unsaved-changes warning sees the edit, and a live status line says how many event types are on. JavaScript-only (`data-js-only`); the form saves the same way without them.

## [3.1.1] - 2027-01-01

### In short

- Dashboard forms read every posted field the same way: a repeated field no longer turns into odd text in a case reason.
- The Economy and Votes on/off buttons and the settings import use the same reader.
- No page, setting or permission changed.

Dashboard 3.1.1, released with bot version 4.10.0 and Website 1.2.0.

### Fixed
- The Cases reason form, the Members action form, the Economy and Votes on/off buttons, ending Incident Mode and the settings import (`src/web/dashboard/routes/cases.ts`, `members.ts`, `economy.ts`, `plus.ts`, `incident.ts`, `insights.ts`) read posted values with `field()` from `formFields.ts` (the last value, trimmed, and empty for anything that isn't text) instead of `String()` on the raw body, which turned a repeated field into `"a,b"`.

## [3.1.0] - 2026-12-19

### In short

- New **Votes** page: top.gg vote bonuses claimed in your server, who keeps a voting streak going, and a switch to turn the vote bonus on or off here.
- New **Mod team** page: what each moderator did over 7, 30 or 90 days, split by warns, timeouts, kicks, bans and the rest.
- **Search settings**: find any setting by what it does and jump straight to it. Works without JavaScript; results appear as you type with it.
- The overview has a **Shortcuts** card, and phones get a bottom bar (Home, Cases, Members, Settings, Menu).
- The Economy page's transaction list names top.gg vote bonuses "top.gg vote".

Dashboard 3.1.0, released alongside bot version 4.8.0 (top.gg votes). New routes are listed below; every one is behind the same sign-in, Manage Server check and (for the switch) CSRF token as the rest of the dashboard. No cookie, session behaviour, environment variable, OAuth scope or dependency changed. Two small new files, `/assets/dashboard-plus.css` and `/assets/dashboard-plus.js`, are loaded on dashboard pages.

### Added
- Votes page, `GET /dashboard/:guildId/votes` (`views/votes.ts`, `votesData.ts`): over the last 30 days, the bonuses claimed in this server (the economy's `vote` transactions), coins paid, voters, live streaks and claims per day, plus a streak leaderboard (current streak, best streak, total votes, claims here) read from the voters' top.gg vote records (at most 40 lookups). Sidebar: Community.
- Vote bonus switch, `POST /dashboard/:guildId/votes/bonus` (`enabled=on|off`): sets the server's `voteBonusEnabled`, the same switch as `/economy config vote_bonus`. Audited as `votes.bonus`; notices `vote-bonus-on` and `vote-bonus-off`.
- Mod team page, `GET /dashboard/:guildId/modteam?days=7|30|90` (`views/modTeam.ts`, `modTeamData.ts`): actions per moderator by type, total, most recent action and a by-type chart; revoked actions left out; each moderator links to the cases they handled. New data source with an in-memory version and a Mongo version (two grouped aggregations on the existing `{ guildId, moderatorId, createdAt }` indexes). Sidebar: Moderation.
- Settings search, `GET /dashboard/:guildId/settings/search?q=` and `GET /dashboard/:guildId/settings/search.json?q=` (`settingsSearch.ts`, `views/settingsSearch.ts`): a fixed index of every sidebar page and about thirty individual settings, matched by word prefixes; field results jump to the field. The page is a plain GET form; with JavaScript, `dashboard-plus.js` fetches live results from the `.json` route.
- Overview **Shortcuts** card (`shortcutsCard` in `views/overview.ts`): Search settings, Mod team, Votes, Cases, Members and Analytics.
- Phone bottom bar (`bottomNav` in `views/layout.ts`, under 760px wide): Home, Cases, Members, Settings and Menu (opens the sidebar drawer; without JavaScript it jumps to the sidebar).
- `/assets/dashboard-plus.css` and `/assets/dashboard-plus.js` (`plusAssets.ts`, linked from `views/layout.ts`): under 6 KB and 4 KB, plain ES5, no frameworks, no inline scripts or styles.
- `vote: "top.gg vote"` in the Economy page's transaction labels (`TX_LABELS` in `views/economy.ts`), for the new `vote` transaction type the top.gg vote bonus writes.
- Tests: `tests/dashboardPlus.test.ts` (sign-in and Manage Server on every new route, CSRF and audit on the switch, vote stats and leaderboard order, Mod team counts from both data sources, settings search with and without JavaScript, Shortcuts, bottom bar and assets). `tests/dashboardAuthz.test.ts` walks the new routes with all the others.

### Changed
- Economy settings saved on the dashboard keep the server's `voteBonusEnabled` value; the switch lives on the Votes page.
- The sidebar has two more pages (Mod team, Votes); every earlier page is where it was.

### Fixed
- The small hint lines under the figures in module pages' summary strips (Economy, Digest, Votes and others) showed as large as the figures; they are small and muted again (`dashboard-plus.css`).

## [3.0.0] - 2026-12-12

### In short

- A redesigned dashboard: the sidebar is grouped by job (Home, Moderation, Protection, Community, Messages, Server), and every page from 2.6 is still there.
- The server switcher sits in the sidebar; the top bar is just search, Jump to (Ctrl+K), the theme picker and your account.
- The overview is a server home: health, numbers, recent mod actions, open tickets and Quick toggles to switch modules on or off.
- Settings sections share one card style, and on phones every control is at least 44px tall with no sideways scrolling.
- Less clutter: duplicate switchers, the menu filter, Quick actions, Common settings and "Back to overview" links are gone.

Dashboard 3.0.0, a major version because the layout and navigation changed throughout. Released alongside bot version 4.6.1. No route, form field, API, cookie, CSRF or session behaviour, environment variable, database or OAuth scope changed, and every setting is still reachable.

### Added
- Quick toggles on the overview (`views/overviewToggles.ts`, `QUICK_TOGGLE_SECTIONS`): one row per module with a single switch, posting the same `_toggle=on|off` form the module's own header switch posts to `POST /dashboard/:guildId/settings/:section` (same validation, permission and CSRF checks and the same activity entry; works without JavaScript). After the save, that module's page opens with the "turned on/off" notice. Automod has no single switch and links to its page.
- Keyboard shortcuts in the account menu (it was an icon in the top bar; `?` still opens it).
- `theme/dashboardV3.ts` (`cssDashboardV3`): the 3.0 layer for the sidebar switcher, Quick toggles, form cards, inline validation outline (`aria-invalid`), and phone and touch sizing (44px targets, 16px form text, one column under 760px). Glass rules for the new surfaces in `glassDashboard.ts`.
- Tests: `tests/dashboardV3.test.ts`.

### Changed
- Sidebar groups (`MODULE_NAV`): Home (Overview, Activity, Analytics), Moderation (Cases, Appeals, Members, ModMail, Staff digest), Protection (Automod, Escalation, Incident Mode, Trust Score, Ghost Watch, Verification), Community (Welcome & Goodbye, Role panels, Tickets, Suggestions, Giveaways, Polls, Starboard, Economy), Messages (Autoresponders, Scheduled messages, Announcements) and Server (All settings, Logging, Modules & backup), with Premium before Server where it is offered. The sidebar fills the window height and scrolls on its own.
- The server switcher (with the member count and Premium badge) moved from the top bar into the sidebar.
- Overview order: health, stats, then recent moderation actions ("Recent mod actions"), open tickets and the 30-day chart, with Quick toggles, the setup checklist (only when something needs doing) and recent dashboard activity beside them, and the module board last. New lead line: "Server home".
- Page headers no longer repeat the server name above the title; the breadcrumb already names it.
- Settings and module form sections share one card style: a header strip for the section title, larger checkboxes on touch screens.
- Module headers on settings pages: the "Thalor is using this module." line is dropped when a module is on (the Enabled pill says it).

### Removed
- The server box at the top of the sidebar and the server switcher in the top bar (replaced by the sidebar switcher).
- The sidebar "Filter menu…" box and its script (Jump to, Ctrl+K, finds any page).
- The sidebar footer links (Docs, Status, version), which repeated the page footer.
- The theme buttons in the account menu (the theme picker in the top bar does the same).
- The overview's Quick actions and Common settings cards (the sidebar, Jump to and Quick toggles cover them), with `quickActions()` and `quickSettings()`.
- "Back to overview" on settings pages (the breadcrumb links there), and the unused `guildNav()` helper.
- About 120 lines of CSS for the removed parts.

## [2.6.0] - 2026-12-09

### In short

- The activity log can be filtered by kind of change and by member, and the CSV export and page links keep that filter.
- Signing in is safer: the Discord token kept for your session is now encrypted on the server.
- The Premium page lists the new sticky message limit (`/sticky`: 3 free, 10 Premium).

Dashboard 2.6.0. Released alongside bot version 4.4.0. No new OAuth scopes and no new environment variables.

### Added
- Activity filters: `?kind=` (Settings, Moderation, Messages, Community, Safety, Other) and `?user=` (a member ID) on `/dashboard/:guildId/activity`, filtered in the database query (`parseAuditFilter`, `auditKindPattern` in `audit.ts`; `routes/activity.ts`, `views/activity.ts`). `export.csv` applies the same filter and records it in the activity entry, and the pager keeps it.
- `views/premium.ts`: `stickyMessages` entry in `PREMIUM_LIMIT_WHERE`.

### Fixed
- "an Thalor" corrected to "a Thalor" in the settings import and its errors (`settingsTransfer.ts`).

### Security
- `tokenCrypto.ts`: the Discord OAuth access token in a dashboard session is sealed with AES-256-GCM (key derived with HKDF-SHA256 from the session ID and `DASHBOARD_SESSION_SECRET`) instead of being stored in plain text in `dashboardsessions`. A tampered or undecryptable token ends that session; sessions saved before this change keep working until they expire. The cookie is unchanged.

## [2.5.0] - 2026-12-07

### In short

- Signing in now returns you to the dashboard page you were trying to open instead of the server picker.
- Offline and expired-session banners warn you before you lose unsaved form changes.
- Refused or missing pages inside a server show an in-server 404 with a back-to-form link and safe permission wording.
- Activity logs export as CSV, ModMail transcripts download cleanly, and tables/filters have clearer wording and accessibility labels.

Dashboard 2.5.0. Released alongside bot version 4.2.0 with 80 dashboard quality-of-life improvements (`QOL_NOTES_DASHBOARD.md`).

### Added
- `returnTo.ts`: return-to-page OAuth login redirect (same-origin `/dashboard/...` paths only).
- `activityCsv.ts`: CSV export for server activity logs (`routes/activity.ts`).
- `clientPolish.ts` & `theme/dashboardPolish.ts`: session-expiry and offline detection bars, back-to-form recovery, and keyboard/focus polish.
- Transcript download support in `routes/modmail.ts` and in-server 404 / error-page improvements in `views/public.ts` and `views/layout.ts`.

### Changed
- Improved member, appeal, and ModMail cross-links, table filter wording, accessibility labels, and notice banners across dashboard views.

## [2.4.0] - 2026-12-04

### In short

- The Premium page offers "Subscribe in Discord" and "Pay on the website" (Stripe checkout), each only when it is set up.
- Website buyers get Manage billing and Cancel buttons (Stripe's portal), even if the server also subscribed in Discord.
- A server that already has Premium can't start a second checkout.

Dashboard 2.4.0. Released alongside bot version 4.1.0. No new OAuth scopes; web checkout uses the existing STRIPE_* environment variables.

### Added
- `views/premium.ts`: `dashboardPremiumCtaHtml()` with the "Pay on the website" checkout form next to "Subscribe in Discord"; `webCheckout`, `webEntitlement` and `webBuyerName` on `PremiumView`.
- `views/notices.ts`: `premium-already`.

### Changed
- `routes/premium.ts`: POST `/:guildId/premium/checkout` is on when Stripe is configured and redirects only to `checkout.stripe.com`; it reuses the server's earlier Stripe customer and refuses a second subscription.
- `views/premiumOnboarding.ts`: the setup checklist covers both ways to subscribe.

## [2.3.0] - 2026-12-04

### In short

- Economy transaction labels now include daily quest rewards and player-to-player trades (`/quests`, `/trade`).
- Premium overview lists 4.0 perks: +25% `/daily` bonus, 5 daily quests, 2 extra `/leaderboard` boards, and 1,000-entry history.
- Form fields show inline validation as you leave each field, and copy buttons include a clipboard fallback when `navigator.clipboard` is unavailable.
- Theme switching cross-fades smoothly (respecting reduced motion), and the public site now shares the dashboard's 8px / 12px corner radii.

Dashboard 2.3.0. Released alongside bot version 4.0.0. No new OAuth scopes and no new environment variables.

### Added
- `clientQol.ts`: blur (`focusout`) constraint validation with inline `.field-error` feedback and live clearing on `input`.
- `views/economy.ts`: `quest`, `trade_in`, and `trade_out` labels in `TX_LABELS`.
- `views/premium.ts`: `dailyBonusPercent`, `dailyQuests`, and `transactionHistory` entries in `PREMIUM_LIMIT_WHERE`.

### Fixed
- `clientQol.ts`: added textarea clipboard fallback for `[data-copy]` buttons when `navigator.clipboard` is unavailable.

## [2.2.0] - 2026-11-30

### In short

- The sidebar is grouped by job: Overview, Moderation, Automation, Community, Premium (Alpha) and Settings.
- Server health shows four tiles: bot permissions, setup progress, Discord AutoMod and modules, each linking to its fix.
- The Automod page has a Discord AutoMod card with Set up, Sync and Remove buttons; its rules work while Aegis is offline.
- Premium has its own page with an Alpha tag, a "Set up Premium" checklist and a link to request alpha access.
- Premium servers get higher caps on the Automod, Cases and ModMail pages, listed on the Premium page.
- Missing permissions are named one by one, with a link that reopens the invite for this server.
- Six stat cards replace ten, case tables become cards on phones, settings pages have short descriptions, and slow pages show a skeleton.
- The Economy page and its sidebar link are marked Beta: the economy is on by default and open to every server while it is tested.

Dashboard 2.2.0. Released alongside bot version 3.16.0, a moderation,
dashboard and quality-of-life update. No new OAuth scopes and no new
environment variables. The strict Content Security Policy is unchanged: the
new card and pages are plain CSRF-protected forms and links with no inline
scripts or styles and no Stripe.js, the setup progress bar is a native
`<progress>` element, and the skeleton is plain markup shown by
`dashboard.js`.

### Added
- `views/discordAutomodCard.ts` and `routes/discordAutomod.ts`:
  `POST /dashboard/:guildId/settings/automod/discord/(setup|sync|remove)`,
  behind the usual rate limit, session, CSRF and live Manage Server checks.
  Remove is refused without its confirm box. Each press is written to the
  Activity log as `settings.automod.discord.*`.
- `DashboardDeps.discordAutomod`, so tests can pass a fake; production uses
  `liveDiscordAutomod(client)`.
- `src/web/dashboard/views/premiumOnboarding.ts`: the three-step setup card
  (`premiumSetupSteps`, `premiumSetupCard`) and the "Request alpha access"
  call to action, built on the overview's checklist styles. Each step's done
  state comes from the server's entitlement.
- A Stage tile with an Alpha pill in the Premium summary strip, and an Alpha
  tag next to Premium in the sidebar (`data-premium-alpha`).
- An optional "set up Aegis Premium" line under the Get started checklist,
  hidden once the server has Premium. It is not a counted step.
- `healthTiles()` in `views/overviewHero.ts`: permission, setup, Discord
  AutoMod and module tiles under the health summary. The overview route reads
  the Discord AutoMod state through `DashboardDeps.discordAutomod` (best
  effort; a failed read shows "Unknown").
- `PAGE_LEADS` in `views/layout.ts`: one-line descriptions under the Escalation,
  Automod, Logging, Welcome & Goodbye, Tickets, Verification and Starboard
  titles.
- `clientRevamp.ts` and `theme/dashboardRevamp.ts`: the loading skeleton
  (skipped while a form has unsaved changes, cleared on Back, still with
  reduced motion), health tiles, phone case tables and focus rings.

- Premium perks on the dashboard, read from `ctx.premium` (the same check the
  sidebar badge uses): the Automod form takes up to 1,000 blocked words and 100
  allowed domains or invites per list on a Premium server, and its hints say
  "up to 500 (1,000 with Premium)" with a link on a free one. The Cases page
  exports up to 10,000 rows on Premium, and a free server over 5,000 is told so
  next to the download link. The ModMail page says how long transcripts are
  kept here (90 or 180 days) and that the length is fixed when one closes.
- The Premium page's table has a Where column linking each limit to its page,
  and shows thousands with separators.
- Dashboard fixtures for the Premium page, a Cases page over the export cap and
  the Automod page on a Premium server, so `scripts/preview-dashboard.ts` and
  the site audit cover them.

### Changed
- The Premium sidebar entry and page follow `premiumDashboardEnabled()`: always
  on in Alpha, and after Alpha only when the Discord SKU or Stripe is set, as
  before.
- Without the Discord SKU the Premium page shows "Purchases open soon" and the
  support server link instead of "Coming soon on Discord".
- Alpha grants show "Alpha access is on until ..." with no billing buttons.
- The Discord AutoMod card says saved automod settings update the rules on
  their own; Sync runs it at once. "Set up again" keeps the rule kinds the
  server chose before.
- `MODULE_NAV` is regrouped; Premium is its own group with the Alpha tag on
  the group title. The escalation page is called Escalation in the sidebar and
  its title, and Settings is "All settings".
- Overview stats: Members, Cases and Warnings for 7 days (with the 30-day count
  underneath), Open tickets, Pending appeals and Automod hits. Bot latency
  moved to the health card.
- Open tickets list the opener, age and claim state on one line, with an
  "unclaimed" tag instead of copy buttons. Copy buttons in case tables show on
  row hover or focus.
- Empty states are centred with the icon in a soft circle.

- The automod form's body limit is 1 MB (was 512 KB), enough for the Premium
  word list in multi-byte text. The CSV export bucket comment says 10,000.
- The Economy sidebar link carries a Beta tag, and the Economy page opens
  with the open-beta note: free, on by default, and where to report bugs.

### Fixed
- The Premium setup checklist marks "Request alpha access" or "Subscribe" done
  only while Premium is active. A canceled or expired entitlement now says
  Premium has ended and how to turn it back on, matching the status panel.
- The health title counted a problem twice when the checklist and a module
  card both reported it (a hidden log channel, or a missing Manage Roles),
  so "5 problems" could sit above three checklist items.
- Case tables overflowed on phones: the cells had labels for a stacked layout,
  but no rule used them. The overview's Recent cases card also scrolled
  sideways on desktop; each case now wraps onto labelled lines there.
- Log category rows put the description beside the checkbox and the channel
  picker on the next line; the description now sits under its checkbox.
- The Discord AutoMod sync result lists exempt roles and channels that didn't
  fit Discord's per-rule cap, instead of leaving them out silently.

- The "Saved" toast sat over form labels on laptop-width screens until it
  timed out. A success toast is now narrower (22rem) and goes as soon as the
  page is clicked, focused or typed in; error toasts still stay until dismissed
  or timed out.
- Link arrows ("Approve them on Discord →", "All cases →", "Configure →" and
  others) could wrap onto a line of their own; the arrow is now joined to the
  last word.
- Overview stat labels such as "Warnings, 7 days" wrapped to two lines in the
  six-across row, pushing their numbers out of line. The icon moved to the
  card's corner, labels stay on one line (with the full label on hover), and
  the six-across row starts at 1400px wide instead of 1200px.
- Copy buttons beside IDs stretched their rows and touched the next link. They
  are 24px with a small gap on each side.
- A blocked word list longer than 500 (added with `/automod words add`, which
  had no limit) made the Automod form refuse every save. The form now accepts
  a saved list as long as it doesn't grow past the server's cap.
- Settings import kept every blocked word and allowed domain or invite in the
  file, so an export from a Premium server lifted a free server past its caps.
  Imported lists are cut to this server's caps and the import says so.
- Adjusting a balance with an amount that isn't a whole number of coins
  returns a clear form error (400) instead of a generic one.

## [2.1.2] - 2026-11-29

### In short

- The Aurora theme is removed from the dashboard. If you used it, you now see your system's light or dark theme.
- Glass is marked Beta again in the theme picker and the account menu.
- Steel & Ink has slightly brighter secondary text and clearer dividers.

Dashboard 2.1.2. Released alongside bot version 3.15.2. No new OAuth scopes
and no settings changes.

### Changed
- The theme choices in the account menu and the header picker are System,
  Light, Dark, Steel & Ink and Glass (Beta).
- Steel & Ink uses a lighter `--faint` and `--border`, and the theme menu
  has a deeper shadow on dark themes.

### Removed
- The Aurora theme. A saved `aurora` choice falls back to the system theme.

## [2.1.1] - 2026-11-29

### In short

- The dashboard is now at https://aegis-d7af.fadehost.app/dashboard.
- Logging in uses the new address; the old Fly.io address is no longer used.
- Nothing else changes: same pages, settings and permissions.

Dashboard 2.1.1. The dashboard moves with the website from aegisdeno.fly.dev
to FadeHost. Released alongside bot version 3.15.1. Add
`https://aegis-d7af.fadehost.app/dashboard/callback` as an OAuth2 redirect in
the Discord Developer Portal, and set `DASHBOARD_REDIRECT_URI` to it or leave
it unset. No new OAuth scopes.

### Changed
- The default OAuth2 redirect is
  `https://aegis-d7af.fadehost.app/dashboard/callback`, following the new
  default `SITE_URL`.

## [2.1.0] - 2026-11-20

### In short

- The Premium page sends you to Discord to subscribe.
- Pages load faster thanks to short-term caching.
- Cases, appeals and panels match the rest of the dashboard.
- Clearer colours and focus outlines in every theme.
- Better empty screens when there is nothing to show yet.

Dashboard 2.1.0. The Premium page sends people to Discord: Premium is sold
only as a Discord in-app subscription, web checkout is turned off, and
Premium is not for sale until the Discord SKU is configured. Also a private,
faster dashboard, a theme polish pass and mobile fixes. Released alongside
bot version 3.15.0. With `DISCORD_CLIENT_SECRET` set, `DASHBOARD_SESSION_SECRET`
must now be at least 32 characters or startup fails, and
`RATE_LIMIT_STORE=mongo` is needed to share rate limits across instances.
No new OAuth scopes.

### Added
- Premium page: Subscribe in Discord, linking to the Discord store page for
  the configured SKU, with how to subscribe from Aegis's profile or with
  `/premium` in a server. Without the SKU the page says "Coming soon on
  Discord" and shows no price button.

### Changed
- Premium page: no Subscribe button, no Stripe Checkout and no Stripe.js;
  starting a checkout answers 403. Paddle's overlay is gone. Manage billing
  opens Stripe's customer portal only for a Stripe subscription, never for
  a Discord one.
- Premium page: its content security policy drops Stripe's scripts, frames
  and the payment feature, keeping only the billing portal.
- Every dashboard response is `Cache-Control: private, no-store` with
  `Vary: Cookie`, including the cases CSV export.
- Server details, hidden channels and Aegis's missing permissions are cached
  for 30 seconds and dropped after every successful save for that server.
- Rate limits are counted in memory by default; `RATE_LIMIT_STORE=mongo`
  shares them across instances.
- Cases, appeals and panels use the same headed card sections as the rest
  of the dashboard, with labelled headings.
- Themes: contrast tokens and hover, pressed, disabled and focus states in
  every theme, a highlighted current theme in the picker, and a Steel, Glass
  and Aurora polish pass.
- Empty states: the overview's Open tickets card, the server list and the
  sign-in page use the same empty state as the other cards.
- The dashboard login page uses plain wording, and the login callback follows `SITE_URL` (https://aegisdeno.fly.dev) when `DASHBOARD_REDIRECT_URI` is not set.
- The dashboard changelog uses the same plain release cards as the bot changelog.

### Fixed
- Overview: the Open tickets card no longer says "No open tickets" next to a
  non-zero count when the list could not be read.
- ModMail: errors show a proper error page instead of a bare failure.
- Aurora: status and case action tags keep their colours instead of all
  turning indigo.
- Phones: tables no longer overflow at 360 to 414 px, case IDs wrap, Jump to
  stays as an icon button, and search inputs are 16 px so iOS does not zoom.

### Removed
- `/assets/premium.js` and 19 unused CSS classes, with a test that fails on
  any new class nothing renders.

### Security
- State-changing requests are rejected when `Sec-Fetch-Site` says they are
  cross-site, before the CSRF token check.
- Query strings and forms with dotted or prototype keys (`a.b`,
  `__proto__`, `constructor`) are refused like `$` keys, and a settings import
  is refused when it nests too deep or holds an oversized string or list.
- A session unused for 48 hours signs out; Sign out everywhere in the
  account menu ends every session for your account.

## [2.0.0] - 2026-11-18

### In short

- A full redesign: every server page has its own sidebar and top bar.
- A server health card at the top of the overview.
- Quick actions: find a case or review appeals in one click.
- Glass theme is out of beta, and the new Aurora theme is in beta.
- Better keyboard and screen reader support.

Dashboard 2.0.0. A redesigned dashboard, Glass out of beta, and a new Aurora
theme in beta. Every route, form field and setting works as before: this is a
presentation rewrite with no data, permission or behaviour changes. Released
alongside bot version 3.14.1. No new environment variables or OAuth scopes.

### Added
- Aurora theme (beta): a bright light theme with white cards on a still dawn
  wash of lilac, mint and peach, an indigo-violet accent and rounder corners.
  No blur and no animation; the wash goes flat with reduced transparency. Pick
  it from the theme menu, where it carries a Beta badge.
- Server health card at the top of the overview: everything looks good, things
  to finish setting up, or problems to fix, worked out from the setup checklist
  and module readiness, with the modules that are on, bot latency, open tickets
  and pending appeals.
- Quick actions on the overview: find a case, review appeals (with the pending
  count), Incident Mode, post an announcement, look up a member and back up
  settings.
- Line icons for the sidebar, stat cards, quick actions and module cards, drawn
  in the theme's colours instead of symbol characters that some systems lack.

### Changed
- Dashboard 2.0 layout: server pages are a full-height app with their own
  sidebar, sticky top bar and footer instead of the public site's header and
  footer. The sidebar has the Aegis logo, a server card with the member count,
  the menu filter, a scrolling module list and Docs, Status and version links.
- Top bar: the server switcher, a search box with an icon, Jump to (Ctrl K),
  keyboard shortcuts, the theme menu and the account menu. On phones the menu
  button, switcher and account stay on the first row and search gets a full
  row of its own.
- Overview: health first, then stat cards, Common settings, and two columns
  with recent cases, the 30-day chart and open tickets on the left and quick
  actions, the setup checklist and recent activity on the right, then the
  module board.
- One look across every server page: page headers with an eyebrow and actions,
  cards, stat cards, tables, fieldsets and fields, empty states and module
  cards share one radius scale, one shadow and one focus ring.
- Accessibility: a main landmark that the skip link targets, a header and
  footer landmark, visible focus rings on every control, reduced motion turns
  transitions off, and the current page stays marked in forced colours.
- Glass is out of beta and rebuilt: three materials (resting cards, a raised
  top bar and header, near-opaque overlays) with one rim and shadow treatment,
  a slower drift, and blur limited to the sidebar, top bar, header, menus,
  toasts, the unsaved-changes bar and dialogs. Cards and stat panels no longer
  blur. Solid fallbacks without backdrop-filter, and reduced transparency and
  reduced motion turn the effects off.

### Fixed
- The theme button showed the sun icon next to the chosen theme's icon for
  every theme except Light.

## [1.9.0] - 2026-11-14

### In short

- The Glass theme covers the whole dashboard.
- Glass on the website looks deeper and sharper.
- Other themes are unchanged.

Dashboard 1.9.0. Glass v3: a deeper glass treatment on the public site and a
full Glass theme for the dashboard. The Light theme is unchanged. Released
alongside bot version 3.14.0. No new environment variables or OAuth scopes.

### Added
- Full Glass dashboard: a frosted sidebar, floating top bar, recessed inputs
  and springy toggles, with glass cards, fieldsets, tables, chips, the Get
  started checklist, activity, charts, previews and the palette.
  Toasts, the unsaved-changes bar and dialogs are frosted, with solid
  fallbacks. It follows the theme already chosen in the picker.

### Changed
- Glass on the site goes deeper: sheen, a top highlight, hairline edges,
  two-step shadows, a highlight sweep on hover and a spring press. Blur is
  used only on floating parts, with a no-blur fallback, and reduced-motion and
  reduced-transparency settings turn the effects off.

## [1.8.0] - 2026-11-14

### In short

- A Get started checklist on each server's overview.
- A Recent activity card on the overview.
- Need help? boxes with a link to the support server.
- A tidier home page on phones.

Dashboard 1.8.0. A first-run checklist and recent activity on the overview, and
a third round on the public site: recreated bot replies, a clearer home page,
better phones, support blocks, breadcrumbs and Steel & Ink polish. Released
alongside bot version 3.13.0. No new environment variables or OAuth scopes.

### Added
- Get started checklist on a server's overview: setup steps worked out from the
  server's settings, with a Dismiss button that works without JavaScript (CSRF
  protected, stored in the server's settings).
- Recent activity card on the overview, from the server's Activity log.
- Showcase: recreated Trust Score and Incident Mode replies (made-up names,
  real engine numbers) on the home page, `/features` and `/why`, with the
  Trust Score bar drawn as ten band-coloured squares.
- Home: differentiators and a managers/staff split above the feature list,
  feature cards that link to their docs sections, a What's new strip from the
  changelog and a roadmap link.
- Need help? blocks with the support server on docs, troubleshooting and
  status, and a support pointer in the docs and troubleshooting sidebars.
- Breadcrumbs in the structured data of every indexable page below home, and a
  `featureList` built from every feature card (no ratings).
- Self-hosting and the source on `/why`, a docs FAQ entry and a README
  callout, worded as the Terms say.

### Changed
- Sidebar: Activity moves to the top group, right after Overview.
- Home on phones: tighter hero, smaller heading, full-width Add to Discord,
  compact secondary buttons, and the status pill below the actions.
- Steel & Ink: bot avatars in the Discord examples and the hero check marks use
  the palette instead of teal.
- Footer: "Source on GitHub" is marked proprietary, and the copyright line says
  all rights reserved.

### Fixed
- Showcase avatar style specificity, the Need help title style, and leftover
  unused home CSS.

## [1.7.0] - 2026-11-14

### In short

- Pick a theme: System, Light, Dark, Steel & Ink or Glass.
- A new shield logo.
- New Why Aegis and What's next pages.
- A FAQ on the home page and in the docs.

Dashboard 1.7.0. A theme picker with two new opt-in themes, a new shield logo
and social preview, and a content pass on the public site: Why Aegis, an
expanded security page, a roadmap, an FAQ, status badges and a support server
link. Released alongside bot version 3.12.1. No new environment variables or
OAuth scopes.

### Added
- Theme picker in the site and dashboard headers: System, Light, Dark, Steel &
  Ink and Glass (beta). The choice is saved in the browser and applied before
  the page paints.
- Steel & Ink theme: a dark editorial palette with ink background, paper text,
  steel accents and serif headings.
- Glass theme (beta): a soft gradient background with frosted panels. It falls
  back to solid panels where blur is unsupported or reduced transparency is
  requested.
- Shield logo in the header, footer and favicon, and a new Steel & Ink social
  preview image (`/assets/og.png`, `/assets/og.svg`).
- `/why` page: reversible actions, an explainable Trust Score, exact Incident
  Mode restore, minimal permissions, nothing locked, and records that expire.
- `/roadmap` "What's next" page, linked from the changelog and the footer.
- FAQ on the home page and in the docs: role order, hidden channels, command
  registration, why Aegis does not ask for Administrator, and data retention.
- `/badge/status.svg` and `/badge/servers.svg` status badges for READMEs,
  documented on the status page.
- Example Cases, Trust Score and Incident Mode views on `/features`.
- Support server link (discord.gg/HwTbCYC4PM) and the GitHub repository in the
  footer and docs, and the changelog feed in the footer, changelog and docs.

### Changed
- `/security` expanded with data handling, the content security policy and
  headers, secrets, and how to report a vulnerability.
- Home feature cards each name the outcome they deliver; Add to Discord is the
  only primary button.
- The header folds into the menu button below 1080px wide, so the seven nav
  links and the theme picker no longer crowd it.

### Fixed
- Dark theme contrast: danger buttons, required-option pills and check icons
  now use dark text on their light fills instead of white (about 2.4:1 before).

## [1.6.0] - 2026-11-12

### In short

- Trust, Members, Activity and Automod pages got the new layout.
- Search, filters and sorting on the Trust member list.
- "How it works" help boxes on many pages.
- The dashboard asks before saving module switches.

Dashboard 1.6.0. The module page layout from 1.5.0 now reaches the Trust,
Members, Activity, Analytics, Automod and embed builder pages and the community
pages: giveaways, suggestions, Ghost Watch, polls, starboard top posts and the
staff digest. Released alongside bot version 3.12.0. No new environment
variables or OAuth scopes.

### Added
- Summary strips on Trust, member pages, Activity, Analytics, Modules,
  giveaways, suggestions, Ghost Watch, polls, starboard top posts and the staff
  digest.
- Search, filter chips, sorting and Show more paging on the Trust member list,
  member case and warning tables, Activity, finished giveaways, Ghost Watch,
  polls and starboard top posts.
- Active rules summary at the top of the Automod page, with each rule's on/off
  state and action, and a one-line description on every rule.
- "How it works" help panels on Trust, member search, Activity, Analytics,
  Automod, giveaways, suggestions, Ghost Watch, polls and the staff digest.
- Embed builder: character counters on the author, footer and field names, and
  a total with an over-limit warning that also works without JavaScript.
- Staff digest: a schedule line that updates as you change the form.

### Changed
- Trust Score bands, poll status, module switches and per-rule automod
  exemptions show as status pills; polls mark the leading or tied option.
- Empty states on these pages say what to do next.
- Saving module switches on the Modules page asks first.

## [1.5.0] - 2026-11-12

### In short

- The overview shows every module with an On or Off label.
- Every module page has the same clear header.
- Forms check your input before you save.
- A live preview next to ticket and verification panel forms.

Dashboard 1.5.0. Modules look and work better: the overview shows every module
with its status and what needs attention, module pages share one header with an
on/off switch, forms check themselves before you save, and nine module pages got
a layout and usability pass. No new environment variables or OAuth scopes.

### Added
- Module grid on the overview, grouped by category, with an On/Off pill, a
  Configured, Needs setup or Problem status with the reason, and a Configure
  link. A summary line, a filter box and category buttons sit above it.
- Every module settings page has the same header: icon, status, description,
  the slash command it pairs with and a link back to the overview.
- On/off switch for logging, moderation, welcome, goodbye, starboard and
  verification, saved through the same validation and audit log.
- Long channel and role lists get a filter box; checkbox lists get chips,
  Select all and Select none.
- Fields are checked before you save (required, ranges, lengths, patterns), with
  the message under the field; text areas show a character counter.
- Summary strips, search, filter chips, sorting and Show more on autoresponders,
  scheduled messages, ModMail, appeals, cases, economy and the shop, and
  Incident Mode.
- Live Discord-style preview beside the ticket and verification panel forms.
- One-click example messages on the automod test page.

### Changed
- Settings sections show as labelled cards with help text.
- Status pills for appeals, cases, shop stock and ModMail threads.
- Destructive actions on these pages ask before they run, and tables become
  cards on phones.

## [1.4.0] - 2026-11-12

### In short

- A cleaner, flatter design.
- Type to filter the sidebar, or collapse it to icons.
- Keyboard shortcuts to jump between pages.
- The save bar shows how many fields you changed.

Dashboard 1.4.0. A redesign in the flat style of the public changelog and status
pages: a single stats strip, a page header with the server name, a sidebar you
can filter and collapse, keyboard shortcuts to jump between pages, a server
filter on the picker, clearer error and empty states, and a thin progress bar
while a page loads. No new environment variables or OAuth scopes.

### Added
- Sidebar filter: type to narrow the menu, Enter opens the first match.
- The sidebar can be collapsed to icons with the button in the top bar or `[`;
  the choice is remembered on this device.
- Keyboard shortcuts `G` then `O`, `S`, `C`, `A` or `M` open Overview, Settings,
  Cases, Activity or Members.
- Server filter on the server list and in the header server switcher when you
  manage more than six servers.
- The unsaved changes bar counts the fields you changed and shows the save
  shortcut.
- A thin progress bar at the top of the page while a link or form loads.
- The sidebar shows the member count and links to the docs, status page and
  dashboard changelog.

### Changed
- Overview stats are one bordered strip, like the changelog stats, with no
  shadows or hover lifts.
- Page headers name the server above the title and can carry actions.
- The server list shows each server as a card with your role (Owner,
  Administrator or Manage Server) and puts the last opened server first.
- The sign-in page, error pages and empty states were redesigned; error pages
  list what to try next.
- Clearer focus rings on the sidebar, cards and buttons.

## [1.3.0] - 2026-11-05

### In short

- A folding sidebar and a server switcher in the top bar.
- System, Light and Dark themes.
- All the new economy settings.
- Faster pages thanks to caching.

Dashboard 1.3.0. Grouped folding sidebar, header server switcher, System/Light/Dark
theme selector, bot latency card, caching and database indexes, every new economy
setting, shop item limits and a wallet, bank and total leaderboard, plus privacy fixes
for polls and settings import. Released alongside bot version 3.8.0. No new environment
variables or OAuth scopes.

### Added
- Grouped folding sidebar navigation: sections collapse and expand, with the active
  group kept open and preferences remembered across visits.
- Server switcher in the top bar to hop between manageable servers without
  returning to the server list.
- System, Light, and Dark theme picker: syncs automatically with OS appearance or
  remembers a chosen mode.
- Bot websocket latency card on the server overview page when connected.
- Short-lived caching layer for channels, roles, and member permissions to speed up
  navigation and reduce Discord API requests.
- Compound database indexes on dashboard audit logs for fast filtering by action and user.
- Human-readable activity log labels for incident mode, modmail, trust score, staff notes,
  and module changes.
- The Economy page has every new setting with the same limits as the bot:
  weekly rewards, bank limit, pay rules, sell-back rate, crime and gambling.
- Shop items can have a per-member limit and give a role for a set number of
  hours or on `/use`.
- The Starboard settings page has a Flagged media section: keep media Discord
  flagged out of reposts, and show a note or a spoilered link instead. Saved
  changes go to the activity log.

### Changed
- Mobile navigation drawer features a backdrop overlay and close button.
- The economy leaderboard shows wallet, bank and total, and member cards show
  the bank.
- Economy settings changes are listed in the activity log as old and new
  values.
- The allowed invites list keeps codes that differ only by case as separate
  entries.
- Settings export includes the flagged media setting, and import checks it.
  An export made before this version leaves the setting unchanged.

### Fixed
- The Polls page only shows polls from channels both Aegis and you can see,
  and its open and closed counts follow the same rule.
- Settings import drops per-rule automod exemptions for channels and roles
  that don't exist in this server, like the server-wide lists, and warns about
  them.

## [1.2.5] - 2026-11-04

### In short

- A new Polls page with live vote counts.
- Cancel a giveaway from the dashboard.
- Starboard top posts.
- Every automod rule can be set on the Automod page.
- Search and sort suggestions.

Dashboard 1.2.5. A Polls page, giveaway cancelling, starboard top posts,
suggestion search and the full automod rule set. Released alongside bot
version 3.7.3. No new environment variables or OAuth scopes.

### Added
- New Polls page: the 25 newest polls with each option's votes and
  percentage, open or closed, and a link to the message.
- Cancel a running giveaway from the dashboard: tick to confirm, and Aegis
  ends it with no winners and updates its message, just like
  `/giveaway cancel`.
- The Starboard page has a read-only Top posts list: the ten most-starred
  posts of all time with star counts, authors, excerpts and links to the
  original and the starboard post.
- The Automod page covers every rule the bot has: an invite filter with an
  allowed-invites list, a duplicate-message filter, and an emoji filter with a
  zalgo-text switch, each with its own switch and action.
- The link filter has an allowed-domains list on the page, the same list as
  `/automod links allow`, and the automod timeout length (1 minute to 7 days)
  can be set there too.

### Changed
- Giveaways show each giveaway's bonus role and extra entries, and mark
  cancelled giveaways clearly.
- Suggestions can be searched by text and sorted by newest, oldest, most
  upvoted or most downvoted, alongside the status tabs.
- Per-rule automod exemptions cover invites, duplicate messages, and emoji and
  zalgo.
- The Cases type filter includes `softban` and `temprole`.
- Out-of-range automod limits, unreadable domains or invite codes, and unknown
  actions are explained next to the field, and nothing is saved until they are
  fixed. The activity log lists allowed domains and invites that were added or
  removed.

### Fixed
- The Overview's Automod card and setup checklist only counted five rules, so
  a server using just the invite, duplicate-message or emoji filter was shown
  as having automod off. They now count all eight rules.

## [1.2.4] - 2026-11-02

### In short

- A new Economy page.
- Member pages show their balance and daily streak.
- Filter cases by date and download them as a spreadsheet (CSV).
- Trust Score lists every member.

Dashboard 1.2.4. A new Economy page, a balance card on member pages and small
fixes. Released alongside bot version 3.7.1. No new environment variables or
OAuth scopes.

### Added
- **Economy page** (Community → Economy), for people with Manage Server:
  - A switch to turn the economy on or off (off by default; turning it off
    keeps balances and the shop).
  - Settings: currency name and emoji, daily amount, streak bonus and
    cooldown, work range and cooldown, and the amount at which `/pay` asks for
    confirmation. Invalid values are explained next to the field and nothing
    is saved until they are fixed.
  - Shop editor: add, edit and remove items with price, description, stock
    and an optional role. The role picker only lists roles below Aegis's
    highest role and below yours.
  - Leaderboard, 25 members per page, linking to each member's page.
  - Recent transactions: claims, payments, purchases and staff changes, with
    who did it and why.
  - Adjust a member's balance (give, take or reset to 0). Every change is
    recorded in the transactions, the Activity page and the mod log.
- **Economy card on member pages** with the member's balance and daily streak
  while the economy is on (or while they still hold coins).
- **Per-rule automod exemptions** can be edited on the Automod page: each
  rule has its own roles and channels (up to 25 each), saved on its own
  without touching the rest of the automod settings, the same lists as
  `/automod exempt` with `rule:`. Roles at or above your highest role can stay
  exempt but only someone above them can add or remove them. Every save is in
  the Activity log.
- **Trust Score lists every member.** A new All members table pages through
  Discord's member list (25, 50 or 100 at a time, with an Everyone / Below
  the threshold filter), so large servers are no longer limited to the 1,000
  members Aegis had cached. The distribution now scores up to 10,000 members.
- **Cases: date range and CSV download.** Filter the Cases page by From and To
  (UTC days) and download the filtered list as CSV (up to 5,000 records).
  Values a spreadsheet would run as formulas are written as plain text, and
  each download is in the Activity log.

### Changed
- Save buttons read "Saving…" while the form is on its way, on top of the
  existing double-submit guard, and go back to normal if you return with the
  Back button.
- Activity entries for economy changes read as sentences ("Changed economy
  settings", "Gave a member coins").
- Relative times ("3 hours ago", exact UTC time on hover) and copy buttons on
  more of the community and automation pages: autoresponders (when and who
  added each one), giveaways (host, winners and channel), Ghost Watch (when a
  member was added), suggestions (who reviewed them), scheduled messages
  (channel) and role panels (panel and channel IDs, when they were created).
- The low-trust role setting on the Trust page explains that the role is now
  given and taken away as scores change.
- The Logging page has a Voice activity toggle (off until you turn it on).
- Settings import brings over the invite, duplicate and emoji automod rules
  and the automod timeout length.
- The automod rule preview checks invites, allowed link domains and emoji.

### Fixed
- The "Aegis is missing permissions" notice checked a fixed list that
  included View Audit Log (unused) and left out the ModMail thread
  permissions, so a fresh invite always looked incomplete. It now checks
  exactly what the invite asks for (top.gg review).
- Saving the Automod page now keeps per-rule exemptions set with
  `/automod exempt … rule:`, and the page says how to set them.

### Security
- Every Economy form needs a valid CSRF token and Manage Server, and balance
  adjustments have their own rate limit (10 a minute) on top of the usual
  form limit. A shop role at or above Aegis's or your highest role, or
  @everyone, is refused even if it is sent by hand.

## [1.2.3] - 2026-11-02

### In short

- A redesigned dashboard with a sidebar.
- An overview with the numbers that matter.
- New pages for modules, members and analytics.
- Test a message against your automod rules.
- Back up your settings and switch whole modules on or off.

Dashboard 1.2.3. A redesigned, module-based dashboard with a sidebar, new
pages for features that used to be slash-command only (including ModMail,
Incident Mode, Trust Score and the staff digest), member pages with quick
actions, analytics, a role-hierarchy fix, security hardening and many
usability improvements. Released alongside bot versions 3.6.2 and 3.7.0. No
new environment variables or OAuth scopes.

### Added
- **New layout.** Every server page has a sidebar: a server switcher at the
  top, then the modules grouped as General, Moderation, Community, Automation
  and Records. A top bar shows the server name and an account menu (your
  servers, what's new, log out). On a phone the sidebar becomes a drawer
  behind a Menu button. Everything works with the keyboard.
- **Overview:** stat cards (members, cases and warnings for 7 and 30 days,
  open tickets, pending appeals, active giveaways, automod hits), a 30-day
  cases chart, a card for every module with its on/off state, an Incident
  Mode card, and a setup checklist (missing permissions, configured channels
  Aegis can no longer see, logging or automod left off, and channels hidden
  from Aegis ahead of Discord's 2026-11-16 View Channel change).
- **New module pages.**
  - Autoresponders: add, switch on or off, delete, or switch all off at once
    (they are kept). Up to 50 per server.
  - Scheduled messages: post to a channel in 1 minute to 28 days, once or
    repeating (every 10 minutes to 28 days), optionally with an embed, and
    cancel pending ones.
  - Announcements: build an embed with a live Discord-style preview and post
    it. Announcements never ping anyone.
  - Giveaways: see running and finished giveaways, end one early or reroll a
    finished one.
  - Suggestions: pick the channel, filter by status, and approve, consider or
    deny with a staff note; the author is told by DM.
  - Ghost Watch: your own watch list, with Stop watching.
  - ModMail: settings (staff channel and role, staff-role ping, anonymous
    replies by default, reply prefix, greeting and close messages), open
    conversations, searchable transcripts with a viewer, and blocked members
    with Unblock and block-by-ID.
  - Staff digest: day, hour, time zone and channel, with a live preview of
    the last 7 days.
  - Incident Mode: start or end it, set its defaults and the auto-trigger,
    and read every past incident with its timeline.
  - Trust Score: a distribution chart of member scores (with a text table),
    the lowest-trust members, and the Trust Score settings.
  - Settings: every module with its state, plus Aegis's server-wide
    permissions.
- **Test a message** on the Automod settings page: paste text and see
  whether automod would catch it, which rule, and what it would do, using
  the saved rules. Nothing is posted or stored.
- **Members.** A member page with cases, warnings, notes and the Trust Score
  breakdown in one place, and quick actions (warn, time out, remove timeout,
  kick, ban). Each action needs the same Discord permission as the slash
  command, follows the role-hierarchy rule and is written to the Activity
  log. `/userinfo` links here.
- **Analytics:** joins and leaves, cases, warnings and automod hits per day,
  plus cases by type and by moderator and automod hits by rule.
- **Goodbye messages** next to Welcome, and **embeds** for both, built with
  the same builder and preview. A variables list (`{user}`, `{username}`,
  `{server}`, `{memberCount}` and its aliases) sits next to every text box.
- **Logging per event type:** each log category can go to its own channel;
  the rest use the main log channel.
- **Module switches and backup:** turn whole modules on or off, and export a
  server's settings as JSON and import them back (validated before anything
  is saved).
- **Finding things fast.** Ctrl/Cmd+K jumps to any page or server; a search
  page finds pages, members (by name or ID, including people who left) and
  cases; `?` opens a keyboard shortcuts list; `/` focuses the table filter;
  Ctrl/Cmd+S saves the form you changed. The server picker lists the server
  you opened last first.
- **Times and IDs.** Times show as "3 days ago" or "in 2 hours" with the
  exact time on hover and update while the page is open, and IDs have copy
  buttons, across cases, members, appeals, tickets, analytics, Incident
  Mode, Trust Score, giveaways, suggestions, Ghost Watch, scheduled messages
  and the Activity log.
- **Working with forms and tables.** An unsaved-changes bar with Reset and
  Save (and a warning before you leave with unsaved changes), notices as
  toasts, in-page confirmation for destructive buttons, filter boxes on
  tables, character counters, Enabled / Disabled badges on module pages, and
  10, 25, 50 or 100 cases per page.
- **Real avatars and server icons** from Discord, with no image when there
  is none.

### Changed
- Role pickers grey out roles you can't hand out and say why ("Aegis cannot
  assign" or "above your highest role"), and say which limit emptied the
  list when nothing can be picked.
- An empty channel list says whether the channels are hidden from Aegis or
  the server has no text channels.
- A form can't be sent twice, and a "Saved" notice shows once instead of
  repeating on reload.
- Disabled buttons and fields look disabled, and empty states explain what
  will appear there.
- When you are rate limited while sending a form, the page says nothing was
  saved.
- A server Aegis is not in links straight to adding Aegis.

### Fixed
- **Roles above your own could be handed out.** The verified role, the join
  role and role panel re-posts only checked Aegis's role position. They now
  also require the role to be below your highest role, checked on every
  request. The server owner may pick any role Aegis can assign; a role
  already saved can be kept while you change other settings.
- A role panel that hands out a role above yours can't be re-posted by you;
  its Re-post button says why.
- A saved role that had become greyed out was dropped silently the next time
  the form was saved; it now stays selected.
- Re-posting a role panel without picking a channel said Aegis couldn't see
  the channel; it now asks you to pick one.
- A database outage showed "Something went wrong" and could sign you out. It
  now shows "Database unavailable" and keeps you signed in.
- A form sent after your session ended now says nothing was saved and offers
  a Log in button.
- ModMail settings refuse @everyone as the staff role.

### Security
- Every new page and action has the same protections as the rest of the
  dashboard: sign-in, a CSRF token and same-origin check on every form, a
  live check that you may manage the server, the matching Discord permission
  for actions that need more than Manage Server, role-hierarchy checks, rate
  limits, size limits and an Activity log entry. Channels hidden from Aegis
  are never offered or accepted, and every length is checked against
  Discord's limits on the server.
- Session cookies are `__Host-aegis_dash` and `__Host-aegis_oauth` on the
  live site, so only this exact host over HTTPS can set them. They are still
  HttpOnly and SameSite=Lax. If you were signed in with the old cookie, you
  are moved to the new one and stay signed in.
- Every login starts a new session and deletes the old one.
- Requests with database-operator-like keys (`$where`, `user[$ne]`, dotted
  names) are refused before anything is read or saved, and failed form checks
  are written to the server log.
- Stricter page headers: no inline script or style, no `<base>` changes, no
  frames or workers, cross-origin isolation, and images only from this site,
  inline data images and `https://cdn.discordapp.com`. Avatar hashes are validated before a URL
  is built.

## [1.2.2] - 2026-10-30

### In short

- Clearer wording on the login page about how permissions are checked.
- Fixed "Add Aegis" getting stuck on "Opening Discord app".
- Fixed a channel picker bug.

Dashboard 1.2.2. Wording and one hidden-channel fix; no new environment
variables, Discord intents or OAuth scopes.

### Changed
- The login page says exactly how permissions are checked: every page checks
  for Manage Server or Administrator, using a server list re-read from Discord
  at least every 10 minutes. It also says that changes are recorded on the
  Activity page for 180 days, and links the privacy policy and terms.
- Dashboard pages share the site's updated footer, which now links Security,
  Report a problem and this changelog.

### Fixed
- **"Add Aegis" could hang on "Opening Discord app".** The buttons under
  "Servers without Aegis" now open Discord's https authorize page with the
  server already chosen (`guild_id` and `disable_guild_select=true`) and
  `integration_type=0`, so Discord adds the bot to that server instead of
  starting its app hand-off. Each server also has a Copy link button, with a
  note on continuing in the browser if Discord's app prompt stalls and on
  refreshing the list once Aegis has joined.
- A real channel named `___hidden___` was left out of the channel pickers and
  reported as hidden. Only channels Discord marks as hidden (its
  `CHANNEL_OBFUSCATED` flag) are treated that way now.

## [1.2.1] - 2026-10-30

### In short

- Handles channels Discord hides from Aegis.
- Fixed the starboard emoji field.
- Fixed saving a full blocked-words list.

Dashboard 1.2.1. Fixes from the review of 1.2.0, and handling for Discord's
channel obfuscation. No new environment variables or Discord intents are
needed.

### Changed
- **Hidden channels:** channels Discord hides from Aegis (it lacks View
  Channel, so Discord sends them as `___hidden___`) are no longer offered in
  any channel picker. A saved log, welcome, transcript, starboard, verification
  or role panel channel that became hidden gets a warning on its page: "Aegis
  can't see the saved … channel. Give Aegis the View Channel permission there,
  or pick a new one." Picking a hidden channel is refused with the same advice.
  Hidden channels already in an exempt or ignored list stay ticked, labelled as
  hidden, so saving the form does not drop them.

### Fixed
- **Starboard emoji:** the emoji field accepted an emoji followed by other
  text, such as `⭐1`. The whole value must now be one emoji (keycaps, flags,
  skin tones and joined emoji such as 👨‍👩‍👧‍👦 included) or a custom emoji
  written as `<:name:id>`.
- **Blocked words:** a list at the advertised maximum (500 words of 100
  characters) could not be saved: the text box stopped at 30,000 characters
  and the form was refused as too large. The box now takes the full list, and
  the automod settings form accepts up to 512 KB, enough for a full list in any
  script. Every other dashboard form keeps the 32 KB limit.

## [1.2.0] - 2026-10-29

### In short

- The first dashboard: log in with Discord.
- See cases and warnings, and open each case.
- Change your server's settings from the web.
- Works on phones.

Dashboard 1.2.0, the first release. It is off on any copy of Aegis until
`DISCORD_CLIENT_SECRET` and `DASHBOARD_SESSION_SECRET` (at least 32 characters)
are set; until then every `/dashboard` page says "not configured". Setup steps
are in `DEPLOYMENT.md` under Web dashboard. No new environment variables or
Discord intents are needed.

### Added
- **Login:** "Log in with Discord" through OAuth2, asking only for the
  `identify` and `guilds` scopes. A login is refused if Discord does not grant
  both. The login must finish within 10 minutes.
- **Sessions:** a login lasts 7 days, then you log in again. Sessions are stored
  in MongoDB (`dashboardsessions`) and removed by a TTL index when they expire.
  Log out ends the session at once.
- **Server picker:** lists the servers where you are the owner or have Manage
  Server or Administrator and Aegis is a member. Servers you manage without
  Aegis get an "Add Aegis" invite link with that server preselected. The list
  is re-read from Discord when it is more than 10 minutes old, or when you
  press "Refresh the list".
- **Permission re-check:** every server page and every save asks the bot,
  live, whether you are still the owner or hold Manage Server or Administrator.
  Losing the role locks you out on the next request, not at the next login.
- **Overview:** cases and warnings in the last 7 and 30 days, the 10 most recent
  cases and warnings, open tickets (count and the 10 newest, with who claimed
  them) and the number of pending ban appeals.
- **Cases:** cases and warnings in one list, newest first, 25 per page. Filter
  by type (warn, kick, ban, timeout, untimeout, unban, clearwarnings, purge,
  lock, unlock), by member ID, by moderator ID, or by text in the reason; a
  pasted mention works as an ID.
- **Case page:** shows the reason, details, proof attachment and revoked state.
  Edit the reason (up to 512 characters) through the same `editCaseReason()`
  function `/case edit` uses, or revoke the case or warning. Both are posted to
  the server's log channel with your mention when logging is on.
- **Settings**, one page per section. Channels and roles are checked against
  what the bot can see, and roles must be ones the bot can assign. Each save is
  posted to the log channel.
  - Logging: on or off, the log channel, and the seven event categories
    (moderation actions, joins, leaves, message edits, message deletes, role
    changes, channel events).
  - Escalation: on or off, up to 8 steps (a warning count from 1 to 100 that
    triggers a timeout of up to 28 days, a kick or a ban), and how many days a
    warning counts (0 to 365, 0 = never expires).
  - Automod: on or off and the action (delete, warn or timeout) for blocked
    words, links, mass mentions (with a threshold), spam (messages per time
    window) and caps (with a threshold), plus the blocked word list and the
    exempt roles and channels.
  - Welcome: on or off, channel, message (up to 1,000 characters, with a
    preview) and a role given on join.
  - Tickets: log channel, auto-close after a number of idle hours (0 = off, up
    to 30 days) and transcript logging.
  - Verification: on or off, the verified role, button or CAPTCHA mode, and
    kicking members still unverified after a number of minutes (0 = off, up to
    7 days).
  - Starboard: on or off, channel, emoji, star threshold, whether self-stars
    count, and ignored channels and roles.
- **Phone layout:** every page fits screens 360 to 414px wide without
  scrolling sideways, and the page edges and header keep clear of notches and
  rounded corners.
- **Phone layout:** case lists on the overview and Cases pages turn into one
  card per case, each line labelled (when, action, member, moderator, reason),
  instead of a table you scroll sideways. Every column is shown, the moderator
  included. On touch screens the action link that opens a case is 44px tall.
- **Phone layout:** overview numbers sit two to a row. Filter, Save, Revoke
  and pager buttons are full width or share the row, and the Revoke and Refresh
  forms have space below them.
- **Phone layout:** text fields, number fields, lists and the reason box use
  16px text on small and touch screens, so iOS Safari does not zoom in when you
  tap them.
- **Phone layout:** settings boxes have less padding and can no longer be
  pushed wider than the screen, and long IDs on the case page wrap.
- **Automod word list and exemptions:** edit the blocked word list (one word or
  phrase per line, 2 to 100 characters each, up to 500) and tick the roles and
  channels that skip automod. Same rules and storage as `/automod words` and
  `/automod exempt`.
- **Starboard emoji and ignore lists:** set the emoji (one Unicode emoji or a
  custom `<:name:id>` emoji) and tick the channels and roles the starboard
  ignores, as `/starboard emoji` and `/starboard ignore` do.
- **Appeals page:** ban appeals by status (pending, approved, denied, expired
  or all), 25 per page, with the member, who banned them and their statement.
  Each appeal has its own page with the ban reason and full statement.
- **Appeal review:** approve or deny a pending appeal with an optional note (up
  to 512 characters). It runs the same code as `/appeal review`: approving
  unbans the member, and either decision is sent to them by DM. The decision is
  posted to the log channel. Needs Ban Members, like the slash command.
- **Panels page:** post the ticket panel (channel, staff role, title and
  description, as `/ticket setup`), post the verification panel (channel, role,
  button or CAPTCHA, auto-kick, title and description, as `/verify setup`), and
  re-post any saved role panel to the same or another channel. Earlier Aegis
  panels of the same kind in the channel are removed first, as the slash
  commands do. Ticket panels need Manage Channels; verification and role panels
  need Manage Roles.
- **Set up verification from the dashboard:** when `/verify setup` has never
  been run, the Verification settings page explains what is missing and links
  to the Panels page, where posting the panel turns verification on.
- **Revoke and unban:** revoking a ban case can also lift the ban in Discord.
  It goes through the same code as `/unban`, which records an unban case and
  posts it to the log channel. Needs Ban Members.
- **Activity page:** every change made through the dashboard for a server: who,
  when, what (settings section, case, appeal or panel) and which fields changed
  from what to what. Entries are kept for 180 days.
- **Case page links:** "Their history" next to the member opens the Cases list
  filtered to them.
- **Version label:** the dashboard version is shown at the bottom of each page.

### Changed
- The server menu now has Overview, Cases, Appeals, Panels, Settings and
  Activity.
- The overview's pending appeals count links to the Appeals page instead of
  pointing at `/appeal`.
- Automod and Starboard settings pages save every field of their section; the
  "edited with `/automod`" and "set with `/starboard`" notes are gone.
- Channel and role lists for exemptions and ignore lists are checkbox lists
  read from the bot's server cache. Saved IDs Aegis cannot see (for example a
  voice channel exempted with `/automod`) stay listed as "Unknown" and stay
  saved unless you untick them.
- Revoking a case looks it up first, so a mistyped case ID gets a 404 page.
- Approving or denying an appeal, and revoking, ask for confirmation first when
  JavaScript is on.
- `/appeal review` and the dashboard share one `reviewBanAppeal()` function;
  `/unban` and the dashboard share `unbanMember()`; `/ticket setup` and the
  dashboard share `postTicketPanel()`.

### Fixed
- `/dashboard/changelog` showed nested list items (such as the settings
  sections) run together into one line with a literal " - " between them. They
  are now a nested list.
- An appeal can no longer be decided twice when two moderators review it at
  the same moment; the second one is told it was already reviewed.

### Security
- **CSRF:** every form carries a token tied to your session (an HMAC of the
  session ID), checked on every POST. POSTs whose `Origin` header is not the
  dashboard's own origin are refused.
- **OAuth state:** the state sent to Discord is checked against a signed,
  short-lived cookie on the callback.
- **Rate limits** per client: 20 login requests, 30 form posts and 240 page
  loads a minute. Over the limit you get a 429 page with `Retry-After`. The
  counters are kept in MongoDB, so they hold across restarts and machines.
- **Cookies** are `HttpOnly`, `SameSite=Lax`, scoped to `/dashboard`, signed
  with `DASHBOARD_SESSION_SECRET`, and `Secure` whenever the redirect URI is
  https. Rotating the secret signs everyone out.
- **Hashed session IDs:** session IDs are 32 random bytes; the database keeps
  only their SHA-256 hash, so reading the database alone is not enough to reuse
  a cookie.
- **Logout** deletes the session and asks Discord to revoke the access token.
  The session also stores that token so the server list can be refreshed.
- **No caching or indexing:** dashboard pages are sent with
  `Cache-Control: no-store`, `X-Robots-Tag: noindex, nofollow` and a `noindex`
  meta tag, and `robots.txt` disallows `/dashboard`.
- Forms are size-limited (32 KB, 200 fields). Text you enter is escaped in the
  pages, and `@everyone` and `@here` are defused in log messages.
- **Extra permission checks:** actions whose slash command needs more than
  Manage Server check that permission live too: Ban Members for appeal reviews
  and unbans, Manage Channels for the ticket panel and Manage Roles for the
  verification and role panels. Owners and Administrators always pass. Pages
  say which permission is missing before you try.
- Rate-limit records store a SHA-256 hash of the client address, not the
  address, and are removed by a TTL index a minute after their window ends.
- Every new form carries the CSRF token and goes through the same origin check,
  form size limits and escaping as the existing ones.

### Known limitations
- Role panels can only be re-posted from the dashboard. Creating a role panel,
  or changing its roles, is still `/rolepanel create`.
- The automod exemption and starboard ignore lists offer text and announcement
  channels only. Other channel types can still be added with `/automod exempt`
  and `/starboard ignore`, and the dashboard keeps them.
- Revoking a timeout case does not lift the timeout in Discord; use
  `/removetimeout` for that.
- The Activity page lists dashboard changes only. Changes made with slash
  commands appear in the server's log channel, not there.
- Rate limits key on the `Fly-Client-IP` header, falling back to the socket
  address. That header is only trustworthy behind Fly.io's proxy; on another
  host a client could set it. If MongoDB cannot be reached, the counters fall
  back to memory for that process until it is back.
- Revoking the Discord token at logout is best effort: if Discord does not
  answer within 5 seconds, the session is still ended but the token lives until
  it expires.
- Panel posting, appeal review and revoke-and-unban have automated tests with a
  fake bot; they act on Discord only in a live server.
