# Redirect for the old address (aegisdeno.fly.dev)

A tiny Node server with no dependencies. Every request gets a `301` to the
same path and query on https://aegis-bot-live.fly.dev. `/healthz` answers `200`.
It never runs the bot and holds no secrets.

## Check it locally

```bash
node deploy/redirect-aegisdeno/verify.js
```

The same checks also run in `tests/domainMove.test.ts`.

## Deploy (the owner does this, once the new site is confirmed working)

Run these from the repo root. They replace whatever the `aegisdeno` app runs
today, so do them only after the new app has the bot online.

1. Stop the bot on the old app so only one copy logs in with the token:

   ```bash
   fly scale count 0 -a aegisdeno
   ```

2. Remove the old secrets from the old app. The redirect needs none of them,
   and removing `DISCORD_TOKEN` makes sure the old app can never log in again:

   ```bash
   fly secrets list -a aegisdeno
   fly secrets unset DISCORD_TOKEN MONGO_URI DISCORD_CLIENT_SECRET DASHBOARD_SESSION_SECRET --stage -a aegisdeno
   ```

   (Unset any other secret names the list shows too. `--stage` applies them with the next deploy.)

3. Deploy the redirect from its folder:

   ```bash
   cd deploy/redirect-aegisdeno
   fly deploy -c fly.toml -a aegisdeno
   ```

   If Fly says a machine still has a volume attached, list machines with
   `fly machines list -a aegisdeno`, destroy the old ones with
   `fly machines destroy <id> -a aegisdeno --force`, and deploy again. The old
   `aegis_data` volume can be deleted later with `fly volumes destroy <id> -a aegisdeno`
   once you are sure nothing on it is needed.

4. Check it:

   ```bash
   curl -sI https://aegisdeno.fly.dev/changelog | grep -i -E '^(HTTP|location)'
   # HTTP/2 301
   # location: https://aegis-bot-live.fly.dev/changelog
   curl -s https://aegisdeno.fly.dev/healthz   # ok
   ```

To undo, redeploy the main app to `aegisdeno` from the repo root as before.
