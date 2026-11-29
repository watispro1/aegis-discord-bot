# Moving from aegisdeno.fly.dev to aegis-bot-live.fly.dev

The code now points everything at **https://aegis-bot-live.fly.dev** (read from
`SITE_URL` where it can be). A few settings live outside the repo and have to be
changed by hand. Work down this list in order.

## 0. Before you start

- On the new app, set `SITE_URL=https://aegis-bot-live.fly.dev`
  (`fly secrets set SITE_URL=https://aegis-bot-live.fly.dev -a aegis-bot-live`).
  The dashboard callback, canonical links, sitemap and bot embed links all follow it.
- If you set `DASHBOARD_REDIRECT_URI` on the new app, make it
  `https://aegis-bot-live.fly.dev/dashboard/callback`, or unset it so it follows `SITE_URL`.

## 1. Discord Developer Portal (https://discord.com/developers/applications)

Open the Aegis application.

**OAuth2 > Redirects**
- Add `https://aegis-bot-live.fly.dev/dashboard/callback` and save.
- Keep `https://aegisdeno.fly.dev/dashboard/callback` until the redirect app is
  live and you have signed in to the new dashboard once. Then remove it.

**General Information**
- Terms of Service URL: `https://aegis-bot-live.fly.dev/terms`
- Privacy Policy URL: `https://aegis-bot-live.fly.dev/privacy`
- Interactions Endpoint URL: Aegis uses the gateway, so this is normally empty.
  If you ever filled it in with the old address, change it to the new host or clear it.
- Linked Roles Verification URL: Aegis does not use linked roles. If this field
  has the old address in it, clear it.

**Installation** (if you use a custom install link)
- Make sure any install link or "Add App" settings do not point at the old host.

## 2. Bot listings and other links you control

- **top.gg**: website link, support/docs links, and the webhook URL. The webhook
  must become `https://aegis-bot-live.fly.dev/api/topgg/webhook` (the token stays the same).
- **Discord App Directory** (if listed): website, terms and privacy links.
- **Stripe** (only if premium checkout is on): the webhook endpoint becomes
  `https://aegis-bot-live.fly.dev/api/stripe/webhook`. Copy the new signing secret
  into `STRIPE_WEBHOOK_SECRET` if Stripe gives you a new one.
- Your support server: pinned messages, channel topics and the welcome screen
  (the text in `server.md` is already updated).
- GitHub repo "About" website link and any wiki pages.

## 3. Turn the old app into a redirect

**Important.** Right now the old `aegisdeno` app still runs the whole site and
the bot. Its status page reports the bot gateway as operational. If the new app
also runs with the same `DISCORD_TOKEN`, two copies of the bot are logged in at
once: commands can run twice and timers fire twice. The old app must stop running
the bot.

Follow `deploy/redirect-aegisdeno/README.md`. In short:

1. `fly scale count 0 -a aegisdeno` (stops the old bot).
2. Remove the old secrets, `DISCORD_TOKEN` first.
3. `cd deploy/redirect-aegisdeno && fly deploy -c fly.toml -a aegisdeno`.
4. `curl -sI https://aegisdeno.fly.dev/changelog` shows `301` and
   `location: https://aegis-bot-live.fly.dev/changelog`.

The main app also has a built-in safety net: if a request ever reaches it with
the host `aegisdeno.fly.dev` (for example, if the old hostname is attached to the
new app as a certificate), it answers with a 301 to `SITE_URL`. The list comes
from `LEGACY_HOSTS` (default `aegisdeno.fly.dev`; set it empty to turn it off).

## 4. After the cutover

- Sign in to https://aegis-bot-live.fly.dev/dashboard once to confirm OAuth works.
- Remove the old redirect URI from the Developer Portal (step 1).
- Check https://aegis-bot-live.fly.dev/status shows the bot online, and that only
  one app has machines running the bot: `fly status -a aegis-bot-live` and
  `fly status -a aegisdeno` (the second should be the small redirect only).
