# Contributing to Thalor

Thanks for your interest in improving Thalor. Please read this before opening a
pull request.

## Before you start

- **Licence.** Thalor is source-available, not open source: the code is
  proprietary and all rights are reserved (see [`LICENSE`](./LICENSE) and the
  [README](./README.md#licence)). Versions before 3.13.0 were MIT-licensed.
  Pull requests are welcome, but the maintainer decides what is merged. For
  anything larger than a small fix, open an issue first so we can agree on the
  approach before you spend time on it.
- **Conduct.** Everyone taking part is expected to follow the
  [Code of Conduct](./CODE_OF_CONDUCT.md).
- **Security problems** go through [`SECURITY.md`](./SECURITY.md) (also at
  https://aegis-d7af.fadehost.app/security), never a public issue, pull request or the
  support server.
- **Questions** are welcome in the
  [support server](https://discord.gg/kyRXD5S89N).

## Setting up

You need Node.js 22 or newer (what `package.json`, CI and the Docker image use)
and, to run the bot itself, a MongoDB database and a Discord application. The
tests do not need either. Running your own copy of the bot needs the
maintainer's written permission (see [`LICENSE`](./LICENSE)), so ask in an
issue or the support server before you set one up.

```bash
git clone https://github.com/watispro1/aegis-discord-bot.git
cd aegis-discord-bot
npm ci
cp .env.example .env   # only needed to run the bot; see the README for each variable
npm run dev
```

## The plugin framework

New features are built as plugins on
[MythicalPluginMk3](https://github.com/watispro1/MythicalPluginMk3), an
MIT-licensed framework in its own repository that Thalor installs from a git
tag (`mythicalpluginmk3` in `package.json`). Thalor's plugins are in
`src/plugins/`, and `src/framework/` connects them to the rest of the bot.
Changes to the framework itself go to its repository: release a new tag
there, then bump the tag here.

## Branches and pull requests

1. Branch from an up-to-date `main`, with a short descriptive name such as
   `fix/ticket-autoclose` or `feat/site-search`.
2. Keep each pull request to one change. Open it as a draft while you are still
   working.
3. Fill in the pull request template: what changed, why, and how you tested it.
4. CI must pass. The maintainer reviews and merges, and nothing is pushed to
   `main` directly. Deploys to FadeHost are manual (see `DEPLOYMENT.md`).

## Contributor terms

Thalor is proprietary (see [`LICENSE`](./LICENSE)), so contributions are made
on these terms instead of an open-source licence or a Developer Certificate of
Origin sign-off. By opening a pull request, or otherwise submitting code,
documentation or other material to this repository, you agree that:

1. **You have the right to submit it.** The contribution is your own work, or
   you have permission to contribute it on these terms, and it does not include
   code under a licence that conflicts with them (for example copyleft code).
   If your employer has rights in your work, you have its permission.
2. **You license it to the owner.** You grant the Thalor maintainer
   (watispro1) a perpetual, worldwide, non-exclusive, royalty-free,
   irrevocable licence to use, copy, modify, distribute, sublicense and
   otherwise exploit the contribution as part of Thalor or otherwise, including
   under the proprietary licence. You keep the copyright in your contribution.
3. **There is no open-source grant.** Contributing does not give you or anyone
   else any licence to Thalor's code beyond what [`LICENSE`](./LICENSE) already
   allows, and the maintainer is under no obligation to merge or use your
   contribution.
4. **No warranty.** The contribution is provided as is.

A `Signed-off-by:` line is no longer required (it was until 4.8.0; see
[#106](https://github.com/watispro1/aegis-discord-bot/issues/106)). Commits that
already have one are fine.

## Tests and checks

Run these before you push. CI runs the first two on every push and pull request.

```bash
npm run typecheck              # tsc --noEmit
npm test                       # unit tests, build, then the web smoke test
```

`npm test` runs `npm run test:unit` (every `tests/*.test.ts` file), then
`npm run build`, then `scripts/smoke-web.ts`, which starts the website with a
stub Discord client and checks every route, the security headers, cache
headers, the changelog pages and more.

Also useful:

```bash
npx tsx scripts/audit-site.ts  # broken links and anchors, unstyled classes, dead CSS
npm run preview:site           # static copy of the site in dist/site
```

Add or update tests with your change. Pure logic belongs in a module without
Discord or Mongo imports so it can be unit tested directly; see
`src/services/ticketTranscript.ts` or `src/web/notFound.ts` for the pattern.

## Changelogs and versions

Every user-facing change gets a changelog entry in the same pull request.

- Bot, website and repository changes go in [`CHANGELOG.md`](./CHANGELOG.md).
- Dashboard changes (anything under `/dashboard`) go in
  [`DASHBOARD_CHANGELOG.md`](./DASHBOARD_CHANGELOG.md). The dashboard has its
  own version numbers.
- Both follow [Keep a Changelog](https://keepachangelog.com/en/1.1.0/): a
  `## [x.y.z] - YYYY-MM-DD` heading, then `### Added`, `### Changed`,
  `### Fixed`, `### Removed`, `### Deprecated` or `### Security` sections
  (the dashboard log also allows `### Known limitations`).
- **Always add a dated, numbered release, never an "upcoming" or placeholder
  section.** The website renders these files directly, and the smoke test fails
  if a page shows an undated release.
- When you add a release, bump the version to match: `VERSION` in
  `src/version.ts` and `version` in `package.json` and `package-lock.json`
  (`npm version x.y.z --no-git-tag-version`) for the bot, or
  `DASHBOARD_VERSION` in `src/version.ts` for the dashboard. The tests check
  that the newest changelog entry matches.
- Write entries for the people who use Thalor: say what changed for them, in
  plain words, and name commands and settings exactly.

## Style

- TypeScript, strict mode, CommonJS output. Run the typecheck.
- Match the code around you: two-space indentation, double quotes, semicolons.
- The website is plain server-rendered HTML from template strings in
  `src/web/`. Keep it that way:
  - No inline scripts or styles; the content security policy blocks them.
    Scripts go in `src/web/client/` (or `dashboard/client.ts`), styles in
    `src/web/theme/`.
  - Escape everything that comes from users or config (`escapeHtml`,
    `safeUrl`).
  - No third-party requests: no CDNs, fonts or analytics.
  - Phones: no horizontal scrolling at 360, 375 or 414px wide, form text at
    least 16px on small and touch screens, and tap targets at least 44px.
  - Accessibility: headings in order, labels on every input, visible focus,
    and text that reads at 4.5:1 contrast.
- Website copy must describe what the code actually does. If you change a
  feature, update `content.ts`, the docs page and, if it changes what is stored
  or for how long, the privacy policy in `pages/legal.ts`.
- Never commit secrets. `.env` is ignored by git; keep it that way.
