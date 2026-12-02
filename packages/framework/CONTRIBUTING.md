# Contributing to @aegis/framework

The framework lives in this repository next to the bot, so the root
[CONTRIBUTING.md](../../CONTRIBUTING.md) applies: branch from `main`, open a
draft pull request, sign off every commit (`git commit -s`), and let CI pass.
A few things are specific to this package:

- **Keep it bot-neutral.** Nothing here may import from the bot (`src/`) or
  hard-code Aegis's name, ids, links or limits. Anything a fork would want to
  change is an option on `createFramework`.
- **discord.js is a peer dependency.** Don't add runtime dependencies without
  talking about it in an issue first.
- **Fail loudly.** A bad definition or option throws one error listing every
  problem. Don't add code paths that skip something with a warning.
- **Tests.** Every behaviour change needs a test in `test/` (node:test, no
  network, no database). Use the fakes in `test/fakes.ts` instead of real
  Discord objects.
- **Checks.** From the repository root: `npm run build:framework`,
  `npx tsc -p packages/framework/tsconfig.test.json`,
  `npx tsx --test packages/framework/test/*.test.ts` and `npm run lint`.
- **Compatibility.** customIds on old messages must keep routing. If you
  change the customId format or what a field accepts, say so in
  `FRAMEWORK_CHANGELOG.md` and bump the version in both `package.json` and
  `src/meta.ts`.
- **Style.** Strict TypeScript, files under 400 lines, short comments that say
  why, and no history comments.

The package is MIT-licensed (see [LICENSE](./LICENSE)); by contributing to it
you agree your changes are released under that licence.
