# Security policy

Thank you for helping keep Thalor and the servers that use it safe. A short
version of this policy is on the website at https://aegis-d7af.fadehost.app/security.

## Supported versions

Only the latest release gets security fixes.

| Component | Supported | Not supported |
| --- | --- | --- |
| Bot | 3.14.x | 3.13.x and older |
| Web dashboard | 1.9.x | 1.8.x and older |

The running versions are shown in the website footer, at the bottom of every
dashboard page, and in `/about`.

## Reporting a vulnerability

**Please do not report security problems in public issues, pull requests,
discussions or Discord, including the support server.**

Report them privately through GitHub:

1. Go to the repository's
   [Security tab](https://github.com/watispro1/aegis-discord-bot/security).
2. Click **Report a vulnerability**
   ([direct link](https://github.com/watispro1/aegis-discord-bot/security/advisories/new)).
   This opens a private security advisory that only the maintainers can see.

If the **Report a vulnerability** button is not available, open a public issue
that says only that you have a security report and would like a private way to
send it. Do not include any details in that issue.

### What to include

- What the problem is and what an attacker could do with it.
- Steps to reproduce it, or a proof of concept.
- The affected part (bot command, website route, `/api`, `/dashboard`) and the
  version.
- Anything you know about a fix or a workaround.

Please do not include real members' personal data. Use your own test server and
test accounts.

## Scope

In scope:

- The Thalor bot and its slash commands.
- The website at https://aegis-d7af.fadehost.app, its `/api` endpoints and the web
  dashboard under `/dashboard`.
- The code in this repository.

Out of scope:

- Discord, FadeHost, MongoDB and Top.gg themselves. Report problems with them to
  those companies.
- Denial-of-service or load testing, spam, social engineering, and physical
  attacks.
- Reports from automated scanners with no demonstrated impact.

When testing, do not access, change or delete data that is not yours, and do
not disrupt other servers.

## What to expect

The maintainer will acknowledge the report, investigate, and keep you updated in
the advisory. Thalor is maintained in spare time, so there are no guaranteed
response or fix times, but security reports are handled before other work.

Fixes ship as a normal release and are listed in
[`CHANGELOG.md`](./CHANGELOG.md) or
[`DASHBOARD_CHANGELOG.md`](./DASHBOARD_CHANGELOG.md). Once a fix is deployed the
advisory may be published, and you will be credited there if you would like to
be.

## How Thalor protects servers and visitors

- Bot messages never ping @everyone, @here or roles unless the feature is meant
  to (an `/announce` ping, the ticket staff-role ping); user-supplied text can't
  trigger a mass ping.
- Every moderation action checks the moderator's and Thalor's role positions,
  again at confirmation time for timeouts and bans.
- The website and dashboard send a strict Content Security Policy (no inline
  scripts or styles), HSTS, `nosniff`, frame denial and cross-origin isolation
  headers, and never return error details or stack traces.
- Dashboard sessions use `__Host-` cookies (HttpOnly, Secure, SameSite=Lax), a
  new session on every login, a CSRF token and Origin check on every form,
  live permission checks on every request, rate limits stored in the database,
  bounded request bodies, and refuse Mongo-operator-like input.
- Logs redact tokens, secrets and database credentials.

## Input validation audit

Every input a user controls that reaches a database query or update, where it
is checked, and how. Two guards sit under all of them:

- `src/utils/mongoSafe.ts`: `hasOperatorKeys` / `plainInputProblem` refuse
  keys that start with `$`, contain `.` or NUL, or are `__proto__`,
  `constructor` or `prototype`, plus anything that is not plain data
  (functions, dates, non-finite numbers) or is too deep, too long or too wide.
- `src/database/querySafety.ts`: a global Mongoose plugin checks every
  filter, update and aggregate pipeline before it is sent and refuses
  `$where`, `$function`, `$accumulator` and prototype or NUL keys, none of
  which Thalor builds itself.

| Input | Where it arrives | Validation |
| --- | --- | --- |
| Slash command options | `src/commands/**` | Typed by Discord (user, role, channel, integer with min/max). Every free-text string option has `setMaxLength` or fixed `addChoices` (test-enforced). IDs typed into autocomplete options are re-checked by the handler (snowflake, ObjectId or the feature's own ID format) before a lookup. Strings only ever reach equality filters; search text goes through `escapeRegex`. |
| Modal text fields | `src/commands/**`, `src/bot/interactions/**` | Every `TextInputBuilder` has `setMaxLength` (test-enforced); values are parsed (IDs by regex, durations, colours) before use. |
| Button and select `customId`s | `src/bot/interactions/router.ts` and collectors | Only issued by Thalor, but treated as untrusted: routes match fixed prefixes or anchored regexes, IDs inside are re-validated, and keys taken from them (log categories, automod rules) must be in a fixed list before they become a field name. |
| Dashboard query strings | `src/web/dashboard/routes/**` | Express `query parser` is `simple` (no nested objects). The router refuses operator, dotted and prototype keys with 400. Each reader takes the first value of a repeated key, checks its type and bounds it (search text 64 to 100 characters, page 1 to 10,000, IDs by regex). |
| Dashboard forms | `src/web/dashboard/routes/context.ts` | `urlencoded({ extended: false })` with a size limit and `parameterLimit: 200`; operator-looking keys are refused before CSRF; per-form parsers in `*Validation.ts` check every field (types, lengths, channel and role IDs against the server, role hierarchy). |
| Dashboard route params | `src/web/dashboard/routes/**` | `:guildId` must be a snowflake the viewer can manage; member and watch IDs are snowflakes; case, item and ticket IDs are ObjectIds; appeal codes, autoresponder, task, panel, incident and suggestion IDs match their own formats, all before any query. |
| Settings import | `src/web/dashboard/settingsTransfer.ts` | 200,000 characters at most, JSON only, then `plainInputProblem` (depth 8, strings up to 6,000 characters, arrays up to 1,000 items, objects up to 200 keys, no operator, dotted or prototype keys); every value is then normalised field by field, and channels and roles the viewer cannot pick are dropped. |
| OAuth callback | `src/web/dashboard/routes/auth.ts` | `state` is HMAC-verified against a cookie; `code` must be a string and is only sent to Discord. |
| top.gg webhook | `src/web/topggWebhook.ts` | 16 KB JSON limit, shared-secret check in constant time before anything is read; only a valid Discord user ID is stored (vote time, count, bonus state; deleted 90 days after the last vote). |
| Stripe webhook | `src/web/stripeWebhook.ts` | Raw body (256 KB), signature verified before parsing, then `parseStripeEvent` keeps only known fields. |
| Public API | `src/web/apiRoutes.ts` | Read-only; `/api/commands/:name` is cut to 64 characters and looked up in memory. Rate limited per client. |
| AegisDB REST API | `src/database/aegisDb/**` | Token auth, 64 KB JSON bodies, and `validation.ts` checks every field (snowflakes, actions from a fixed list, lengths, integers) before the engine sees it. |

Machine-readable contact details are served at
https://aegis-d7af.fadehost.app/.well-known/security.txt, and a short version of this
policy is at https://aegis-d7af.fadehost.app/security.
