/**
 * The info plugin (/ping, /channelinfo) on djs-plugin 0.9.0, and the bridge
 * that runs plugins next to the commands in src/commands.
 */
import { test, before, mock } from "node:test";
import assert from "node:assert/strict";
import { MemoryConfigStore, createFramework, definePlugin, type Framework } from "djs-plugin";
import { createTestHarness } from "djs-plugin/testing";
import { commands, loadCommands, COMMAND_CATEGORIES } from "../src/commands/loader";
import { componentRouter } from "../src/bot/interactions";
import { aegisFramework } from "../src/framework/aegis";
import { UNKNOWN_SUBCOMMAND, frameworkCommands, levelText } from "../src/framework/bridge";
import { infoPlugin } from "../src/plugins/info";
import { notYoursMessage } from "../src/commands/shared/componentOwner";
import { EXPIRED_COMPONENT_MESSAGE } from "../src/bot/interactions/expired";
import { executeCommand } from "../src/commands/executor";

const GUILD = "100000000000000001";
const USER = "200000000000000002";
const OTHER = "200000000000000003";
const CHANNEL = "300000000000000004";

before(async () => {
  await loadCommands();
});

function testFramework(): Framework {
  return createFramework({
    branding: { name: "Thalor" },
    customIdPrefix: "aegis",
    store: new MemoryConfigStore(),
    plugins: [infoPlugin],
    defaultCooldownMs: 1500,
  });
}

type Payload = {
  content?: string | null;
  flags?: number;
  components?: Array<{ toJSON(): { components: Array<{ custom_id?: string; url?: string }> } }>;
};

function fakeClient() {
  return {
    uptime: 65_000,
    ws: { ping: 42 },
    guilds: { cache: { size: 3 } },
    user: { displayAvatarURL: () => "https://cdn.discordapp.com/a.png" },
  };
}

function pingInteraction(userId = USER, privateOption: boolean | null = null) {
  const sent: Payload[] = [];
  const edits: Payload[] = [];
  const i = {
    commandName: "ping",
    user: { id: userId },
    guildId: GUILD,
    channelId: CHANNEL,
    memberPermissions: { bitfield: 0n },
    member: { roles: [] },
    guild: { ownerId: OTHER },
    createdTimestamp: 1_000,
    client: fakeClient(),
    replied: false,
    deferred: false,
    options: { getSubcommand: () => null, getBoolean: () => privateOption },
    reply(p: Payload) {
      sent.push(p);
      i.replied = true;
      return Promise.resolve({ resource: { message: { createdTimestamp: 1_050 } } });
    },
    editReply(p: Payload) {
      edits.push(p);
      return Promise.resolve();
    },
    followUp(p: Payload) {
      sent.push(p);
      return Promise.resolve();
    },
  };
  return { i, sent, edits };
}

function buttonIds(p: Payload | undefined): string[] {
  return (p?.components ?? []).flatMap((row) =>
    row.toJSON().components.map((c) => c.custom_id ?? `link:${c.url ?? ""}`),
  );
}

test("/ping and /channelinfo come from the plugin: same options, General category, framework cooldowns", () => {
  for (const name of ["ping", "channelinfo"]) {
    const cmd = commands.get(name);
    assert.ok(cmd, `/${name} is loaded`);
    assert.equal(cmd.category, "general");
    assert.equal(cmd.cooldownMs, 0, "the executor's cooldown is off; the framework applies it");
    const options =
      (cmd.data.toJSON() as { options?: Array<{ name: string; required?: boolean }> }).options ??
      [];
    assert.ok(options.every((o) => !o.required), `/${name} has no required options`);
  }
  assert.deepEqual(commands.get("ping")?.botPermissions, ["EmbedLinks"]);
  assert.equal(commands.get("channelinfo")?.guildOnly, true);
  assert.deepEqual(
    (commands.get("channelinfo")?.data.toJSON() as { contexts?: number[] }).contexts,
    [0],
  );
});

