# Domain move (reverted)

On 2026-11-23 the site was set to move from aegisdeno.fly.dev to a new Fly app,
aegis-bot-live.fly.dev. Deploys to the new app kept failing with "unauthorized"
(the repo's `FLY_API_TOKEN` belongs to the account that owns `aegisdeno`), so the
move was reverted on 2026-11-29.

The site, dashboard and bot run on the Fly app **aegisdeno** at
**https://aegisdeno.fly.dev**.

## What to keep

- Discord Developer Portal > OAuth2 > Redirects: keep
  `https://aegisdeno.fly.dev/dashboard/callback`. If
  `https://aegis-bot-live.fly.dev/dashboard/callback` was added, it can be removed.
- Terms and Privacy URLs in the portal: `https://aegisdeno.fly.dev/terms` and
  `https://aegisdeno.fly.dev/privacy`.
- top.gg webhook: `https://aegisdeno.fly.dev/api/topgg/webhook`.
- `SITE_URL` on the `aegisdeno` app: unset, or `https://aegisdeno.fly.dev`.
  `DASHBOARD_REDIRECT_URI`: unset, or `https://aegisdeno.fly.dev/dashboard/callback`.
- `LEGACY_HOSTS`: leave unset. The redirect is off by default, and a host that
  matches `SITE_URL` is never redirected, so the site cannot redirect to itself.

## The aegis-bot-live app

If the `aegis-bot-live` app exists and has machines running with the same
`DISCORD_TOKEN`, two copies of the bot are logged in at once and commands and
timers can run twice. Stop it (`fly scale count 0 -a aegis-bot-live`) or delete
it, and check `fly status -a aegisdeno` shows the only running bot.

The standalone redirect app that used to live in `deploy/redirect-aegisdeno/`
was removed with the revert; it is in the git history if a move is tried again.
