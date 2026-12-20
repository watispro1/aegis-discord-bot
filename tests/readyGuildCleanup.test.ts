/**
 * The ClientReady guild-command cleanup in src/main.ts runs only for the guilds
 * listed in DISCORD_CLEAR_GUILD_IDS, and not at all when it is unset (it used
 * to make one REST call per guild on every boot).
 *
 * main.ts starts the bot when imported, so this test runs the cleanup block
 * itself: it is cut out of the source, its one TypeScript cast removed, and run
 * with a fake REST client, guild cache and logger.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const MAIN = readFileSync(join(__dirname, "..", "src", "main.ts"), "utf8");

function cleanupBlock(): string {
  const start = MAIN.indexOf("// Clear leftover guild commands");
  assert.ok(start > 0, "main.ts has the ClientReady cleanup");
  const end = MAIN.indexOf("await startFramework(c)", start);
  assert.ok(end > start, "the cleanup comes before the framework starts");
  return MAIN.slice(start, end).replace(/\)\s+as unknown\[\];/g, ");");
}

interface Calls {
  get: string[];
  put: string[];
}

async function runCleanup(
  env: string | undefined,
  guildIds: string[],
  existing = 2,
): Promise<Calls> {
  const calls: Calls = { get: [], put: [] };
  class REST {
    setToken() {
      return this;
    }
    async get(route: string) {
      calls.get.push(route);
      return Array.from({ length: existing }, () => ({}));
    }
    async put(route: string) {
      calls.put.push(route);
      return [];
    }
  }
  const Routes = {
    applicationGuildCommands: (app: string, guild: string) =>
      `/applications/${app}/guilds/${guild}/commands`,
  };
  const c = { guilds: { cache: new Map(guildIds.map((id) => [id, { name: "Guild " + id }])) } };
  const logger = { info: () => undefined, debug: () => undefined };
  const fakeProcess = { env: env === undefined ? {} : { DISCORD_CLEAR_GUILD_IDS: env } };
  const AsyncFunction = Object.getPrototypeOf(async () => undefined).constructor as new (
    ...args: string[]
  ) => (...values: unknown[]) => Promise<void>;
  const fn = new AsyncFunction(
    "c",
    "REST",
    "Routes",
    "TOKEN",
    "APPLICATION_ID",
    "logger",
    "process",
    cleanupBlock(),
  );
  await fn(c, REST, Routes, "token", "app", logger, fakeProcess);
  return calls;
}

const GUILDS = ["111111111111111111", "222222222222222222", "333333333333333333"];

test("ready cleanup: skipped entirely when DISCORD_CLEAR_GUILD_IDS is unset", async () => {
  const calls = await runCleanup(undefined, GUILDS);
  assert.deepEqual(calls, { get: [], put: [] }, "no REST calls at all");
});

test("ready cleanup: skipped when DISCORD_CLEAR_GUILD_IDS is empty or only commas", async () => {
  assert.deepEqual(await runCleanup("", GUILDS), { get: [], put: [] });
  assert.deepEqual(await runCleanup(" , ,", GUILDS), { get: [], put: [] });
});

test("ready cleanup: only the listed guilds the bot is in are cleared", async () => {
  const calls = await runCleanup(` ${GUILDS[1]} ,999999999999999999`, GUILDS);
  assert.deepEqual(calls.get, [`/applications/app/guilds/${GUILDS[1]}/commands`]);
  assert.deepEqual(calls.put, [`/applications/app/guilds/${GUILDS[1]}/commands`]);
});

test("ready cleanup: a listed guild with no guild commands is read but not written", async () => {
  const calls = await runCleanup(GUILDS[0], GUILDS, 0);
  assert.equal(calls.get.length, 1);
  assert.equal(calls.put.length, 0);
});

test("main.ts stops the top.gg stats poster and vote reminders on shutdown", () => {
  assert.match(
    MAIN,
    /name: "top\.gg stats", run: async \(\) => \{ const \{ stopTopGG \} = await import\("\.\/services\/topgg"\); stopTopGG\(\); \}/,
  );
  assert.match(
    MAIN,
    /name: "vote reminders", run: async \(\) => \{ const \{ stopVoteReminders \} = await import\("\.\/services\/topggReminders"\); stopVoteReminders\(\); \}/,
  );
  assert.ok(
    MAIN.indexOf('name: "top.gg stats"') < MAIN.indexOf('name: "discord client"'),
    "timers stop before the client disconnects",
  );
});
