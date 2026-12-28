# Thalor — Full-Stack Development Context

> **Canonical name:** Thalor (formerly Aegis / AegisDeno).
> Slash commands, stored data, environment variables prefixed `AEGIS_*`, and the public URL remain backward-compatible.
> **This is a Node.js project.** Do not introduce Deno, Discordeno, or any Deno-only APIs.

**Current versions (see `src/version.ts` and `package.json`):** bot 4.9.0 · dashboard 3.1.0 · website 1.1.0
**Licence:** Proprietary / UNLICENSED. Public repository for reading, issues, and docs only. Copying, modifying, redistributing, or running a private copy requires written permission from the maintainer. The plugin framework (`djs-plugin`, formerly MythicalPluginMk3) is separate and MIT-licensed.

---

## 1. Stack Overview

| Layer | Technology | Notes |
|-------|------------|-------|
| Runtime | Node.js ≥ 22 | Enforced in `package.json` `engines` and Docker/CI |
| Language | TypeScript (strict) | Compiled with `tsc`; development via `tsx` |
| Discord | discord.js v14 | Intents: Server Members + Message Content. No Presence intent. |
| HTTP | Express 5 | Serves public site, dashboard, metrics, webhooks, health |
| Database | MongoDB via Mongoose 9 | Authoritative store |
| Optional mirror | AegisDB (internal) | Off by default; enabled with `AEGIS_DB_ENABLED=true` |
| Package manager | npm | Lockfile committed |
| Framework plugins | `djs-plugin` (`^0.9.0`) | MIT; used for extensible plugin loading (`djs-plugin/storage/mongo`, `djs-plugin/testing`) |
| Tests | Node test runner + custom smoke | `npm test` = unit + build + web smoke |
| Hosting target | FadeHost (and similar) | Docker + deploy scripts present |

**Do not** add Deno, Bun (as primary runtime), or alternative Discord libraries without an explicit architectural decision.

---

## 2. Repository Layout (high level)

```
src/
  main.ts                 # Entry: env validation → DB → commands → web → Discord login → schedulers
  version.ts
  bot/                    # Client construction, event wiring, interactions router, presence, cache
  commands/               # Slash + context-menu commands (category folders)
  config/                 # Env validation, Stripe/SKU helpers
  database/               # Mongoose models + mongo connection + optional AegisDB
  framework/              # Plugin host (djs-plugin integration & command/component bridge)
  permissions/            # Shared permission helpers
  plugins/                # Framework plugins
  services/               # Domain logic (moderation, economy, trust, incident, modmail, …)
  types/                  # Shared TypeScript interfaces
  utils/                  # Logger, shutdown, memory guard, fatal handlers, helpers
  web/                    # Public SSR site + dashboard + API routes + design system
scripts/                  # Deploy, smoke, preview, OG render, fixtures, audits
tests/                    # Unit tests
docs/                     # Operational notes
Dockerfile, docker/       # Production image
.github/                  # CI, issue/PR templates, dependabot
```

Supporting root docs: `README.md`, `DEPLOYMENT.md`, `OPERATIONAL.md`, `SECURITY.md`, `TROUBLESHOOTING.md`, extensive changelogs.

---

## 3. Startup & Shutdown Sequence

**Startup order (see `src/main.ts`):**
1. Load and validate environment (`src/config/env`). Fail fast with a single error listing every missing/invalid variable.
2. Connect MongoDB.
3. Load commands.
4. Optionally start AegisDB backend + mirror.
5. Create Discord client, wire events, start Express web server (so health checks pass while Discord is slow).
6. Start memory guard (critical on low-RAM hosts).
7. Register slash commands (global by default; clean guild-scoped commands when configured).
8. Login. On `ClientReady`: start framework plugins, scheduler, giveaway timers, top.gg, low-trust sync, retention, Discord AutoMod sync, release announcements.

**Shutdown (ordered, ~20 s budget):**
Web (503 stopping) → schedulers/timers → framework (drains in-flight interactions) → Discord destroy → flush activity → close Mongo → drain AegisDB mirror → stop AegisDB.

Unhandled rejections are logged and the process continues; uncaught exceptions trigger clean shutdown with non-zero exit so the host restarts cleanly.

---

## 4. Command Architecture

Commands live under `src/commands/` and are discovered by the loader.

**Categories (folders):**
- `general`, `moderation`, `config`, `logging`, `automod`, `welcome`
- `community`, `automation`, `autoresponder`, `economy`, `roles`, `tickets`, `verification`
- `developer` (owner-only)

Context-menu commands live in `src/commands/contextMenus.ts` (Report Message, Remind Me About This, User Info, Avatar).

Every command implements the shared `Command` interface (`src/types/discord.ts`):

