# Thalor Deployment Checklist

A step-by-step guide for deploying Thalor to production on FadeHost with MongoDB Atlas.

> Thalor is proprietary (see [`LICENSE`](./LICENSE)). This guide is for the
> maintainer's deployment and for anyone the maintainer has given written
> permission to run a copy. Using the hosted bot needs none of this.

---

## Prerequisites

- [ ] Node.js 22+ installed locally
- [ ] A [FadeHost](https://fadehost.com) account
- [ ] A [MongoDB Atlas](https://www.mongodb.com/cloud/atlas) cluster created (M0 free tier is fine)
- [ ] A Discord application created at [discord.com/developers](https://discord.com/developers/applications)

---

## 1. Discord Application Setup

- [ ] Create a new application at the Discord Developer Portal
- [ ] Copy the **Application ID** → `DISCORD_APPLICATION_ID`
- [ ] Go to **Bot** → Reset Token → copy it → `DISCORD_TOKEN`
- [ ] Under **Privileged Gateway Intents**, enable:
  - [x] **Server Members Intent** (required for welcome messages and hierarchy checks)
  - [x] **Message Content Intent** (required for automod)
  - [ ] **Presence Intent** is not needed: since 4.0.1 the bot no longer
    requests it (its own "Watching N servers" status needs no intent). You
    can turn it off.
  - The bot also requests the message reactions intent (starboard) and the
    direct messages intent (ModMail). Neither is privileged, so there is
    nothing to enable for them.
- [ ] Under **OAuth2 → URL Generator**, select scopes: `bot`, `applications.commands`
- [ ] Nothing to pick by hand: the site's `/invite` adds the computed permissions
  (`1460691659830`: View Channel, Send Messages, Embed Links, Read Message
  History, Attach Files, Manage Server, Manage Messages, Manage Channels, Manage Roles,
  Manage Nicknames, Manage Threads, Create Private Threads, Send Messages in
  Threads, Moderate Members, Kick Members, Ban Members). A custom
  `BOT_INVITE_URL` gets the same permissions added to it.

---

## 2. MongoDB Atlas Setup

- [ ] Create a new cluster (M0 free tier or higher)
- [ ] Create a database user (username + strong password)
- [ ] Under **Network Access**, use `0.0.0.0/0`: FadeHost does not give a free app a fixed outbound IP
- [ ] Go to **Connect → Drivers** → copy the connection string → replace `<password>` → `MONGO_URI`
  - Format: `mongodb+srv://USERNAME:PASSWORD@cluster.mongodb.net/aegis?retryWrites=true&w=majority`
- [ ] Verify connection locally: `node -e "const m = require('mongoose'); m.connect(process.env.MONGO_URI).then(() => { console.log('OK'); process.exit(0); })"`

---

## 3. Local Development Verification

- [ ] Copy `.env.example` to `.env` and fill in all values
- [ ] Set `DISCORD_TEST_GUILD_ID` to a private test server ID for fast command registration
- [ ] Run `npm install`
- [ ] Run `npm run build` (should compile with no TypeScript errors)
- [ ] Run `npm test` (unit tests plus the web smoke test: routes, asset hashing, CSP and security headers)
- [ ] Run `npm start` and verify:
  - [ ] `connected to mongodb` appears
  - [ ] `logged in as Thalor#XXXX` appears
  - [ ] `Website listening on port 3000` appears
  - [ ] Visit `http://localhost:3000/health` → should return `{"status":"ok",...}`
  - [ ] Slash commands appear in your test guild within seconds

---

## 4. FadeHost Deployment

Production runs on FadeHost at https://aegis-d7af.fadehost.app. The old Fly.io
configuration (`fly.toml`) was removed in 4.5.0.

### 4a. The app (first time only)

Create a bot or app on FadeHost with "Upload your code" as its source. The
app runs uploaded code with a prebuilt `dist/`, because building with `tsc` on
the free plan's 256 MB is too heavy (the repository was private when this was
set up; it is public now, but the prebuilt upload stays the supported path):

- Plan: free (256 MB of memory, a quarter of a CPU, 3 GB under `/data`)
- Code: the zip from `scripts/fadehost-bundle.sh`, which is the tracked files
  plus a prebuilt `dist/`, because building with `tsc` on the host is too heavy
  for the free plan.
- Build command: `echo prebuilt`
- Start command: `npm start`
- A web address, which is `https://aegis-d7af.fadehost.app`. On the free plan
  it sleeps after 15 minutes without requests and wakes on the next one; the
  bot's Discord connection keeps running.

### 4b. Set production environment variables

In the app's settings on FadeHost, set:

```env
DISCORD_TOKEN="your-bot-token"
DISCORD_APPLICATION_ID="your-app-id"
MONGO_URI="mongodb+srv://..."
NODE_ENV="production"
BOT_ENV="production"
LOG_LEVEL="info"
PORT="8080"
```

AegisDB is off by default, so no AegisDB variables are needed. To turn the mirror on,
add `AEGIS_DB_ENABLED="true"`, `AEGIS_DB_PATH="/data/aegis-db"` and
`AEGIS_BACKEND_SECRET="<output of: openssl rand -hex 32>"`.

`SITE_URL` defaults to `https://aegis-d7af.fadehost.app`; set it only for
another address. Optional:

```env
SUPPORT_SERVER_URL="https://discord.gg/your-invite"
BOT_INVITE_URL="https://discord.com/oauth2/authorize?..."
CONTACT_EMAIL="you@example.com"
DISCORD_CLEAR_GUILD_IDS="guild-id-1,guild-id-2"
```

**Memory (256 MB plan).** Also set `NODE_OPTIONS="--max-old-space-size=192"`, so Node
collects garbage before the host's 256 MB limit kills the process. At startup Thalor
reads the container's limit and logs a `memory:` warning with the right value when the
heap could outgrow it. While running, past 80% of the limit it drops cached messages and
trust scores (both rebuilt on demand) and logs a `memory:` line at most every 10 minutes.

> **Do not set `DISCORD_TEST_GUILD_ID` in production.** It registers commands guild-only and they won't appear globally.

### 4c. Deploy

Pushes do not deploy. From an up-to-date `main`:

1. Run `scripts/fadehost-bundle.sh` (it builds, then writes `aegis-upload.zip`),
   or run the "FadeHost upload bundle" workflow from the Actions tab and
   download its artifact.
2. On FadeHost, open the app's Files tab, go to Your code, and drop the zip
   there. It unpacks itself. A version can hold 5,000 files and 250 MB.
3. Press Deploy. Each deploy uses one of the free plan's 3 a day. The deploy
   history keeps the last 20 versions for roll back.

### 4d. Verify deployment

```bash
curl https://aegis-d7af.fadehost.app/health  # Should return {"status":"ok",...}
```

Watch the startup lines in the app's console on FadeHost.

---

## 5. Production Health Checks

After first deploy, verify the following in the FadeHost console:

| Log line                                                   | Meaning                        |
| ---------------------------------------------------------- | ------------------------------ |
| `connected to mongodb`                                     | DB connected                   |
| `registering X commands globally`                          | Commands being sent to Discord |
| `registered X global commands`                             | Registration done              |
| `Website listening on port 8080`                           | Web server up                  |
| `logged in as Thalor#XXXX`                                  | Bot online                     |
| `Scheduler initialised: X pending, Y overdue`              | Tasks loaded                   |

> Global slash commands can take **up to 1 hour** to propagate to all Discord clients after first registration. This is expected.

---

## 6. Hosting Notes

- The app needs one always-running process: the Discord connection drops if
  the process stops. FadeHost keeps a free bot running; only its web address
  sleeps when idle.
- `PORT=8080` is the port FadeHost serves the web address from.
- AegisDB lives in `/data/aegis-db`, on the disk that survives deploys. It is
  a directory lock, so the app runs exactly one process.
- Fly.io is no longer used; its `fly.toml` was removed in 4.5.0.

### Client IP behind the proxy

The dashboard and `/api` rate limits count requests per client IP. On FadeHost a
request passes through Cloudflare and then FadeHost's own proxy (responses carry
`server: cloudflare` and `via: 1.1 Caddy`) before it reaches the app, so the
connecting address is the proxy's, not the visitor's. FadeHost's docs do not say
which headers it forwards, so the default is the conservative one:

- **Default:** `TRUST_PROXY=1`. Express trusts one proxy hop and takes `req.ip`
  from the last entry in `X-Forwarded-For`, the one the proxy in front of the app
  added. Whatever a visitor puts earlier in that header is ignored, so nobody can
  choose their own rate-limit bucket. If that proxy records Cloudflare's edge
  address rather than the visitor's, visitors behind the same Cloudflare edge share
  a bucket: limits get stricter, never looser.
- **No header is trusted by default.** `Fly-Client-IP`, `CF-Connecting-IP` and
  `X-Real-IP` are ignored unless `TRUSTED_PROXY_HEADER` names one.
- **Per-visitor limits on FadeHost:** set `TRUSTED_PROXY_HEADER=cf-connecting-ip`
  to read Cloudflare's visitor address. Do this only while the app is reachable
  solely through Cloudflare: anyone who can reach it directly can send that header
  with any value. A missing or invalid value falls back to `req.ip`.
- **Elsewhere:** `TRUST_PROXY` takes a hop count, `true`, `false` (use the socket
  address; for running with no proxy) or a comma-separated list of proxy IPs or
  CIDR ranges. Behind Fly.io again, `TRUSTED_PROXY_HEADER=fly-client-ip`.
  A malformed value of either variable is reported by the startup check.

### Run one instance

Thalor is built to run as **one process**. Do not run more than one, and do not run a
second copy against the same bot token or database while one is live.

What breaks with two:

- **Discord events**: the bot logs in without sharding, so every process receives every
  message, join and button press. Automod, logging, welcome messages, Ghost Watch alerts,
  ModMail and component replies would all run twice.
- **AegisDB**: the engine takes a directory lock on `/data/aegis-db`; a second process
  finds it locked and runs without the mirror (MongoDB is unaffected).
- **In-memory state** is per process: automod spam counters and penalty cooldowns, command
  cooldowns, the watchlist and trust caches, Incident Mode join counting, giveaway end
  timers, and the dashboard and `/api` rate limits unless `RATE_LIMIT_STORE=mongo`.

What is already safe if two processes overlap briefly (for example during a deploy):

- **Scheduled tasks** (reminders, timed unbans and role removals, channel unlocks, ticket
  auto-close, verification kicks, scheduled messages, the weekly digest): before a timer
  fires, the process claims that run with an atomic update on the task document
  (`claimedBy`, `claimedUntil`; `claimTask` in `src/services/scheduler.ts`). The claim is also
  written and checked under `leaseOwner` and `leaseUntil`, the names some builds before 3.15.1
  use, so an older and a newer process overlapping during a deploy also see each other's
  claims. The other process sees the run taken, or already moved on, and does not fire it. A claim lasts 10 minutes, so a
  process that crashes mid-run is taken over once it expires.
- **Giveaways, economy claims, poll votes and suggestion votes** use compare-and-set
  updates, so a duplicate end or claim is a no-op.
- **Rate limits** are shared when `RATE_LIMIT_STORE=mongo` is set (dashboard and `/api`).

Scaling past one process needs Discord sharding (one shard per process) and a shared store
for the in-memory state above; that is not supported today.

### Health check endpoint

`/health` is the endpoint to point a host's or an uptime monitor's health check at. It returns:

- `{"status":"ok"}` when the bot is connected to Discord
- `{"status":"degraded"}` during startup (before Discord login completes). This is normal and resolves once the bot is logged in

---

## 7. Updating an Existing Deployment

```bash
npm run build       # Verify no TypeScript errors first
git push            # Through a pull request to main; the workflow deploys it
```

---

## 8. Rollback

Revert the change on `main` and let the workflow redeploy, or roll back to an
earlier deploy from the app's deploy history on FadeHost.

---

## 9. Monitoring & Maintenance

The app's page on FadeHost has the live console (logs), its files under
`/data`, the environment variables, and the deploy history.

### Data stores: MongoDB and AegisDB

- **MongoDB is the authoritative store.** Every command, the dashboard and the
  schedulers read and write MongoDB. Back it up (see below); it is the data that matters.
- **AegisDB is an optional secondary store, off by default**: the TypeScript engine in
  `src/database/aegisDb`, run inside the bot process when `AEGIS_DB_ENABLED=true`. After a MongoDB write succeeds, the bot mirrors moderation cases,
  warnings and config snapshots into it. The bot calls the engine in process, not over HTTP.
- **If AegisDB is unavailable** (data directory locked by another process, disk full, missing
  `AEGIS_BACKEND_SECRET` outside development) the bot keeps working on MongoDB: mirror writes
  are retried from a small in-memory queue and dropped after a few attempts, and `/status`
  shows AegisDB as degraded while the bot stays operational. Nothing is lost from MongoDB.
- **Storage**: write-ahead log `ts-wal.jsonl` and rotated snapshots `ts-snapshot.<ts>.json`
  (the newest three are kept) in `AEGIS_DB_PATH` (`/data/aegis-db` on FadeHost). The engine
  compacts every 5 minutes when the WAL has new writes, and on shutdown. If the newest
  snapshot is damaged it loads the newest one that parses and logs `SNAPSHOT FALLBACK`.
  A WAL line corrupted mid-file is skipped with a `WAL CORRUPTION` error, and the original
  WAL is kept as `ts-wal.jsonl.corrupt-<ts>`. To back it up, copy the newest
  `ts-snapshot.<ts>.json` (and `ts-wal.jsonl`) out of `/data/aegis-db` (the Files tab or SFTP);
  restore by stopping the bot and placing them in an empty data directory. An older
  single `ts-snapshot.json` is still read.
- **HTTP API**: the engine also listens on `127.0.0.1:$AEGIS_DB_PORT` (default 4000) for
  outside tools, protected by `AEGIS_BACKEND_SECRET`. If that port is taken the engine still
  runs; only the listener is skipped. `GET /api/db/stats` (with the secret) reports document
  counts and WAL size.
- **External AegisDB**: set `AEGIS_BACKEND_URL` only to point the bot at an AegisDB in another
  process; the bot then talks HTTP to it and does not open a local engine.
- **On or off**: AegisDB is off unless `AEGIS_DB_ENABLED` is `true` (also `1`, `on`, `yes`).
  Off (unset, empty or `false`, the default since 4.2.0 and how production runs) skips
  AegisDB entirely: no engine in the bot's heap, no WAL or snapshot writes, no mirror writes
  and no health probe (an `AEGIS_BACKEND_URL` is ignored too). The bot runs on MongoDB alone,
  `/status` does not list the AegisDB component and `AEGIS_BACKEND_SECRET` is not required.
  Any other value stops startup with a clear error. Turning it on later starts from whatever
  is in `AEGIS_DB_PATH`; nothing is backfilled from MongoDB, so delete that directory if you
  don't plan to turn it on again.

### MongoDB Atlas

- Enable **Atlas Alerts** for connection count spikes or slow queries
- Enable **Backup** (even on free tier snapshots)
- Periodically check **Network Access** and remove any overly-broad IP allowlists

---

## 10. First-Time Server Admin Guide

After inviting Thalor to a server:

1. **Set up a logging channel**: run `/logging channel` and pick your log channel so mod actions, member join/leave, and automod triggers are recorded
2. **Configure welcome messages** (optional): `/welcome channel`, then `/welcome toggle`
3. **Enable automod**: `/automod status` to see defaults, then configure rules as needed
4. **Test moderation**: try `/warn`, `/timeout`, `/modhistory` in a private channel first
5. **Check bot permissions**: run `/diagnostics`; it lists every invite permission Thalor is missing and what it is for. Locks need **Manage Roles** (not Manage Channels)
6. **Use the dashboard's Get started checklist**: the overview at `/dashboard` lists the setup steps still to do, worked out from the server's settings

Questions go to the support server: https://discord.gg/kyRXD5S89N.

---

## Environment Variables Reference

At startup the bot checks every variable below in one pass (`src/config/env.ts`).
If anything is missing or malformed it logs **one** error listing every problem
and exits with code 1, so fix the whole list before redeploying. Conditionally
required variables:

- `AEGIS_BACKEND_SECRET`: required only when `AEGIS_DB_ENABLED=true` and `BOT_ENV`/`NODE_ENV`
  is not `development` or `test`.
- `DASHBOARD_SESSION_SECRET` (32+ characters): required once `DISCORD_CLIENT_SECRET` is set.
- `STRIPE_*` values are optional and never stop startup. Web checkout turns on by itself
  when all four are present and valid; absent, partial or malformed values only keep it
  off, and the web server logs which ones are missing.

A `.env` file is read only when `NODE_ENV` is not `production`; the Docker image sets
`NODE_ENV=production`, so set `NODE_ENV=production` on FadeHost and only the variables set there count.

| Variable                  | Required | Description                                                     |
| ------------------------- | -------- | --------------------------------------------------------------- |
| `DISCORD_TOKEN`           | ✅       | Bot token from Discord Developer Portal                         |
| `DISCORD_APPLICATION_ID`  | ✅       | Application ID from Discord Developer Portal                    |
| `MONGO_URI`               | ✅       | MongoDB Atlas connection string                                 |
| `DISCORD_TEST_GUILD_ID`   | Dev only | Register commands to this guild only (fast refresh)             |
| `DISCORD_CLEAR_GUILD_IDS` | Optional | Comma-separated guild IDs to clear stale guild commands on boot (each must be a Discord ID) |
| `BOT_ENV`                 | Optional | `development` or `production` (default: `development`)          |
| `LOG_LEVEL`               | Optional | `debug`, `info`, `warn`, `error` (default: `info`)              |
| `LOG_FORMAT`              | Optional | `json` or `pretty` (default: `json` when `NODE_ENV=production`, else `pretty`) |
| `BOT_OWNER_IDS`           | Optional | Comma-separated owner user IDs for `/developer` and `/sync`. Fallback when unset (and `DISCORD_OWNER_ID` unset): `1320058519642177668`; with `BOT_ENV=production` the startup log then warns that the built-in owner is in use |
| `DISCORD_OWNER_ID`        | Optional | Legacy single owner ID, added to `BOT_OWNER_IDS`                |
| `AEGIS_BACKEND_SECRET`    | With AegisDB | AegisDB shared secret; required outside development/test when `AEGIS_DB_ENABLED=true` |
| `AEGIS_DB_ENABLED`        | Optional | `true` runs the AegisDB mirror; unset or `false` runs on MongoDB only (default: off) |
| `PORT`                    | Optional | HTTP port for web server (default: `3000`; `8080` on FadeHost)  |
| `SITE_URL`                | Optional | Public site URL, used for SEO, canonical links and links in bot replies (e.g. `https://aegis-d7af.fadehost.app`) |
| `BOT_INVITE_URL`          | Optional | Custom OAuth2 invite URL                                        |
| `SUPPORT_SERVER_URL`      | Optional | Discord support server invite (default: `https://discord.gg/kyRXD5S89N`) |
| `JOIN_WELCOME`            | Optional | `off` disables the one-time welcome posted on server join; must be on/off, true/false, 1/0, yes/no or enabled/disabled |
| `CONTACT_EMAIL`           | Optional | Contact email shown on the terms and privacy pages; must be an email address |
| `DISCORD_PREMIUM_SKU_ID`  | Optional | Discord Monetization Subscription SKU ID; required to sell and grant Premium |
| `DISCORD_CLIENT_SECRET`   | Dashboard | OAuth2 client secret; the dashboard is off without it          |
| `DASHBOARD_SESSION_SECRET`| Dashboard | Signs session cookies and CSRF tokens; 32+ characters          |
| `DASHBOARD_REDIRECT_URI`  | Optional | OAuth2 redirect (default: `https://aegis-d7af.fadehost.app/dashboard/callback`) |
| `TRUST_PROXY`             | Optional | Express `trust proxy` for the client IP behind FadeHost's proxy: hop count, `true`, `false` or proxy IPs/CIDRs (default: `1`) |
| `TRUSTED_PROXY_HEADER`    | Optional | One header to read the client IP from, e.g. `cf-connecting-ip`; off by default (see "Client IP behind the proxy") |
| `RATE_LIMIT_STORE`        | Optional | Dashboard and `/api` rate-limit counters: `memory` (default) or `mongo` (shared across instances) |
| `RELEASE_ANNOUNCE_CHANNEL_ID` | Optional | Channel for the automatic release post on startup, or `off`. Unset: `#changelog` in the Thalor support server, when the bot is in it |
| `RELEASE_ANNOUNCE_ROLE_ID` | Optional | Role pinged by release posts; no ping when unset |
| `TOPGG_TOKEN`             | Optional | Posts the server count to top.gg on ready and about every 30 minutes; off when unset. No spaces, quotes or line breaks |
| `TOPGG_WEBHOOK_AUTH`      | Optional | Shared secret for the top.gg vote webhook at `/webhooks/topgg` (see the README); the webhook answers 503 without it. Shorter than 16 characters logs a SECURITY warning |
| `TOPGG_VOTE_COINS`        | Optional | Coins per vote, claimed with `/vote` in a server with the economy on (default `200`; `0` = off) |
| `TOPGG_VOTE_WEEKEND_MULTIPLIER` | Optional | Weekend multiplier for the voter perk (default `2`; `1` = off; max `5`) |
| `AEGIS_DB_PATH`           | Optional | AegisDB data directory (default `./data/aegis-db`; `/data/aegis-db` on FadeHost and in the Docker image); a path, not a URL |
| `METRICS_SECRET`          | Optional | Turns on `/metrics` (bearer secret, 16+ characters; shorter keeps it off and logs a SECURITY warning) |
| `BETA_GUILD_ID`           | Optional | Beta test server ID (must be a Discord ID) |
| `AEGIS_DB_PORT`           | Optional | Port of AegisDB's local HTTP API for outside tools (default `4000`) |
| `AEGIS_BACKEND_URL`       | Optional | Use an external AegisDB over HTTP instead of the in-process engine (normally unset) |

## Web dashboard

The dashboard at `/dashboard` lets people with **Manage Server** or
**Administrator** log in with Discord, read and edit moderation cases, and change
the settings the bot stores. It is off until the two secrets below are set; until
then every `/dashboard` page says "not configured" and nothing else changes.

### 1. Discord Developer Portal

1. Open https://discord.com/developers/applications and pick the Thalor application.
2. Go to **OAuth2**.
3. Under **Redirects**, click **Add Redirect** and enter exactly:
   `https://aegis-d7af.fadehost.app/dashboard/callback`
   Then click **Save Changes**.
4. On the same page, under **Client Secret**, click **Reset Secret** (or copy it if
   you have it) and keep it for the next step. Resetting invalidates the old one.

The dashboard asks for the `identify` and `guilds` scopes only. You do not need to
tick them in the URL Generator; the login link sets them.

### 2. Environment variables on FadeHost

```env
DISCORD_CLIENT_SECRET="paste-the-client-secret"
DASHBOARD_SESSION_SECRET="<output of: openssl rand -hex 32>"
```

Changing variables restarts the app. `DISCORD_APPLICATION_ID` is already set and
doubles as the OAuth2 client ID.

If the site is served from another hostname, also set
`DASHBOARD_REDIRECT_URI="https://your-host/dashboard/callback"` and add that same
URL as a redirect in the portal. The two must match character for character.

### 3. Check it

1. Open https://aegis-d7af.fadehost.app/dashboard. It should show **Log in with Discord**
   instead of "not configured".
2. Log in. You should see the servers where you have Manage Server and Thalor is a
   member, and an **Add Thalor** link for servers you manage without it.
3. The FadeHost console shows `Dashboard: user <id> signed in`. Secrets and
   tokens are never logged.

### Notes

- Sessions live in the `dashboardsessions` collection and expire after 7 days
  (TTL index). Only a SHA-256 of the session ID is stored; the Discord access
  token stays on the server and is revoked at logout.
- Rotating `DASHBOARD_SESSION_SECRET` signs everyone out.
- Every server page re-checks the member's permissions through the bot's
  gateway connection, so losing Manage Server takes effect on the next click.
- Changes made in the dashboard are posted to the server's log channel (if
  logging is on) with the dashboard user's mention, like slash command changes.
