/** top.gg vote bonus claims: the "Claim here" button, /vote, the per-server staff toggle and /vote reminder. No network, no Mongo. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { memoryVoteStore, setVoteStore, votePerkConfig } from "../src/services/topggVotes";
import {
  claimButtonId,
  claimButtonOwner,
  claimVotePerk,
  type PerkEconomy,
} from "../src/services/topggClaim";
import { memoryReminderStore, setReminderStore } from "../src/services/topggReminders";
import { memoryEconomy } from "../src/services/economyService";
import {
  CLAIM_COLLECT_MS,
  claimRoutedPersistently,
  command as voteCommand,
  setVotePerkEconomy,
} from "../src/commands/general/vote";
import { handleClaimPress, topggRoutes } from "../src/bot/interactions/topgg";
import { InteractionRouter, componentRouter } from "../src/bot/interactions";
import {
  DEFAULT_ECONOMY_CONFIG,
  ECONOMY_BOOLEAN_KEYS,
  ECONOMY_NUMBER_KEYS,
  applyEconomySettings,
  normalizeEconomyConfig,
} from "../src/services/economyConfig";
import { parseEconomySettings } from "../src/web/dashboard/economyValidation";

const USER = "123456789012345678";
const OTHER = "223456789012345678";
const BOT = "987654321098765432";
const PERK = { coins: 200, weekendMultiplier: 2 };

/** A memory vote store with one unclaimed 200-coin bonus for USER. */
async function votesWithBonus() {
  const votes = memoryVoteStore();
  await votes.record(USER, new Date(Date.now() - 60_000), 0, () => ({
    weekend: false,
    perkAmount: 200,
    streak: 1,
    bestStreak: 1,
  }));
  return votes;
}

type Sent = { content?: string; components?: unknown[]; embeds?: unknown[] };

function press(userId: string, guildId: string | null, owner = USER) {
  const replies: Sent[] = [];
  const updates: Sent[] = [];
  const followUps: Sent[] = [];
  return {
    replies,
    updates,
    followUps,
    i: {
      customId: claimButtonId(owner),
      user: { id: userId },
      guildId,
      client: { user: { id: BOT } },
      reply: async (o: Sent) => void replies.push(o),
      update: async (o: Sent) => void updates.push(o),
      followUp: async (o: Sent) => void followUps.push(o),
    },
  };
}

/** Runs `fn` with the bot's vote store, economy and reminder store replaced. */
async function withStores<T>(
  votes: ReturnType<typeof memoryVoteStore>,
  econ: PerkEconomy,
  fn: () => Promise<T>,
): Promise<T> {
  setVoteStore(votes);
  setVotePerkEconomy(() => econ);
  setReminderStore(memoryReminderStore());
  try {
    return await fn();
  } finally {
    setVoteStore(null);
    setVotePerkEconomy(null);
    setReminderStore(null);
  }
}

/* The button */

test("claim button: customId is user-bound; topggRoutes matches it, and /vote listens itself until the router has it", () => {
  assert.equal(claimButtonId(USER), "topggclaim_" + USER);
  assert.equal(claimButtonOwner("topggclaim_" + USER), USER);
  assert.equal(claimButtonOwner("topggclaim_abc"), null);
  assert.equal(claimButtonOwner("topggclaim_" + USER + "_x"), null);
  assert.equal(
    new InteractionRouter(topggRoutes).find(claimButtonId(USER))?.route,
    topggRoutes[0],
    "topggRoutes owns the button",
  );
  // topggRoutes joins the persistent router (src/bot/interactions/index.ts) only with the owner's approval.
  // Until then the /vote reply collects its own press; after, the collector is skipped so a press is handled once.
  const routed = Boolean(componentRouter.find(claimButtonId(USER)));
  assert.equal(claimRoutedPersistently(USER), routed);
});

