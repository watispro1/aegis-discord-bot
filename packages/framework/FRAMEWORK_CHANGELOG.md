# @aegis/framework changelog

Changes to the framework package in `packages/framework`, newest first. The
bot's own releases are in the root `CHANGELOG.md`. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow
semver (anything before 1.0.0 may change its API in a minor release).

## [0.1.0] - 2026-12-01

### Added
- `definePlugin`, `defineCommand` and `defineComponent`: plugins with commands,
  subcommands, components, client events and `onLoad`/`onReady`/`onUnload`
  hooks, with config types carried into every handler.
- Plugin validation and a registry that report every problem in one
  `DefinitionError` (names, descriptions, levels, cooldowns, versions,
  duplicates within and across plugins).
- Typed per-guild config: `field.boolean/number/string/choice/snowflake/list/record`,
  defaults, fallback for bad stored values, and patch checks that reject
  unknown, unsafe or invalid keys.
- `ConfigStore` with `MemoryConfigStore` and `MongoConfigStore`, and a
  `ConfigService` with a TTL cache, shared in-flight reads and write
  invalidation.
- Permission levels (everyone, moderator, admin, owner, developer) from
  Discord permissions, with per-guild user, role and command overrides.
- Cooldowns per command, subcommand and component, scoped to user, channel,
  guild or global, given back when a handler fails.
- Versioned customIds (`prefix:plugin:handler:vN:args`) with escaping, a
  100-character check, accepted older versions, owner-only buttons and a
  stale-button reply.
- `safeReply` that never throws and never pings.
- Slash-command payloads and `registerCommands` for global or per-guild
  registration.
- Permission overrides that can't be read refuse the run instead of being
  treated as "no overrides".
- `declaredLevel` and `levelFromPermissions` for help pages.
- Fork options: branding, customId prefix, owner ids, Premium hooks,
  replaceable member-facing messages, logger and error hook.