- Changes made in the dashboard are also kept per server in the
  `dashboardaudits` collection (TTL 180 days) and shown on its Activity page.
- Rate limits per client IP (see "Client IP behind the proxy" under Hosting Notes): 20 login requests, 30 form
  posts and 240 page views per minute. By default the counters live in memory
  in each process: no database round trip per request, and they reset on
  restart. That is correct for the usual single process.
- Running more than one process (not supported for the bot; see "Run one
  instance")? Set `RATE_LIMIT_STORE=mongo` so every process
  shares one count, for the dashboard and the public `/api` limit. Counters then live in the `dashboardratelimits` collection
  (one document per client and minute, keyed by a hash of the IP, removed by a
  TTL index) and survive restarts; if MongoDB is unreachable they fall back to
  in-memory counts. Without it, each machine enforces the limits on its own, so
  a client spread across N machines gets up to N times the limit.
- The collections and their TTL indexes are created by Mongoose on start; no
  scopes or gateway intents beyond the above are needed.
- Appeal reviews, unbans and posting panels from the dashboard need the same
  member permission as their slash command (Ban Members, Manage Channels or
  Manage Roles), and the bot needs Ban Members, Manage Roles, Send Messages,
  Embed Links and Read Message History where it acts.
- Local testing: set `DASHBOARD_REDIRECT_URI=http://localhost:3000/dashboard/callback`,
  add that redirect in the portal, and run `npm run dev`. Cookies drop the
  `Secure` flag only when the redirect URI is plain `http`.

## Thalor Premium (Discord in-app subscription and Stripe web checkout)

Thalor Premium ($4.99/month per server) is sold two ways, side by side, and each is shown only when it is configured:

- **Subscribe in Discord**: a Discord in-app subscription (Discord SKU). Discord handles billing, cancellation and refunds under Discord's terms.
- **Pay on the website**: Stripe web checkout from the dashboard's Premium page. The buyer manages or cancels it in Stripe's billing portal from that page; refunds within 14 days through the support server.

Either one grants Premium to the server: `isPremium()` is true while the server has any active entitlement, whether it came from a Discord entitlement to `DISCORD_PREMIUM_SKU_ID` or from an active Stripe subscription for that server (or a hand-granted alpha grant). The shared public wording lives in `src/web/pages/billingCopy.ts`.

### Web checkout switch: automatic from the `STRIPE_*` values

Web checkout is on exactly when all four `STRIPE_*` values are present, valid and in the same mode (`readStripeConfig() !== null`, see `webCheckoutEnabled()` in `src/config/stripe.ts`). There is no separate flag, so a missing or malformed key safely keeps it off. With it on:

- `/premium` and `/pricing` show **Pay on the website** (to the dashboard), the dashboard Premium page shows a **Pay on the website** button (a form POST to `/dashboard/<server ID>/premium/checkout` that answers with a 303 to Stripe's hosted checkout; no Stripe.js is loaded, the Premium CSP only adds `checkout.stripe.com` and `billing.stripe.com` to `form-action`), and `/premium` in Discord shows a **Pay on the website** link button.
- A server that already has Premium can't start a second checkout (it is sent back with a notice).

With it off, none of those appear and `POST /dashboard/<server ID>/premium/checkout` answers `403 {"error":"web_checkout_disabled"}` before any session or CSRF check.

### 1. Discord in-app subscription (Discord SKU)

1. Open https://discord.com/developers/applications and select your Thalor application.
2. Go to **Monetization → SKUs**.
3. Create a **Guild Subscription** SKU (e.g. "Thalor Premium Server Subscription") at **USD 4.99/month**, matching the `$4.99 / month` shown on the site (`PREMIUM_PRICE_LABEL` in `src/config/premium.ts`) and the Stripe price. Discord shows each buyer the price in their local currency and adds tax where it applies, so the amount they see in Discord may differ slightly; the site says so.
4. Copy the SKU ID (a snowflake number) and set it as an environment variable on FadeHost:
   ```env
   DISCORD_PREMIUM_SKU_ID="your-sku-id"
   ```
5. `DISCORD_APPLICATION_ID` must be set too (it already is for the bot). With both set:
   - `/premium`, `/pricing` and the dashboard Premium page show **Subscribe in Discord**, linking to `https://discord.com/application-directory/<DISCORD_APPLICATION_ID>/store/<DISCORD_PREMIUM_SKU_ID>`, with how-to copy (open Thalor's profile in Discord → Subscribe, or use `/premium` in a server).
   - The `/premium` slash command shows Discord's native Premium (SKU) button.
   - The bot listens for `entitlementCreate`, `entitlementUpdate` and `entitlementDelete` and syncs entitlements on startup to switch Premium on and off.
6. Without `DISCORD_PREMIUM_SKU_ID`, the Discord option is hidden and **no Discord entitlement grants Premium**. Only an entitlement to `DISCORD_PREMIUM_SKU_ID` ever grants it; an entitlement to any other SKU of the app is ignored. With neither route configured every surface says **Coming soon** and the roadmap still lists Premium.

### 2. Stripe web checkout

1. **Developers > API keys**: the Secret key (`sk_test_...`/`sk_live_...`) and Publishable key (`pk_test_...`/`pk_live_...`), both in the same mode.
2. **Product catalog**: the "Thalor Premium" product with a recurring **USD 4.99/month** price; copy its price ID (`price_...`).
3. **Developers > Webhooks**: the endpoint `https://aegis-d7af.fadehost.app/api/stripe/webhook` with events
   `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`,
   `customer.subscription.paused`, `customer.subscription.resumed`, `checkout.session.completed`,
   `invoice.payment_succeeded`, `invoice.payment_failed`, and its signing secret (`whsec_...`).
4. **Settings > Billing > Customer portal**: turn the portal on (cancel and update payment method), so **Manage billing** works for web buyers.

```env
STRIPE_SECRET_KEY=sk_...
STRIPE_PUBLISHABLE_KEY=pk_...
STRIPE_PRICE_ID=price_...
STRIPE_WEBHOOK_SECRET=whsec_...
SITE_URL=https://aegis-d7af.fadehost.app
```

Checkout's success and cancel URLs come from the dashboard's origin (`DASHBOARD_REDIRECT_URI`). The webhook keeps every website subscription in sync; without `STRIPE_WEBHOOK_SECRET` it answers 503. Only the person who bought a website subscription gets the billing-portal buttons on the server's Premium page, even after leaving the server and even if the server also has a Discord subscription.

Test webhooks locally with the Stripe CLI: `stripe listen --forward-to localhost:3000/api/stripe/webhook`.

## Automatic deploys from GitHub

Every push runs the CI checks (version lockstep check, lint, typecheck, tests
with a coverage summary, and the web smoke test).

Nothing deploys automatically. The "FadeHost upload bundle" workflow
(`.github/workflows/deploy-fadehost.yml`) runs only on demand: `npm ci`, then
`scripts/fadehost-bundle.sh`, and it saves `aegis-upload.zip` as an artifact
for 14 days. Upload that zip as described in "4c. Deploy". The old
`fadehost-deploy` branch is no longer used.

To restart without a code change, press Restart on the app's page on FadeHost;
it does not use a deploy. The old Fly.io deploy job and its `FLY_API_TOKEN` secret are no longer used.

Slash commands are registered on every boot (`registerCommands()` in `src/main.ts`),
so a deploy also syncs them. In global mode Discord can take up to an hour to show changes;
set `DISCORD_TEST_GUILD_ID` for instant guild-scoped registration while testing.
