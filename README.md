# Thalor

> **Formerly Aegis.** The bot was renamed to Thalor. Slash commands, environment variables (`AEGIS_*`), stored data and the web address are unchanged.

> **Node.js, not Deno:** despite the old `AegisDeno` name, Thalor is a Node.js 22 app (TypeScript, discord.js v14, Express, MongoDB).

Thalor is a moderation bot for Discord, run from slash commands. It handles
warnings, timeouts, bans and the case log behind them, plus automod, Incident
Mode for raids, ban appeals, ModMail, tickets, verification, logging, a staff
watchlist and an explainable per-member Trust Score. Server managers can also
review cases and change settings in a web dashboard.

| | |
| --- | --- |
| Website | https://aegis-d7af.fadehost.app |
| Add to Discord | the **Add to Discord** button on the website |
| Command reference | https://aegis-d7af.fadehost.app/commands |
| Web dashboard | https://aegis-d7af.fadehost.app/dashboard |
| Docs and FAQ | https://aegis-d7af.fadehost.app/docs |
| Status | https://aegis-d7af.fadehost.app/status |
| Why Thalor | https://aegis-d7af.fadehost.app/why |
| Roadmap | https://aegis-d7af.fadehost.app/roadmap |
| Support server | https://discord.gg/kyRXD5S89N |
| Security | https://aegis-d7af.fadehost.app/security (report privately, see [`SECURITY.md`](./SECURITY.md)) |
| Current version | bot 4.8.0, dashboard 3.1.0, website 1.0.0 |

