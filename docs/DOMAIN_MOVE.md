# Domain move: Fly.io to FadeHost

On 2026-11-29 the site, dashboard and bot moved from the Fly app `aegisdeno`
(https://aegisdeno.fly.dev) to FadeHost. The public address is now
**https://aegis-d7af.fadehost.app**.

## How it runs on FadeHost

- Free plan: 256 MB of memory, a quarter of a CPU, and a 3 GB disk under `/data`.
- The app deploys from the branch `fadehost-deploy`, not `main`. That branch is
  `main` plus a prebuilt `dist/`, because running `tsc` on the host is too heavy
  for the free plan. The "Deploy to FadeHost" workflow rebuilds and force-pushes
  it on every push to `main`, and FadeHost redeploys on every push to it.
- Build command `echo prebuilt`, start command `npm start`, `PORT=8080`.
- AegisDB keeps its files at `/data/aegis-db` (`AEGIS_DB_PATH`), which survives deploys.
- The web address sleeps after 15 minutes without requests and wakes on the
  next one. The bot's Discord connection is not affected.

## What to update

- Discord Developer Portal > OAuth2 > Redirects: add
  `https://aegis-d7af.fadehost.app/dashboard/callback`. The old
  `https://aegisdeno.fly.dev/dashboard/callback` can be removed once the new
  one works.
- Terms and Privacy URLs in the portal: `https://aegis-d7af.fadehost.app/terms`
  and `https://aegis-d7af.fadehost.app/privacy`.
- top.gg webhook: `https://aegis-d7af.fadehost.app/webhooks/topgg` (the older
  `/api/topgg/webhook` path still works).
- Stripe webhook, if Stripe subscriptions remain:
  `https://aegis-d7af.fadehost.app/api/stripe/webhook`.
- `SITE_URL` and `DASHBOARD_REDIRECT_URI` on FadeHost: unset (the defaults are
  the new address), or set to the new address.
- The `FLY_API_TOKEN` repository secret is no longer used and can be deleted.

## The old Fly address

Only one copy of the bot may run with a given `DISCORD_TOKEN`. Stop the Fly app
(`fly scale count 0 -a aegisdeno`) once FadeHost is serving, or commands and
timers can run twice.

`aegisdeno.fly.dev` is a known legacy host (`FLY_LEGACY_HOST` in
`src/web/legacyHost.ts`). If something still answers on that address, set
`LEGACY_HOSTS=aegisdeno.fly.dev` there and it sends visitors to the same path
on `SITE_URL` with a 301. The redirect is off by default, health checks are
never redirected, and a host that matches `SITE_URL` is never redirected to
itself.

## "Terms" or "Privacy" shows as down

The Fly app is stopped, so `aegisdeno.fly.dev` no longer answers at all and the
legacy redirect above cannot help. Every link in this repository (the site
footer, sitemap, OG tags, README and docs) points at the current address, and
the bot builds its links from `SITE_URL` with the helpers in
`src/config/links.ts` (`siteUrl()`, and `termsUrl()` / `privacyUrl()` for the
legal pages). If a Terms or Privacy
link is dead, it is set outside the code:

- Discord Developer Portal > General Information: **Terms of Service URL** and
  **Privacy Policy URL**. These are what Discord shows on the bot's profile and
  in the Add App screen. Set them to `https://aegis-d7af.fadehost.app/terms`
  and `https://aegis-d7af.fadehost.app/privacy`.
- Discord App Directory listing, top.gg and any other bot list: the same two
  links, plus the website and support links.
- `SITE_URL` on the host: a value still pointing at `aegisdeno.fly.dev` is now
  ignored (`DEAD_SITE_HOSTS`) and the default address is used instead.