test("the Thalor framework instance uses the aegis prefix and its own messages", () => {
  assert.equal(aegisFramework.options.customIdPrefix, "aegis");
  assert.equal(aegisFramework.options.branding.name, "Thalor");
  assert.equal(aegisFramework.options.messages.staleComponent(), EXPIRED_COMPONENT_MESSAGE);
  assert.equal(aegisFramework.options.messages.notYours("/ping"), notYoursMessage("ping"));
  assert.match(
    aegisFramework.options.messages.cooldown("/ping", 2),
    /Please wait \*\*2s\*\* before using `\/ping` again/,
  );
  assert.match(
    aegisFramework.options.messages.missingBotPermissions(["EmbedLinks"]),
    /Embed Links/,
  );
});

test("framework customIds go to the framework route first; older ids keep their routes", () => {
  assert.equal(componentRouter.find(`aegis:info:ping-refresh:v1:${USER}`)?.route.name, "framework");
  assert.equal(componentRouter.find("aegis:anything")?.route.name, "framework");
  assert.notEqual(componentRouter.find("verify_start")?.route.name, "framework");
  assert.notEqual(componentRouter.find("poll_end")?.route.name, "framework");
  assert.equal(
    componentRouter.find("ping_refresh"),
    null,
    "the old collector id is left to the expired-button reply",
  );
});

test("/ping replies, then edits in the telemetry embed with an owner-bound Refresh button", async () => {
  const fw = testFramework();
  const { i, sent, edits } = pingInteraction();
  assert.equal(await fw.runCommand(i as never), true);
  assert.equal(sent[0]?.content, "🏓 Pinging gateway and database...");
  assert.equal(sent[0]?.flags, undefined, "public by default, as before");
  const ids = buttonIds(edits[0]);
  assert.equal(ids[0], `aegis:info:ping-refresh:v1:${USER}`);
  assert.ok(ids.some((id) => id.startsWith("link:") && id.includes("/status")));
});

test("/ping honours the private option and the server's privateByDefault setting", async () => {
  const fw = testFramework();
  const chosen = pingInteraction(USER, true);
  await fw.runCommand(chosen.i as never);
  assert.equal(chosen.sent[0]?.flags, 64);

  await fw.setPluginConfig("info", GUILD, { privateByDefault: true });
  const byDefault = pingInteraction(OTHER);
  await fw.runCommand(byDefault.i as never);
  assert.equal(byDefault.sent[0]?.flags, 64);
  const overridden = pingInteraction("200000000000000009", false);
  await fw.runCommand(overridden.i as never);
  assert.equal(overridden.sent[0]?.flags, undefined, "an explicit private:false still wins");
});