- `data` — `SlashCommandBuilder`
- `category`
- `guildOnly` when required
- `userPermissions` / `botPermissions`
- `execute(interaction)`

**Rules:**
- Individual commands do **not** re-implement common validation, permission checks, logging, or top-level error handling. That belongs to the centralized executor.
- Prefer small, focused command modules. Heavy logic belongs in `src/services/`.
- New slash commands require `npm run deploy` (or a process restart that re-registers) once. Use `npm run deploy -- --dry-run` to preview command diffs before registering.

**Moderation command invariants (non-negotiable):**
- Reject self-targeting when the action is invalid.
- Respect Discord role hierarchy (moderator and bot).
- Protect the server owner from ordinary moderation actions.
- Declare required permissions.
- Validate target types before acting.
- Log significant actions through the existing logging service.
- Await database writes before reporting success or derived totals.

---

## 5. Core Domain Services (selected)

High-value / proprietary features:

| Feature | Primary location | Behaviour summary |
|---------|------------------|-------------------|
| Trust Score | `trustEngine.ts`, `trustScore.ts`, `trustService.ts` | Explainable 0–100 score; account age, tenure, verification, activity, cases by severity/recency, automod, incident flags. Band-coloured bar. Config presets + low-trust integrations. |
| Incident Mode | `incidentService.ts`, `incidentDiscord.ts` | One-shot raid response (slowmode, lockdown, join gate, pause invites). Records every change and restores exactly, including across restarts. |
| Ghost Watch / Watchlist | `watchlistService.ts`, `watchlistCache.ts` | Silent surveillance of chosen events; DM alerts to staff with permission checks; optional staff channel (no private-channel text leakage). |
| Ban Appeals | `appeals.ts` + commands | Unique code (`AGS-XXXX`) on ban → member submits → staff review → auto-unban on approval. |
| ModMail | `modmailService.ts` + models | Member DM → private staff thread/forum post; anonymous replies; 90-day transcript retention. |
| Automod | `automod*.ts`, `discordAutomod/` | Word/link/mention/rate/caps filters + Discord native AutoMod sync. Burst coalescing (60 s). Admin/Manage Server exempt. |
| Economy (open beta) | economy models + services | Wallet/bank, daily/weekly/work/crime/interest, shop, pay, atomic balance updates. Risk features (gamble/rob) off until enabled. Vote bonuses via top.gg. |
| Cases / infractions | case services + models | Numbered cases, undo window, proof attachments, escalation rules. |
| Scheduler | `schedulerRunner.ts` | Timed locks, slowmodes, temporary bans/roles, digests, etc. Survives restarts via MongoDB. |

Other notable services: anti-nuke, channel lock, starboard, tickets, verification, giveaways, polls, suggestions, reminders, member activity, retention sweeps, status monitor, top.gg stats + vote webhooks, media-safety filtering.

**Principle:** Commands are thin. Services own business rules, persistence, and Discord side-effects.

---

## 6. Database

- **Authoritative store:** MongoDB (Mongoose).
- Connection and lifecycle: `src/database/mongo.ts`.
- Models are split by domain (`economyModels.ts`, `modmailModels.ts`, `dashboardModels.ts`, `featureModels.ts`, `extraModels.ts`, etc.).
- Query safety helpers exist; prefer atomic updates (especially economy balances) with checks inside the query so double-spend / double-claim cannot occur.
- Optional **AegisDB** mirror (`src/database/aegisDb*`, `aegisMirror.ts`): secondary, best-effort. MongoDB remains source of truth. Mirror writes are queued and drained on shutdown.

Retention sweeps remove expired data according to product policy (see privacy page and retention service).

---

## 7. Web Stack (full)

Single Express process serves:

### Public site (SSR)
- `src/web/server.ts` + `siteRoutes.ts` / `siteRouteTable.ts`
- Pages under `src/web/pages/` (one module per page)
- Layout, header/footer, navigation, theme picker: `layout.ts`
- Design system: `theme/` (semantic tokens; themes include System, Light, Dark, Steel & Ink, Glass)
- Client JS: `client/` (theme persistence in `localStorage` under `aegis-theme`, global search Ctrl+K, clipboard). **Never** put template-literal interpolations in `clientScript` strings (smoke-test constraint).
- Assets / inlined SVGs / FOUC prevention: `assets.ts`
- OG image generation, changelog rendering, command catalog (generated from live command definitions), status, metrics, health, security headers, invite helpers.

### Dashboard
- OAuth (Discord `identify` + `guilds` only)
- Sessions + CSRF
- Views under `dashboard/views/`, routes under `dashboard/routes/`
- Surfaces: overview + first-run checklist, cases, appeals, ModMail transcripts, Incident reports, settings (logging, escalation, automod, trust, welcome, tickets, verification, starboard, economy, community), activity log, mod team, votes, settings search.
- Everything the dashboard can do is also available via slash commands.

