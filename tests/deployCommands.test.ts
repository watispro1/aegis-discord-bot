/** deploy-commands: dry runs never mutate, and the guild-only preview shows the global clear. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { Routes } from "discord.js";
import { parseDeployArgs, runDeploy, type DeployRest } from "../scripts/deploy-commands";

const APP = "900000000000000001";
const TEST_GUILD = "900000000000000002";
const OTHER_GUILD = "900000000000000003";

type Call = { method: "get" | "put"; route: string; body?: unknown };

function fakeRest(handlers: {
  guilds?: Array<{ id: string; name: string }>;
  guildCommands?: Record<string, unknown[]>;
  globalCommands?: unknown[];
}) {
  const calls: Call[] = [];
  const rest: DeployRest = {
    async get(route) {
      calls.push({ method: "get", route });
      if (route === "/users/@me/guilds") return handlers.guilds ?? [];
      if (route.includes("/guilds/")) {
        const guildId = route.split("/guilds/")[1]?.split("/")[0] ?? "";
        return handlers.guildCommands?.[guildId] ?? [];
      }
      return handlers.globalCommands ?? [];
    },
    async put(route, options) {
      calls.push({ method: "put", route, body: options.body });
      return {};
    },
  };
  return { rest, calls };
}

test("--clean-guilds --dry-run (and -c -n) previews the cleanup and sends no PUT", async () => {
  assert.deepEqual(parseDeployArgs(["-c", "-n"]), {
    cleanGuildsOnly: true,
    guildOnly: false,
    dryRun: true,
  });
  assert.deepEqual(parseDeployArgs(["--clean-guilds", "--dry-run"]), {
    cleanGuildsOnly: true,
    guildOnly: false,
    dryRun: true,
  });

  const { rest, calls } = fakeRest({
    guilds: [{ id: OTHER_GUILD, name: "Other" }],
    guildCommands: {
      [TEST_GUILD]: [{ name: "ban", type: 1 }, { name: "ping", type: 1 }],
      [OTHER_GUILD]: [{ name: "ban", type: 1 }],
    },
  });
  const result = await runDeploy({
    rest,
    applicationId: APP,
    testGuildId: TEST_GUILD,
    commandData: [],
    args: parseDeployArgs(["-c", "-n"]),
  });

  assert.equal(result.mode, "clean-guilds");
  assert.deepEqual(result.guildsCleared, [
    { guildId: TEST_GUILD, commands: 2 },
    { guildId: OTHER_GUILD, commands: 1 },
  ]);
  assert.deepEqual(
    calls.filter((c) => c.method === "put"),
    [],
    "dry-run cleanup sends no PUT and deletes nothing",
  );
  assert.ok(calls.some((c) => c.method === "get" && c.route === Routes.applicationGuildCommands(APP, TEST_GUILD)));
});

test("--clean-guilds without --dry-run still clears the guild commands", async () => {
  const { rest, calls } = fakeRest({
    guildCommands: { [TEST_GUILD]: [{ name: "ban", type: 1 }] },
  });
  await runDeploy({
    rest,
    applicationId: APP,
    testGuildId: TEST_GUILD,
    commandData: [],
    args: parseDeployArgs(["--clean-guilds"]),
  });
  const puts = calls.filter((c) => c.method === "put");
  assert.deepEqual(
    puts.map((c) => ({ route: c.route, body: c.body })),
    [{ route: Routes.applicationGuildCommands(APP, TEST_GUILD), body: [] }],
  );
});

test("--guild-only --dry-run includes the global command clear in the preview and sends no PUT", async () => {
  const commandData = [
    { name: "ping", type: 1, description: "Ping" },
    { name: "kick", type: 1, description: "Kick" },
  ];
  const { rest, calls } = fakeRest({
    guildCommands: {
      [TEST_GUILD]: [{ name: "ping", type: 1, description: "Ping" }],
    },
    globalCommands: [
      { name: "ban", type: 1, description: "Ban" },
      { name: "ping", type: 1, description: "Ping" },
    ],
  });
  const result = await runDeploy({
    rest,
    applicationId: APP,
    testGuildId: TEST_GUILD,
    commandData,
    args: parseDeployArgs(["--guild-only", "--dry-run"]),
  });

  assert.equal(result.mode, "guild-only");
  assert.deepEqual(result.diff?.added, ["kick"]);
  assert.deepEqual(result.diff?.unchanged, ["ping"]);
  assert.deepEqual(result.globalCleared, ["ban", "ping"], "the real --guild-only clears global commands");
  assert.deepEqual(
    calls.filter((c) => c.method === "put"),
    [],
    "the preview never calls PUT",
  );
  assert.ok(calls.some((c) => c.method === "get" && c.route === Routes.applicationCommands(APP)));
});

test("--guild-only --dry-run shows no global clear when there are no global commands", async () => {
  const { rest } = fakeRest({ globalCommands: [] });
  const result = await runDeploy({
    rest,
    applicationId: APP,
    testGuildId: TEST_GUILD,
    commandData: [{ name: "ping", type: 1, description: "Ping" }],
    args: parseDeployArgs(["--guild-only", "--dry-run"]),
  });
  assert.equal(result.mode, "guild-only");
  assert.equal(result.globalCleared, undefined);
});