test("Refresh button uses defineButton + defer: 'update', blocks wrong users and non-button interactions", async () => {
  const h = await createTestHarness({
    branding: { name: "Thalor" },
    customIdPrefix: "aegis",
    plugins: [infoPlugin],
    messages: {
      notYours: (label) => notYoursMessage(label.replace(/^\//, "")),
      staleComponent: () => EXPIRED_COMPONENT_MESSAGE,
    },
  });
  try {
    const id = h.framework.customId("info", "ping-refresh", USER);
    // Wrong user is blocked before deferUpdate runs.
    const wrongUser = await h.press(id, { userId: OTHER, guildId: GUILD });
    assert.equal(wrongUser.lastReply, notYoursMessage("ping"));
    assert.equal(wrongUser.interaction.deferred, false);

    // Non-button interaction (select menu) is rejected by defineButton's kind guard before gates.
    const wrongKind = await h.select(id, ["x"], { userId: USER, guildId: GUILD });
    assert.equal(wrongKind.lastReply, EXPIRED_COMPONENT_MESSAGE);
  } finally {
    await h.dispose();
  }
});

test("the Overwrites button enforces guildOnly, checks channel visibility, and cools down with virtual clock", async () => {
  const h = await createTestHarness({
    branding: { name: "Thalor" },
    customIdPrefix: "aegis",
    plugins: [infoPlugin],
  });
  try {
    const id = h.framework.customId("info", "channel-overwrites", CHANNEL);
    // guildOnly gate rejects DM presses before running the handler.
    const inDm = await h.press(id, { userId: USER, guildId: null });
    assert.match(inDm.lastReply ?? "", /server/i);
  } finally {
    await h.dispose();
  }

  const fw = testFramework();
  const replies: string[] = [];
  const hidden = {
    id: CHANNEL,
    name: "staff",
    permissionsFor: () => ({ has: () => false }),
    permissionOverwrites: { cache: new Map() },
  };
  const press = (channels: Map<string, unknown>, userId: string) => ({
    customId: fw.customId("info", "channel-overwrites", CHANNEL),
    user: { id: userId },
    guildId: GUILD,
    channelId: CHANNEL,
    memberPermissions: { bitfield: 0n },
    member: { roles: [] },
    replied: false,
    deferred: false,
    isButton: () => true,
    guild: {
      id: GUILD,
      ownerId: OTHER,
      roles: { cache: new Map() },
      channels: { cache: channels, fetch: () => Promise.reject(new Error("Unknown Channel")) },
      members: { fetch: () => Promise.reject(new Error("Unknown Member")) },
    },
    reply: (p: { content: string }) => {
      replies.push(p.content);
      return Promise.resolve();
    },
  });
  await fw.runComponent(press(new Map(), USER) as never);
  await fw.runComponent(press(new Map([[CHANNEL, hidden]]), OTHER) as never);
  await fw.runComponent(press(new Map([[CHANNEL, hidden]]), OTHER) as never);
  const unknown = { ...hidden, permissionsFor: () => null };
  await fw.runComponent(press(new Map([[CHANNEL, unknown]]), "200000000000000077") as never);
  assert.deepEqual(
    replies,
    [
      "❌ That channel no longer exists.",
      "❌ You can't see that channel.",
      "Please wait 2s before using /channelinfo again.",
      "❌ You can't see that channel.",
    ],
    "unknown permissions count as hidden",
  );
});

test("the bridge refuses a plugin command in a category /help doesn't have", () => {
  const odd = definePlugin({
    name: "odd",
    meta: { category: "games" },
    commands: [{ name: "dice", description: "Roll", run: () => Promise.resolve() }],
  });
  const fw = createFramework({
    branding: { name: "Fork" },
    store: new MemoryConfigStore(),
    plugins: [odd],
  });
  assert.throws(() => frameworkCommands(fw, COMMAND_CATEGORIES), /category "games"/);
});

test("a subcommand Discord still shows but the plugin dropped gets a clear reply, not silence", async () => {
  const tools = definePlugin({
    name: "tools",
    commands: [
      {
        name: "tool",
        description: "Tools",
        subcommands: [{ name: "a", description: "A", run: () => Promise.resolve() }],
      },
    ],
  });
  const fw = createFramework({
    branding: { name: "Fork" },
    store: new MemoryConfigStore(),
    plugins: [tools],
  });
  const [legacy] = frameworkCommands(fw, COMMAND_CATEGORIES);
  const replies: string[] = [];
  const i = {
    commandName: "tool",
    options: { getSubcommand: () => "gone" },
    user: { id: USER },
    guildId: GUILD,
    replied: false,
    deferred: false,
    reply: (p: { content: string }) => {
      replies.push(p.content);
      return Promise.resolve();
    },
  };
  await legacy?.execute(i as never);
  assert.deepEqual(replies, [UNKNOWN_SUBCOMMAND]);
});

test("the bridge wires per-subcommand autocomplete, subcommandGroups autocomplete, and declarative defer", () => {
  const noop = () => Promise.resolve();
  const plugin = definePlugin({
    name: "bridgecheck",
    commands: [
      {
        name: "subac",
        description: "Subcommand autocomplete",
        subcommands: [{ name: "find", description: "Find", run: noop, autocomplete: noop }],
      },
      {
        name: "groupac",
        description: "Group autocomplete and defer",
        subcommandGroups: [
          {
            name: "items",
            description: "Items",
            subcommands: [
              { name: "get", description: "Get", defer: "ephemeral", run: noop, autocomplete: noop },
            ],
          },
        ],
      },
      {
        name: "deferred",
        description: "Top-level defer",
        defer: true,
        run: noop,
      },
    ],
  });
  const fw = createFramework({
    branding: { name: "Fork" },
    store: new MemoryConfigStore(),
    plugins: [plugin],
  });
  const [subac, groupac, deferred] = frameworkCommands(fw, COMMAND_CATEGORIES);
  assert.equal(typeof subac?.autocomplete, "function");
  assert.equal(subac?.noAutoDefer, false);
  assert.equal(typeof groupac?.autocomplete, "function");
  assert.equal(groupac?.noAutoDefer, true);
  assert.equal(deferred?.autocomplete, undefined);
  assert.equal(deferred?.noAutoDefer, true);
});

test("/help sees a plugin command's level and cooldown, not the executor's empty ones", () => {
  assert.equal(commands.get("ping")?.displayCooldownMs, 1500);
  assert.equal(commands.get("channelinfo")?.displayCooldownMs, 2000);
  assert.equal(
    "visibleTo" in (commands.get("ping") ?? {}),
    false,
    "everyone-level commands need no extra check",
  );

  const run = () => Promise.resolve();
  const staff = definePlugin({
    name: "staff",
    commands: [
      { name: "audit", description: "Audit", level: "admin", run },
      {
        name: "notes",
        description: "Notes",
        level: "admin",
        subcommands: [
          { name: "add", description: "Add", run },
          { name: "list", description: "List", level: "moderator", run },
        ],
      },
    ],
  });
  const fw = createFramework({
    branding: { name: "Fork" },
    store: new MemoryConfigStore(),
    plugins: [staff],
  });
  const [audit, notes] = frameworkCommands(fw, COMMAND_CATEGORIES);
  assert.equal(audit?.accessText, "Admin level");
  assert.equal(audit?.visibleTo?.(0n, true), false);
  assert.equal(audit?.visibleTo?.(1n << 5n, true), true, "Manage Server is admin");
  assert.equal(audit?.visibleTo?.(1n << 5n, false), false);
  assert.equal(notes?.accessText, "Moderator level", "the lowest subcommand level decides who sees it");
  assert.equal(notes?.visibleTo?.(1n << 2n, true), true);
  assert.equal(levelText(42), "Level 42");
});

test("mixed subcommands: only the subcommand that declares defer skips the executor's slow-command guard", async () => {
  let started!: () => void;
  const handlerStarted = new Promise<void>((resolve) => {
    started = resolve;
  });
  let release!: () => void;
  const blocker = new Promise<void>((resolve) => {
    release = resolve;
  });
  const plugin = definePlugin({
    name: "mixeddefer",
    commands: [
      {
        name: "mixed",
        description: "Mixed defer",
        subcommands: [
          { name: "declared", description: "Declared", defer: "ephemeral", run: async () => { await blocker; } },
          { name: "plain", description: "Plain", run: async () => { started(); await blocker; } },
        ],
      },
    ],
  });
  const fw = createFramework({
    branding: { name: "Fork" },
    store: new MemoryConfigStore(),
    plugins: [plugin],
  });
  const [mixed] = frameworkCommands(fw, COMMAND_CATEGORIES);
  const setting = mixed?.noAutoDefer;
  if (typeof setting !== "function") assert.fail("mixed subcommands must decide the guard per interaction");
  const probe = (subcommand: string) => ({ options: { getSubcommand: () => subcommand, getSubcommandGroup: () => null } });
  assert.equal(setting(probe("declared") as never), true, "the declarative-defer subcommand skips the guard");
  assert.equal(setting(probe("plain") as never), false, "the sibling without defer keeps the guard");

  const deferCalls: Array<Record<string, unknown> | undefined> = [];
  const plain = {
    commandName: "mixed",
    user: { id: USER, tag: "user#0001" },
    guildId: GUILD,
    channelId: CHANNEL,
    memberPermissions: { bitfield: 0n, has: () => true },
    member: { roles: [] },
    guild: { ownerId: OTHER },
    options: { getSubcommand: () => "plain", getSubcommandGroup: () => null },
    replied: false,
    deferred: false,
    async deferReply(options?: Record<string, unknown>) {
      deferCalls.push(options);
      plain.deferred = true;
    },
    async reply(p: { content?: string }) {
      plain.replied = true;
      return p;
    },
    async editReply() {
      return {};
    },
    async followUp() {
      return {};
    },
  };
  const settle = async () => {
    for (let i = 0; i < 10; i++) await new Promise((resolve) => setImmediate(resolve));
  };

  mock.timers.enable({ apis: ["setTimeout"] });
  try {
    const running = executeCommand(mixed!, plain as never);
    await handlerStarted;
    await settle();
    mock.timers.tick(2500);
    await settle();
    assert.equal(deferCalls.length, 1, "the slow plain sibling still gets auto-deferred");
    release();
    await running;
  } finally {
    mock.timers.reset();
  }
});