### Other HTTP
- top.gg vote webhook
- Metrics (`/metrics`) when `METRICS_SECRET` is set
- Health endpoints (used by host and status page)
- Stripe webhook path when web checkout is configured

Dashboard remains disabled until both `DISCORD_CLIENT_SECRET` and a sufficiently long `DASHBOARD_SESSION_SECRET` are present.

---

## 8. Design System & Brand

Public and dashboard surfaces follow a dark steel-and-ink editorial aesthetic:

- Near-black / ink `#0c0d0f`
- Warm paper `#f2f0ea`
- Steel `#c5cdc8`
- Muted stone `#8e908c`

No neon, no emoji-driven UI chrome, no purple accent as primary. Glass theme is the only one using `backdrop-filter` (with solid fallback). Prefer the existing token system over ad-hoc colours.

OG image and favicon generation scripts exist under `scripts/`; keep the 1200×630 editorial look.

---

## 9. Permissions Model

Invite permission integer is computed from command declarations (`1460691659830` at time of writing). **Administrator** and **View Audit Log** are never requested.

Key permissions and why they are needed are documented in the README and on the docs page. Hierarchy and channel-override requirements (especially for `/lock` and Incident Mode) must be respected in code and in diagnostics.

`/diagnostics` exists to surface missing bot permissions to server managers.

---

## 10. Environment Variables (summary)

Required for any run:
- `DISCORD_TOKEN`
- `DISCORD_APPLICATION_ID`
- `MONGO_URI`

Dashboard additionally needs:
- `DISCORD_CLIENT_SECRET`
- `DASHBOARD_SESSION_SECRET` (≥ 32 characters)

Important optional groups:
- Owner IDs (`BOT_OWNER_IDS` / legacy `DISCORD_OWNER_ID`)
- `BOT_ENV` / logging
- `SITE_URL`, `PORT`, invite and support URLs
- top.gg (`TOPGG_TOKEN`, `TOPGG_WEBHOOK_AUTH`, vote coin settings)
- Premium (Discord SKU and/or full Stripe set)
- Metrics secret
- AegisDB enable flag and related secrets
- Test guild / clear-guild command registration helpers

Full table and validation logic live in `src/config/env` and are mirrored in `.env.example` and the README. Startup fails with a complete list of problems rather than partial boot.

---

## 11. Testing & Quality Gates

- Unit tests: `tsx --test tests/*.test.ts`
- Full test: unit + `tsc` build + web smoke (`scripts/smoke-web.ts`)
- Typecheck, ESLint (separate lint install under `tools/lint`), Prettier
- Coverage helper scripts
- CI workflows under `.github/workflows`

When changing web client scripts or public HTML generators, run the smoke suite. When changing command registration data, ensure the commands page catalog stays consistent (it is generated from the same definitions).

---

## 12. TypeScript & Coding Rules

- Avoid `any` except at documented unavoidable boundaries; prefer `unknown` + narrowing.
- Prefer explicit discord.js types.
- Keep command modules thin; put logic in services.
- Reuse shared permission, hierarchy, and validation utilities.
- Always `await` persistence before success responses that depend on it.
- Fail closed on moderation actions when hierarchy or target validity is unclear.
- Do not add arbitrary code-execution developer commands.

---

## 13. Product Direction

- Predictable behaviour over clever abstraction.
- Strong typing and explicit permissions.
- Safe-by-default moderation.
- Reusable services.
- Proprietary product; public repo for transparency and contribution of docs/issues only.
- Economy remains free and on by default while in open beta; risk features stay opt-in.
- Prefer exact restore (Incident Mode, timed actions) over "best effort".

When adding features that store new personal data or change retention, update the privacy table and "Last updated" date in the legal pages (`src/web/pages/legal.ts`).

---

## 14. Common Pitfalls

1. Treating AegisDB as primary storage.
2. Registering the same command in both global and guild scopes (duplicates in the client).
3. Skipping hierarchy checks in a new moderation path.
4. Reporting success before the Mongo write completes.
5. Putting `${...}` template literals inside client script strings shipped to the browser.
6. Assuming the dashboard is always available (it is gated on secrets).
7. Describing the project as open source or adding an open-source licence.
8. Forgetting that timed actions and Incident Mode state must survive process restarts via MongoDB.

---

## 15. Quick Reference Commands

```bash
npm ci
cp .env.example .env          # fill required vars
npm run dev                   # tsx src/main.ts
npm run build && npm start
npm test
npm run deploy                # register slash commands (-- --dry-run to preview diffs)
npm run preview:site
```

Support server, security reporting, and full operational docs are linked from the README.

---

*This context is intended to be kept in the repository root as `context.md` and updated whenever architecture, invariants, or major product surfaces change.*