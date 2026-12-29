/**
 * Verifies core invariants documented in context.md:
 * - Shutdown stops native Discord AutoMod sync timers and bounds framework unload.
 * - /watchlist add enforces moderator role hierarchy on guild members.
 * - /dehoist member rejects self-targeting and enforces moderator role hierarchy.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { createAutoSyncer } from "../src/services/discordAutomod/autoSync";
import { command as watchlistCommand } from "../src/commands/moderation/watchlist";
import { command as dehoistCommand } from "../src/commands/moderation/dehoist";

test("createAutoSyncer.cancelAll clears every pending debounced timer", () => {
  const scheduled = new Map<number, () => void>();
  let nextId = 1;
  const cleared: number[] = [];
  let ran = 0;

  const syncer = createAutoSyncer({
    store: {
      load: async () => null,
      save: async () => {},
      clear: async () => {},
    },
    run: async () => {
      ran++;
      return null;
    },
    actor: () => ({ id: "1", name: "Thalor" }),
    setTimer: (fn) => {
      const id = nextId++;
      scheduled.set(id, fn);
      return id;
    },
    clearTimer: (handle) => {
      const id = handle as number;
      cleared.push(id);
      scheduled.delete(id);
    },
  });

  syncer.schedule("guild-1");
  syncer.schedule("guild-2");
  assert.deepEqual(syncer.pending().sort(), ["guild-1", "guild-2"]);

  syncer.cancelAll();
  assert.deepEqual(syncer.pending(), []);
  assert.equal(cleared.length, 2);
  assert.equal(scheduled.size, 0);
  assert.equal(ran, 0);
});

test("src/main.ts stops native automod sync on shutdown and bounds framework unload", () => {
  const main = fs.readFileSync("src/main.ts", "utf8");
  assert.match(main, /name: "native automod sync",\s*run: \(\) => stopNativeAutoSync\(\)/);
  assert.match(
    main,
    /name: "framework plugins",\s*run: \(\) => aegisFramework\.unload\(\),\s*timeoutMs: 5_000/,
  );
  assert.doesNotMatch(main, /so Fly sees a crash/);
});

function fakeGuildWithRoles(
  ownerId: string,
  rolesByUser: Record<string, { pos: number; name: string; tag: string }>,
) {
  const membersMap = new Map(
    Object.entries(rolesByUser).map(([id, r]) => [
      id,
      {
        id,
        displayName: `!${r.tag}`,
        user: { id, tag: r.tag, bot: false },
        roles: { highest: { position: r.pos, name: r.name } },
        permissions: { has: () => false },
        manageable: true,
      },
    ]),
  );
  const guild = {
    id: "100000000000000001",
    ownerId,
    members: {
      cache: membersMap,
      fetch: async (id: string) => {
        const m = membersMap.get(id);
        if (!m) throw new Error("Unknown Member");
        return m;
      },
    },
  };
  const client = {
    guilds: {
      fetch: async (id: string) => (id === guild.id ? guild : null),
    },
  };
  return { guild, client, membersMap };
}

test("/watchlist add blocks a junior moderator from watching a higher-ranked member", async () => {
  const { guild, client } = fakeGuildWithRoles("999", {
    mod: { pos: 5, name: "Mod", tag: "Mod#0001" },
    admin: { pos: 10, name: "Admin", tag: "Admin#0001" },
  });
  const replies: Array<{ content?: string; flags?: number }> = [];
  const interaction = {
    guildId: guild.id,
    guild,
    client,
    user: { id: "mod", tag: "Mod#0001" },
    options: {
      getSubcommand: () => "add",
      getUser: () => ({ id: "admin", tag: "Admin#0001", bot: false }),
      getString: () => null,
      getChannel: () => null,
    },
    reply: async (payload: { content?: string; flags?: number }) => {
      replies.push(payload);
    },
    deferReply: async () => {
      assert.fail("should refuse before deferring or writing to DB");
    },
  };

  await watchlistCommand.execute(interaction as never);
  assert.equal(replies.length, 1);
  assert.match(replies[0]?.content ?? "", /role|above|higher|watch/i);
});

test("/dehoist member rejects self-targeting and blocks a moderator from renaming a higher-ranked member", async () => {
  const { guild, client } = fakeGuildWithRoles("999", {
    mod: { pos: 5, name: "Mod", tag: "Mod#0001" },
    admin: { pos: 10, name: "Admin", tag: "Admin#0001" },
  });

  const runDehoistMember = async (targetId: string) => {
    const edits: string[] = [];
    const interaction = {
      guildId: guild.id,
      guild,
      client,
      user: { id: "mod", tag: "Mod#0001" },
      options: {
        getSubcommand: () => "member",
        getUser: () => ({ id: targetId, tag: `${targetId}#0001`, bot: false }),
      },
      deferReply: async () => {},
      editReply: async (payload: string | { content?: string }) => {
        edits.push(typeof payload === "string" ? payload : (payload.content ?? ""));
      },
    };
    await dehoistCommand.execute(interaction as never);
    return edits;
  };

  const selfEdits = await runDehoistMember("mod");
  assert.match(selfEdits[0] ?? "", /yourself/i);

  const hierarchyEdits = await runDehoistMember("admin");
  assert.match(hierarchyEdits[0] ?? "", /role|above|higher|rename/i);
});