test("claim button: pays once, removes the button, then says it's claimed", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await withStores(votes, service, async () => {
    const p = press(USER, "g1");
    assert.equal(await handleClaimPress(p.i), "claimed");
    assert.equal((await service.balance("g1", USER)).balance, 200);
    assert.equal(p.updates.length, 1, "the claim button is removed");
    assert.match(p.followUps[0]!.content!, /Added \*\*200 coins\*\*/);
    const again = press(USER, "g1");
    assert.equal(await handleClaimPress(again.i), "none");
    assert.equal((await service.balance("g1", USER)).balance, 200);
  });
});

test("claim button: a double-press race pays exactly once", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await withStores(votes, service, async () => {
    const results = await Promise.all([
      handleClaimPress(press(USER, "g1").i),
      handleClaimPress(press(USER, "g1").i),
      handleClaimPress(press(USER, "g2").i),
    ]);
    assert.deepEqual(results.filter((r) => r === "claimed").length, 1);
    const total =
      (await service.balance("g1", USER)).balance + (await service.balance("g2", USER)).balance;
    assert.equal(total, 200, "the bonus is paid into one server once");
  });
});

test("claim race: claimVotePerk directly, many at once, one claim", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  const all = await Promise.all(
    Array.from({ length: 8 }, () => claimVotePerk(votes, service, PERK, USER, "g1")),
  );
  assert.equal(all.filter((r) => r.status === "claimed").length, 1);
  assert.equal((await service.balance("g1", USER)).balance, 200);
});

test("claim button: the wrong user is refused and nothing is paid", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await withStores(votes, service, async () => {
    const p = press(OTHER, "g1");
    assert.equal(await handleClaimPress(p.i), "not_yours");
    assert.match(p.replies[0]!.content!, /isn't yours/);
    assert.equal(p.updates.length, 0);
    assert.equal(votes.rows.get(USER)!.perkPending, true);
    assert.equal((await service.balance("g1", OTHER)).balance, 0);
  });
});

test("claim button: economy off or vote bonus off keeps the bonus and the button", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await service.updateConfig("off", { enabled: false });
  await service.updateConfig("nobonus", { voteBonusEnabled: false });
  await withStores(votes, service, async () => {
    const off = press(USER, "off");
    assert.equal(await handleClaimPress(off.i), "economy_off");
    assert.match(off.replies[0]!.content!, /economy is off/);
    assert.equal(off.updates.length, 0);
    const noBonus = press(USER, "nobonus");
    assert.equal(await handleClaimPress(noBonus.i), "bonus_off");
    assert.match(noBonus.replies[0]!.content!, /turned off top\.gg vote bonuses/);
    assert.equal(votes.rows.get(USER)!.perkPending, true, "still waiting");
    assert.equal(await handleClaimPress(press(USER, "g1").i), "claimed", "another server works");
  });
});

test("claim button: a full wallet gives the bonus back; a throwing economy too", async () => {
  const votes = await votesWithBonus();
  const full: PerkEconomy = { config: async () => ({ enabled: true }), grant: async () => null };
  await withStores(votes, full, async () => {
    const p = press(USER, "g1");
    assert.equal(await handleClaimPress(p.i), "wallet_full");
    assert.match(p.replies[0]!.content!, /wallet here is full/);
    assert.equal(votes.rows.get(USER)!.perkPending, true);
  });
  const broken: PerkEconomy = {
    config: async () => ({ enabled: true }),
    grant: async () => {
      throw new Error("db down");
    },
  };
  assert.equal((await claimVotePerk(votes, broken, PERK, USER, "g1")).status, "failed");
  assert.equal(votes.rows.get(USER)!.perkPending, true);
});

/* /vote */