> **Self-hosting and the source.** Thalor is closed source. Copying, modifying, redistributing
> or running your own copy, public or private, needs written permission from
> the maintainer (see [Licence](#licence), the [`LICENSE`](./LICENSE) file and
> section "Source code and licence" of the
> [Terms](https://aegis-d7af.fadehost.app/terms#source)). Using the bot in your server
> does not give you any rights to the code, name or branding. Want to build a
> bot like it? The plugin framework Thalor runs on is open source (MIT) as
> [MythicalPluginMk3](https://github.com/watispro1/MythicalPluginMk3).

## Contents

- [What it does](#what-it-does)
- [Permissions](#permissions)
- [Running it yourself](#running-it-yourself)
- [Deploying to FadeHost](#deploying-to-fadehost)
- [Development and tests](#development-and-tests)
- [Project documents](#project-documents)
- [Licence](#licence)

## What it does

Every command, option and permission is listed on the
[commands page](https://aegis-d7af.fadehost.app/commands), which is generated from the
command definitions in `src/commands`, so it always matches what the bot
registers. In short:

**Moderation.** `/warn`, `/timeout`, `/kick`, `/ban` and `/unban` check role
hierarchy, ask for confirmation and write a numbered case. The `reason` option
suggests presets but takes any text, and `proof` attaches a screenshot to the
case. `/warn`, `/timeout` and `/ban` show an Undo button for five minutes; undo
reverses the action and marks the case revoked. `/ban duration:7d` makes a
temporary ban that Thalor lifts on its own, and `/timeout custom_duration:` takes
any length up to 28 days (`90m`, `1d 12h`, `2 weeks`). Also `/purge` (filters for
bots, humans, links, images, embeds, a user or a keyword, with a preview),
`/lock` (a channel, a category or the whole server, optionally timed),
`/slowmode` (optionally timed with `for:`, then restored), `/softban`,
`/temprole`, `/nickname`, `/note`, `/case`, `/infractions` and `/modhistory`.
`/case user` filters a member's cases by action or hides revoked ones.
`/massban` bans up to 50 pasted user IDs at once for raid clean-up, with the
same hierarchy checks as `/ban`, a confirmation and one case per ban (no DMs
or appeal codes). The Member Joined log flags new accounts, missing avatars and
members returning with earlier cases, as hints for staff.
`/escalation` turns a number of warnings into a timeout, kick or ban, and can
ignore warnings older than a set number of days.

**Automod.** Blocked words, links, mass mentions, message rate and caps, each
with its own action (delete, delete and warn, delete and timeout), plus role and
channel exemptions. Members with Administrator or Manage Server are never
automodded. After automod warns or times out a member, their further hits in
the next 60 seconds are deleted without another penalty or log entry, so one
burst counts once.

**Incident Mode.** `/incident start` handles a raid in one step: slowmode,
lockdown, a join gate that times out or kicks brand-new accounts, and paused
invites. Every change is recorded and restored exactly when it ends, by hand
(`/incident end`) or on its timer, even across restarts, and a report goes to
the mod log. `/incident auto` can start it when many accounts join at once.

**Trust Score.** `/trust user` gives a member a 0 to 100 score with every
factor explained: account age, time in the server, verification, active days,
warnings and cases by severity and recency, automod hits and Incident Mode
join-gate flags. The embed shows a ten-square bar coloured by band (Trusted
80+, Established 60+, Neutral 40+, Low trust 20+, High risk below). Only counts
and timestamps are inputs, never message content. `/trust config` picks a
preset (strict, balanced, lenient) and a low-trust threshold, and can
optionally give low-trust members a role on join, limit link filtering to them,
or have Incident Mode gate them.

**Ban appeals.** `/ban` DMs the member a code like `AGS-K7X2`. They file an
appeal with `/appeal submit` from any server Thalor shares with them; staff
review it with `/appeal list|view|review` or in the dashboard, and approving it
unbans them.

**Watchlist.** `/watchlist add` quietly watches a member and DMs the moderator
when they post, edit or delete a message, join or leave, have their roles
changed or join voice, depending on the events picked. Alerts can also go to a
staff channel. The member is not told. An alert only reaches a watcher who
still has Moderate Members and can view the channel it came from, and copies
posted to a staff channel leave out text from private channels.

**ModMail.** Members DM Thalor to reach a server's staff; each conversation
becomes a private thread (or forum post) where staff reply, anonymously if
they like (`/modmail setup|reply|close|block|unblock|snippet`). Closed
transcripts are kept for 90 days and can be read in the dashboard.

**Mod reports.** `/modreport` shows the last 24 hours or 7 days in four views:
overview, top offenders, moderator activity and automod hits. `/modstats` and
`/activitysummary` give simpler counts, and `/digest setup` posts a weekly staff
digest.

**Economy (Beta).** In open beta: free for every server and on by default
(a server manager can turn it off with `/economy toggle`).
Members earn coins with `/daily` (streak bonus), `/weekly`, `/work` (10 work
levels, each adding pay), `/crime` and daily bank `/interest` (capped), keep
them in a wallet or a bank (`/deposit`, `/withdraw`), send them with `/pay`
(tenure, daily limit, optional tax) and spend them in a `/shop` that sells
collectibles, roles (never ones with staff permissions) and consumable effects
used with `/use`: rob shields and timed work boosts. Optional extras, each off
until staff turn them on with `/economy risk`: `/gamble` (coinflip, dice,
slots, with fixed house edges, bet limits and a daily loss cap) and `/rob`
(wallet only, cooldowns, minimum wallets, protection after a robbery, fines
removed from circulation). `/balance` shows levels and badges, `/profile` a
weekly summary, `/transactions` shows your own history privately, and `/leaderboard` never pings. Staff tune it
with `/economy config` and `/economy risk`, see `/economy stats`, adjust
balances with `/economy give|take|reset` (posted to the mod log) and manage
everything on the dashboard's Economy page. Cooldowns are stored in MongoDB and
every balance change is a single atomic update with its checks in the query,
so coins can't be spent twice, claimed twice or pushed past the limits. Money
is always whole coins. New slash commands need `npm run deploy` once.

**Everything else.** Logging to a channel (`/logging`), tickets with claim,
inactivity auto-close and HTML transcripts (`/ticket`), button or math-captcha
verification with optional auto-kick (`/verify`), role panels as buttons or a
dropdown (`/rolepanel`), auto-responders, a starboard, giveaways with booster
bonus entries, button polls that close on a timer, suggestions with
Approve/Deny/Consider, welcome messages, personal reminders that can repeat
(`/remindme`, or **Remind Me About This** on any message) and scheduled channel
posts (`/automation`). Timed actions are
stored in MongoDB and restored after a restart. Starboard posts, ModMail relays
and ticket transcripts leave out media Discord flags as explicit, gore or
self-harm unless the channel is age-restricted (`/config media-safety`).

**Web dashboard.** At [`/dashboard`](https://aegis-d7af.fadehost.app/dashboard),
people with Manage Server or Administrator log in with Discord (`identify` and
`guilds` scopes only) to see a server overview with a first-run Get started
checklist and recent activity, browse and filter cases, edit a reason or revoke
a case, review ban appeals, read ModMail transcripts and Incident Mode reports,
post the ticket, verification and role panels, and change logging, escalation,
automod, Trust Score, welcome, ticket, verification, starboard, economy and
community settings. An Activity page shows who changed what, a Mod team page
shows each moderator's actions by type, a Votes page shows top.gg vote bonuses
and streaks (with the server's vote bonus switch), and Search settings finds any
setting by name. Everything it does is also available as a slash command.

What the bot and dashboard store, and for how long, is in the
[privacy policy](https://aegis-d7af.fadehost.app/privacy). The rules for using them
are in the [terms of service](https://aegis-d7af.fadehost.app/terms).

## Permissions

The invite asks for exactly what the commands use, computed from each
command's declarations: permissions integer **`1460691659830`**. Administrator
and View Audit Log are never requested.

| Permission | Why |
|---|---|
| View Channel, Send Messages, Embed Links, Read Message History | Reading and posting where Thalor works; purge, starboard, transcripts |
| Manage Roles | `/lock` and Incident Mode lockdowns (they change @everyone's override), ticket members, verification, role panels, welcome, low-trust and shop roles |
| Manage Channels | `/slowmode`, Incident Mode slowmode, ticket channels |
| Manage Messages | `/purge`, automod deletes |
| Moderate Members | Timeouts (`/timeout`, automod, escalations, the join gate) |
| Kick Members, Ban Members | `/kick`, `/ban`, `/unban`, appeals, escalations, verification auto-kick |
| Manage Nicknames | `/nickname` |
| Attach Files | Ticket transcripts |
| Create Private Threads, Send Messages in Threads, Manage Threads | ModMail threads |
| Manage Server | Discord AutoMod rules (`/automod discord`), which Discord only lets apps with Manage Server create, and Incident Mode's "pause invites" |

A lock needs **Manage Roles** (shown as *Manage Permissions* in a channel's
settings), plus View Channel and Send Messages in that channel, not Manage
Channels. Members running `/lock` need Manage Channels. `/diagnostics` lists
anything Thalor is missing. Servers that added Thalor before the invite included Manage Server can give
its role Manage Server, or open the invite again to grant it. The full table is on the
[docs page](https://aegis-d7af.fadehost.app/docs#permissions-bot).

## Running it yourself

Thalor is **not open source** (see [Licence](#licence)). Running your own copy,
public or private, needs written permission from the maintainer; ask in the
[support server](https://discord.gg/kyRXD5S89N). To build your own bot
instead, start from [MythicalPluginMk3](https://github.com/watispro1/MythicalPluginMk3),
the MIT-licensed framework Thalor's plugins use. With permission, you need:

- Node.js 22 or newer (`engines` in `package.json`; CI and the Docker image use 22).
- A MongoDB database (Atlas or local).
- A Discord application with a bot user. Under **Bot** in the Developer Portal,
  turn on the Server Members and Message Content intents; the bot requests
  both. The Presence intent is not needed.

```bash
git clone https://github.com/watispro1/aegis-discord-bot.git
cd aegis-discord-bot
npm ci
cp .env.example .env
```

Fill in `.env`. Every variable the code reads:

| Variable | Required | What it does |
| --- | --- | --- |
| `DISCORD_TOKEN` | yes | Bot token. At startup every variable is checked and the bot exits with one error listing everything missing or invalid. |
| `DISCORD_APPLICATION_ID` | yes | Application (client) ID. Also used to build the invite link and as the dashboard's OAuth client ID. |
| `MONGO_URI` | yes | MongoDB connection string, e.g. `mongodb+srv://user:password@cluster/db`. |
| `DISCORD_TEST_GUILD_ID` | no | Register commands to one server only (instant, for testing). Leave empty for global commands. |
| `DISCORD_CLEAR_GUILD_IDS` | no | Comma-separated server IDs whose guild-scoped commands are cleared at startup, so a command does not appear twice after testing. |
| `BOT_OWNER_IDS` | no | Comma-separated user IDs allowed to run `/developer` and `/sync`. When neither this nor `DISCORD_OWNER_ID` is set, the original owner ID `1320058519642177668` is used. |
| `DISCORD_OWNER_ID` | no | Legacy single owner ID; added to `BOT_OWNER_IDS`. |
| `BOT_ENV` | no | `development`, `test` or `production` (the default when unset or unknown). Takes precedence over `NODE_ENV` for the development rules: in `development` or `test`, AegisDB may run without `AEGIS_BACKEND_SECRET` (and accepts requests without it), and the startup summary logs the mode. Any other value is treated as production and logged as a warning. |
| `METRICS_SECRET` | no | Turns on `GET /metrics` (off and answering 404 when unset or shorter than 16 characters): server, member, shard and command counts, Discord refusals and unexpected errors, per command, since the process started. Send the secret as `Authorization: Bearer <secret>` or `x-metrics-secret`. JSON by default, Prometheus text with `?format=prometheus`. No server names, user IDs or error text. |
| `LOG_LEVEL` | no | `debug`, `info` (default), `warn` or `error`. |
| `LOG_FORMAT` | no | `json` (one JSON object per line, no colours) or `pretty`. Defaults to `json` when `NODE_ENV=production`, else `pretty`. |
| `SITE_URL` | in production | Public origin of the website, no trailing slash. Used for canonical URLs, Open Graph tags, `sitemap.xml` and `security.txt`. |
| `PORT` | no | Website port. Defaults to 3000; FadeHost uses 8080. |
| `BOT_INVITE_URL` | no | Base invite URL (must be an https discord.com link, otherwise it is ignored); the client ID, computed permissions, scopes and `integration_type=0` are added to it. |
| `SUPPORT_SERVER_URL` | no | Support server link shown on the website, legal pages and the bot's Support buttons. Defaults to https://discord.gg/kyRXD5S89N. |
| `JOIN_WELCOME` | no | Set to `off` to stop the one-time "Thanks for adding Thalor! Run /help" message Thalor posts when it joins a server. On by default. |
| `CONTACT_EMAIL` | no | Email shown on the terms and privacy pages. Without it they point to the support server and GitHub issues. |
| `DISCORD_CLIENT_SECRET` | for the dashboard | OAuth2 client secret from the Developer Portal. |
| `DASHBOARD_SESSION_SECRET` | for the dashboard | At least 32 characters; signs session cookies and CSRF tokens. Generate with `openssl rand -hex 32`. |
| `DASHBOARD_REDIRECT_URI` | no | Must match a redirect under OAuth2 in the Developer Portal. Defaults to `https://aegis-d7af.fadehost.app/dashboard/callback`; locally use `http://localhost:3000/dashboard/callback`. |
| `TOPGG_TOKEN` | no | top.gg API token (top.gg > your bot > Edit > Webhooks/API). Posts the server count when the bot is ready and about every 30 minutes, backing off on errors and on 429. Unset: posting is off (one log line). |
| `TOPGG_WEBHOOK_AUTH` | no | Shared secret for the top.gg vote webhook (`POST /webhooks/topgg`). It must equal the Authorization value set on top.gg. The webhook answers 503 until it is set. |
| `TOPGG_VOTE_COINS` | no | Voter perk: coins per top.gg vote, claimed with the **Claim here** button on `/vote` in one server with the economy on. Vote streaks add 10% of this per vote in a row, up to +50%. Default 200; `0` turns the perk and the streak bonus off (votes and streaks are still recorded for `/vote`). Servers can turn bonuses off with `/economy config vote_bonus:false`. |
| `TOPGG_VOTE_WEEKEND_MULTIPLIER` | no | Multiplies the voter perk on top.gg weekends (Friday to Sunday, as top.gg reports it). Default 2; `1` turns the weekend bonus off; at most 5. |
| `DISCORD_PREMIUM_SKU_ID` | no | Discord Monetization SKU for Thalor Premium ($4.99/month). With it (and `DISCORD_APPLICATION_ID`) Premium can be bought as a Discord in-app subscription ("Subscribe in Discord"). |
| `STRIPE_SECRET_KEY`, `STRIPE_PUBLISHABLE_KEY`, `STRIPE_PRICE_ID`, `STRIPE_WEBHOOK_SECRET` | no | Stripe web checkout for Thalor Premium ("Pay on the website"), sold alongside the Discord subscription. It turns on only when all four are set and valid; a missing or malformed one keeps it off and never stops the bot. See DEPLOYMENT.md. |

The dashboard stays off, and `/dashboard` says so, until `DISCORD_CLIENT_SECRET`
and a long enough `DASHBOARD_SESSION_SECRET` are both set.

Then:

```bash
npm run dev                 # run from source with tsx
npm run build && npm start  # compiled
```

Slash commands are registered every time the bot starts. The website and the
dashboard are served by the same process.

### top.gg

Thalor posts its server count to top.gg when `TOPGG_TOKEN` is set, and takes
vote webhooks at `/webhooks/topgg` when `TOPGG_WEBHOOK_AUTH` is set. To set up
the webhook:

1. Generate a secret, for example `openssl rand -hex 32`, and set it as
   `TOPGG_WEBHOOK_AUTH` on FadeHost (then redeploy or restart).
2. On top.gg open your bot, then Edit > Webhooks.
3. Webhook URL: `https://aegis-d7af.fadehost.app/webhooks/topgg`.
4. Authorization: the same secret as `TOPGG_WEBHOOK_AUTH`. Save.
5. Press Test. The log shows `top.gg webhook: test vote received`; test votes
   are never stored and earn nothing.
6. Vote once yourself: you get a thank-you DM (if your DMs are open), and
   `/vote` shows the vote, the cooldown, your streak and the perk, with a
   **Claim here** button in a server whose economy is on.

What members get:

- **Bonus.** Each vote earns one bonus, claimed with the **Claim here** button
  on `/vote` (only the voter can press it, and it pays once). `/vote` never
  claims by itself. Staff can turn bonuses off for their server with
  `/economy config vote_bonus:false` while keeping the economy on.
- **Streaks.** A vote within 24 hours of being able to vote again continues
  the streak and adds 10% of the base bonus per vote in a row, up to +50%.
- **Reminders.** `/vote reminder:on` DMs the member when they can vote again
  (12 hours after each vote); `/vote reminder:off` stops it. A scan every 5
  minutes sends due reminders, so they survive restarts. Three undelivered DMs
  in a row turn reminders off.

The older address `/api/topgg/webhook` is deprecated: it still works, but the
first vote that arrives there after each start logs a warning. Point the
listing at `/webhooks/topgg`. A repeated delivery of the same vote is recorded
once. Each vote stores the voter's ID, the time, the vote count, the streak and
whether the bonus was claimed, and the row is deleted 90 days after the last
vote. The reminder setting is a separate row, deleted when reminders are
turned off or 90 days after the member's last vote or change.

## Data storage

**MongoDB is the authoritative store** in production: everything the bot and the
dashboard read and write lives there.

**AegisDB** (`src/database/aegisDb`, a TypeScript key-value engine with a
write-ahead log) is an optional secondary store, off by default. When turned on
it runs inside the bot process, and the bot mirrors moderation cases, warnings and config snapshots into it after each
MongoDB write succeeds, calling it directly rather than over HTTP. If AegisDB is
unavailable the bot keeps working: mirror writes are retried briefly and then
dropped, MongoDB still has everything, and the status page shows AegisDB as
degraded. Its data directory is `AEGIS_DB_PATH` (default `./data/aegis-db`); see
[`DEPLOYMENT.md`](./DEPLOYMENT.md) for its settings and backups.

AegisDB is off unless `AEGIS_DB_ENABLED=true`: by default the bot opens no engine,
mirrors nothing and keeps everything in MongoDB alone, which saves the engine's
memory on small hosts (production runs this way). Set `AEGIS_DB_ENABLED=true` (and
`AEGIS_BACKEND_SECRET` outside development) to turn the mirror on.

## Deploying to FadeHost

Thalor runs on FadeHost's free plan at https://aegis-d7af.fadehost.app. FadeHost
runs uploaded code: the zip from `scripts/fadehost-bundle.sh`, which is the
tracked files plus a prebuilt `dist/` (build command `echo prebuilt`, start
command `npm start`, `PORT=8080`, AegisDB in `/data/aegis-db`). Pushes do not
deploy; upload the zip and press Deploy on FadeHost. The old Fly.io
configuration was removed in 4.5.0.

[`DEPLOYMENT.md`](./DEPLOYMENT.md) (including the Web dashboard section),
[`OPERATIONAL.md`](./OPERATIONAL.md) and
[`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md) have more detail.

## Development and tests

```bash
npm run typecheck              # tsc --noEmit
npm run test:unit              # unit tests only (node:test via tsx)
npm run test:coverage          # unit tests with a coverage report (coverage/lcov.info + summary)
npm test                       # unit tests, build, then a smoke test of every web route
npm run check:versions         # package.json, src/version.ts, README and changelogs agree
npm run lint:install           # once: install ESLint/Prettier into tools/lint
npm run lint                   # ESLint (type-aware typescript-eslint)
npm run format:check           # Prettier check (the codebase is not mass-formatted yet)
npx tsx scripts/smoke-web.ts   # the smoke test on its own (after a build)
npx tsx scripts/audit-site.ts  # links, ids, heading count, unstyled classes, dead CSS
npm run preview:site           # static copy of the site in dist/site
```

CI runs `npm ci`, the version check, lint, the typecheck, `npm test` and the
coverage summary on Node 22 for every push and pull request. Lint lives in
`tools/lint` with its own lockfile because typescript-eslint needs the
TypeScript 6 API and the app builds with TypeScript 7. See [`CONTRIBUTING.md`](./CONTRIBUTING.md) before opening a pull
request: contributions are made under its contributor terms (licensed to the
owner, no open-source grant), and user-facing changes need a changelog entry.

The website lives in `src/web/`: pages are TypeScript template strings rendered
by Express, with no framework and no build step for the front end.

- `pages/`: page bodies, one module per page (`home.ts`, `commands.ts`,
  `docs.ts`, `legal.ts` for terms, privacy and security, ...); `pages/index.ts`
  re-exports them. `layout.ts`: the shared shell, nav and footer.
- `content.ts`: feature and FAQ copy. Every claim there should trace back to a
  command in `src/commands`.
- `catalog.ts`: builds the command reference from the registered command
  definitions, so `/commands` cannot drift from the bot.
- `changelog.ts`: parses `CHANGELOG.md` and `DASHBOARD_CHANGELOG.md` for
  `/changelog`, `/dashboard/changelog` and `/changelog.xml`.
- `notFound.ts` (404 suggestions), `wellKnown.ts` (`security.txt`).
- `theme/` (stylesheet, split by area and joined in `theme/index.ts`),
  `client/` (small progressive-enhancement script, one IIFE split into parts),
  `assets.ts` (favicon, social image, manifest).
- `dashboard/`: the web dashboard (OAuth, sessions, validation; `views/` has
  one module per page and `routes/` one module per group of routes).

## Project documents

- [`CHANGELOG.md`](./CHANGELOG.md): bot releases (also at
  https://aegis-d7af.fadehost.app/changelog and as an Atom feed at `/changelog.xml`).
- [`DASHBOARD_CHANGELOG.md`](./DASHBOARD_CHANGELOG.md): dashboard releases
  (https://aegis-d7af.fadehost.app/dashboard/changelog).
- [`CONTRIBUTING.md`](./CONTRIBUTING.md): setup, branches, sign-off, tests and
  changelog rules.
- [`SECURITY.md`](./SECURITY.md): how to report a vulnerability privately
  (short version at https://aegis-d7af.fadehost.app/security).
- [`CODE_OF_CONDUCT.md`](./CODE_OF_CONDUCT.md): Contributor Covenant 2.1.
- [`DEPLOYMENT.md`](./DEPLOYMENT.md), [`OPERATIONAL.md`](./OPERATIONAL.md) and
  [`TROUBLESHOOTING.md`](./TROUBLESHOOTING.md): deploying, running and fixing
  the bot.
- [`server.md`](./server.md): a guide to the official support server: its
  channels, rules, roles, how to get help and report bugs.
- [`LICENSE`](./LICENSE): the proprietary licence.
- [Terms of Service](https://aegis-d7af.fadehost.app/terms) and
  [Privacy Policy](https://aegis-d7af.fadehost.app/privacy).

## Licence

Proprietary, all rights reserved. The full text is in [`LICENSE`](./LICENSE),
and `package.json` says `"license": "UNLICENSED"`, npm's marker for code that
is not offered under any licence. The source is public to read on GitHub, but
it is not open source: copying, modifying,
redistributing or running your own copy, public or private, needs written
permission from the maintainer, as section "Source code and licence" of the
[Terms](https://aegis-d7af.fadehost.app/terms#source) says. Ask in the
[support server](https://discord.gg/kyRXD5S89N).

The plugin framework is the exception: it lives in its own repository,
[MythicalPluginMk3](https://github.com/watispro1/MythicalPluginMk3), under the
MIT licence, and Thalor installs it as a dependency.

Versions before 3.13.0 were published under the MIT licence; from 3.13.0 the
proprietary licence applies.