function slash(guildId: string | null, reminder: string | null = null) {
  const replies: Array<{
    content?: string;
    embeds?: Array<{ toJSON(): { description?: string } }>;
    components?: Array<{ toJSON(): { components: Array<{ url?: string; custom_id?: string }> } }>;
  }> = [];
  return {
    replies,
    interaction: {
      guildId,
      user: { id: USER },
      client: { user: { id: BOT } },
      options: { getString: (name: string) => (name === "reminder" ? reminder : null) },
      reply: async (payload: (typeof replies)[number]) => void replies.push(payload),
    },
  };
}
const buttons = (r: ReturnType<typeof slash>["replies"][number]) =>
  r.components![0]!.toJSON().components;
const text = (r: ReturnType<typeof slash>["replies"][number]) =>
  r.embeds![0]!.toJSON().description!;

test("/vote: no auto-claim; Claim here only with a bonus and the economy on", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await service.updateConfig("off", { enabled: false });
  await withStores(votes, service, async () => {
    const inGuild = slash("g1");
    await voteCommand.execute(inGuild.interaction as never);
    assert.equal(buttons(inGuild.replies[0]!)[0]!.url, "https://top.gg/bot/" + BOT + "/vote");
    assert.equal(buttons(inGuild.replies[0]!)[1]!.custom_id, claimButtonId(USER));
    assert.match(
      text(inGuild.replies[0]!),
      /unclaimed \*\*200 coin\*\* bonus. Press \*\*Claim here/,
    );
    assert.equal((await service.balance("g1", USER)).balance, 0, "running /vote claims nothing");
    assert.equal(votes.rows.get(USER)!.perkPending, true);

    for (const where of [null, "off"]) {
      const s = slash(where);
      await voteCommand.execute(s.interaction as never);
      assert.equal(buttons(s.replies[0]!).length, 1, "no claim button in " + where);
    }
    await claimVotePerk(votes, service, PERK, USER, "g1");
    const after = slash("g1");
    await voteCommand.execute(after.interaction as never);
    assert.equal(buttons(after.replies[0]!).length, 1, "no claim button once claimed");
    assert.match(text(after.replies[0]!), /claimed/);
  });
});

test("/vote: perk off (TOPGG_VOTE_COINS=0) shows no perk and no button", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  const before = process.env.TOPGG_VOTE_COINS;
  process.env.TOPGG_VOTE_COINS = "0";
  try {
    assert.equal(votePerkConfig().coins, 0);
    await withStores(votes, service, async () => {
      const s = slash("g1");
      await voteCommand.execute(s.interaction as never);
      assert.equal(buttons(s.replies[0]!).length, 1);
      assert.doesNotMatch(text(s.replies[0]!), /Voter perk/);
    });
  } finally {
    if (before === undefined) delete process.env.TOPGG_VOTE_COINS;
    else process.env.TOPGG_VOTE_COINS = before;
  }
});

test("/vote reminder:on|off is saved and shown", async () => {
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  const reminders = memoryReminderStore();
  setVoteStore(votes);
  setVotePerkEconomy(() => service);
  setReminderStore(reminders);
  try {
    const on = slash(null, "on");
    await voteCommand.execute(on.interaction as never);
    assert.match(on.replies[0]!.content!, /reminders are \*\*on\*\*/);
    const row = reminders.rows.get(USER)!;
    assert.equal(
      row.remindAt!.getTime(),
      votes.rows.get(USER)!.lastVoteAt.getTime() + 12 * 60 * 60 * 1000,
      "the next reminder is due when the user can vote again",
    );
    const status = slash(null);
    await voteCommand.execute(status.interaction as never);
    assert.match(text(status.replies[0]!), /Vote reminders: on/);
    const off = slash(null, "off");
    await voteCommand.execute(off.interaction as never);
    assert.match(off.replies[0]!.content!, /\*\*off\*\*/);
    assert.equal(reminders.rows.has(USER), false);
    const offAgain = slash(null, "off");
    await voteCommand.execute(offAgain.interaction as never);
    assert.match(offAgain.replies[0]!.content!, /already off/);
  } finally {
    setVoteStore(null);
    setVotePerkEconomy(null);
    setReminderStore(null);
  }
});

/* Staff toggle */

test("staff toggle: vote bonus is on by default, off-switchable without turning off the economy", async () => {
  assert.equal(DEFAULT_ECONOMY_CONFIG.voteBonusEnabled, true);
  assert.equal(normalizeEconomyConfig({}).voteBonusEnabled, true);
  assert.equal(normalizeEconomyConfig({ voteBonusEnabled: false }).voteBonusEnabled, false);
  assert.equal(normalizeEconomyConfig({ voteBonusEnabled: "no" }).voteBonusEnabled, true);
  const r = applyEconomySettings(DEFAULT_ECONOMY_CONFIG, { voteBonusEnabled: false });
  assert.ok(r.ok);
  assert.equal(r.value.voteBonusEnabled, false);
  assert.equal(r.value.enabled, true, "the economy stays on");
  const { service } = memoryEconomy();
  await service.updateConfig("g1", { voteBonusEnabled: false });
  assert.equal((await service.config("g1")).voteBonusEnabled, false);
  assert.equal((await service.config("g1")).enabled, true);
});

test("staff toggle: a dashboard economy save leaves the vote bonus setting alone", () => {
  assert.equal((ECONOMY_BOOLEAN_KEYS as readonly string[]).includes("voteBonusEnabled"), false);
  const saved = { ...DEFAULT_ECONOMY_CONFIG, voteBonusEnabled: false };
  const body: Record<string, string> = {
    enabled: "on",
    currencyName: saved.currencyName,
    currencyEmoji: saved.currencyEmoji,
  };
  for (const key of ECONOMY_NUMBER_KEYS) body[key] = String(saved[key]);
  const parsed = parseEconomySettings(body as never, saved);
  assert.ok(parsed.ok);
  assert.equal(parsed.value.voteBonusEnabled, false);
});

test("staff toggle: /economy config has a vote_bonus option", async () => {
  const { command } = await import("../src/commands/economy/economy");
  const json = command.data.toJSON() as {
    options: Array<{ name: string; options?: Array<{ name: string; type: number }> }>;
  };
  const config = json.options.find((o) => o.name === "config")!;
  const opt = config.options!.find((o) => o.name === "vote_bonus");
  assert.equal(opt?.type, 5, "a boolean option");
});

test("/vote: with a claimable bonus the reply listens for its own Claim here press, which pays once", async (t) => {
  if (claimRoutedPersistently(USER))
    return t.skip("the persistent router handles the button; /vote does not collect");
  const votes = await votesWithBonus();
  const { service } = memoryEconomy();
  await withStores(votes, service, async () => {
    const s = slash("g1");
    let options: { time?: number; filter?: (i: { customId: string }) => boolean } | null = null;
    let onCollect: ((press: unknown) => void) | null = null;
    let stopped: string | null = null;
    const collector = {
      on: (event: string, fn: (press: unknown) => void) => {
        if (event === "collect") onCollect = fn;
        return collector;
      },
      stop: (reason: string) => {
        stopped = reason;
      },
    };
    const interaction = {
      ...s.interaction,
      fetchReply: async () => ({
        createMessageComponentCollector: (o: typeof options) => {
          options = o;
          return collector;
        },
      }),
    };
    await voteCommand.execute(interaction as never);
    for (let i = 0; i < 5 && !onCollect; i++) await new Promise((r) => setImmediate(r));
    assert.ok(onCollect, "the reply listens for the button");
    assert.equal(options!.time, CLAIM_COLLECT_MS);
    assert.equal(options!.filter!({ customId: claimButtonId(USER) }), true);
    assert.equal(options!.filter!({ customId: "something_else" }), false);
    const p = press(USER, "g1");
    onCollect!(p.i);
    for (let i = 0; i < 20 && !stopped; i++) await new Promise((r) => setImmediate(r));
    assert.equal((await service.balance("g1", USER)).balance, 200, "the press paid the bonus");
    assert.equal(stopped, "done", "the listener stops once the bonus is claimed");
  });
});
