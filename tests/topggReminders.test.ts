/** top.gg vote reminders (the scheduled scan) and vote streak math. No network, no Mongo, no real timers. */
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  REMINDER_MAX_FAILURES,
  REMINDER_STALE_MS,
  memoryReminderStore,
  reminderDueAt,
  reminderMessage,
  runReminderScan,
} from "../src/services/topggReminders";
import {
  STREAK_GRACE_MS,
  VOTE_COOLDOWN_MS,
  activeStreak,
  nextStreak,
  streakBonus,
  streakDeadline,
} from "../src/services/topggStreaks";
import { buildVote, memoryVoteStore } from "../src/services/topggVotes";
import { streakLine, voteStatusLines } from "../src/services/topggVoteText";

const A = "123456789012345678";
const B = "223456789012345678";
const C = "323456789012345678";
const T0 = Date.UTC(2026, 11, 14, 12);
const HOUR = 60 * 60 * 1000;

/* Reminder scan */

test("reminder scan: sends what is due once, leaves the rest", async () => {
  const store = memoryReminderStore();
  await store.enable(A, new Date(T0 - 1000), new Date(T0 - HOUR));
  await store.enable(B, new Date(T0 + HOUR), new Date(T0 - HOUR));
  await store.enable(C, null, new Date(T0 - HOUR));
  const sent: string[] = [];
  const r = await runReminderScan(store, async (id) => void sent.push(id), T0);
  assert.deepEqual(r, { sent: 1, failed: 0, skipped: 0 });
  assert.deepEqual(sent, [A]);
  assert.equal(store.rows.get(A)!.remindAt, null, "claimed: not sent again");
  assert.equal(store.rows.has(A), true, "reminders stay on for the next vote");
  const again = await runReminderScan(store, async (id) => void sent.push(id), T0 + 60_000);
  assert.equal(again.sent, 0);
  const later = await runReminderScan(store, async (id) => void sent.push(id), T0 + 2 * HOUR);
  assert.equal(later.sent, 1);
  assert.deepEqual(sent, [A, B]);
});

test("reminder scan: two scans racing (two processes, or a restart) send once", async () => {
  const store = memoryReminderStore();
  await store.enable(A, new Date(T0), new Date(T0));
  const sent: string[] = [];
  const dm = async (id: string) => void sent.push(id);
  await Promise.all([runReminderScan(store, dm, T0), runReminderScan(store, dm, T0)]);
  assert.deepEqual(sent, [A]);
});

test("reminder scan: survives a restart because the due time is stored", async () => {
  const store = memoryReminderStore();
  // A vote schedules the reminder; nothing is held in memory by the scanner.
  await store.enable(A, null, new Date(T0));
  assert.equal(await store.voted(A, reminderDueAt(T0), new Date(T0)), true);
  assert.equal(await store.voted(B, reminderDueAt(T0), new Date(T0)), false, "B never opted in");
  assert.equal(store.rows.has(B), false);
  const sent: string[] = [];
  const r = await runReminderScan(store, async (id) => void sent.push(id), T0 + VOTE_COOLDOWN_MS);
  assert.equal(r.sent, 1);
});

test("reminder scan: a long-overdue reminder is dropped, not sent late", async () => {
  const store = memoryReminderStore();
  await store.enable(A, new Date(T0 - REMINDER_STALE_MS - 1), new Date(T0));
  const sent: string[] = [];
  const r = await runReminderScan(store, async (id) => void sent.push(id), T0);
  assert.deepEqual(r, { sent: 0, failed: 0, skipped: 1 });
  assert.equal(store.rows.get(A)!.remindAt, null);
});

test("reminder scan: failed DMs are counted and turn reminders off after the limit", async () => {
  const store = memoryReminderStore();
  const fail = async () => {
    throw new Error("Cannot send messages to this user");
  };
  for (let i = 1; i <= REMINDER_MAX_FAILURES; i++) {
    await store.voted(A, new Date(T0), new Date(T0));
    if (i === 1) await store.enable(A, new Date(T0), new Date(T0));
    const r = await runReminderScan(store, fail, T0 + 1000);
    assert.equal(r.failed, 1);
  }
  assert.equal(store.rows.has(A), false, "turned off after repeated failures");
  await store.enable(B, new Date(T0), new Date(T0));
  await runReminderScan(store, fail, T0);
  await store.voted(B, new Date(T0 + 1), new Date(T0));
  await runReminderScan(store, async () => undefined, T0 + 1);
  assert.equal(store.rows.get(B)!.failures, 0, "a delivered DM resets the count");
});

test("reminder scan: a DM that throws does not stop the others", async () => {
  const store = memoryReminderStore();
  await store.enable(A, new Date(T0 - 2), new Date(T0));
  await store.enable(B, new Date(T0 - 1), new Date(T0));
  const sent: string[] = [];
  const r = await runReminderScan(
    store,
    async (id) => {
      if (id === A) throw new Error("closed DMs");
      sent.push(id);
    },
    T0,
  );
  assert.deepEqual(r, { sent: 1, failed: 1, skipped: 0 });
  assert.deepEqual(sent, [B]);
});

test("reminder message: vote link and how to turn it off", () => {
  const m = reminderMessage("https://top.gg/bot/1/vote");
  assert.match(m, /https:\/\/top\.gg\/bot\/1\/vote/);
  assert.match(m, /\/vote reminder:off/);
});

/* Streaks */

test("streak math: continues within 24 h of becoming eligible, else restarts", () => {
  const prev = { lastVoteAt: new Date(T0), streak: 3 };
  assert.equal(nextStreak(null, T0), 1);
  assert.equal(nextStreak(prev, T0 + VOTE_COOLDOWN_MS), 4, "right when eligible");
  assert.equal(nextStreak(prev, T0 + VOTE_COOLDOWN_MS + STREAK_GRACE_MS), 4, "at the deadline");
  assert.equal(nextStreak(prev, T0 + VOTE_COOLDOWN_MS + STREAK_GRACE_MS + 1), 1, "too late");
  assert.equal(streakDeadline(prev), T0 + 36 * HOUR);
  assert.equal(
    nextStreak({ lastVoteAt: new Date(T0) }, T0 + 13 * HOUR),
    2,
    "row from before streaks",
  );
});

test("streak math: active streak lapses after the deadline", () => {
  const rec = { lastVoteAt: new Date(T0), streak: 5 };
  assert.equal(activeStreak(null, T0), 0);
  assert.equal(activeStreak(rec, T0 + 20 * HOUR), 5);
  assert.equal(activeStreak(rec, T0 + 36 * HOUR + 1), 0);
});

test("streak bonus: +10% of the base per vote in a row, capped at +50%", () => {
  assert.equal(streakBonus(200, 1), 0);
  assert.equal(streakBonus(200, 2), 20);
  assert.equal(streakBonus(200, 6), 100);
  assert.equal(streakBonus(200, 60), 100, "capped");
  assert.equal(streakBonus(0, 6), 0);
  assert.equal(streakBonus(15, 2), 1, "rounded down");
});

test("buildVote: weekend perk plus streak bonus on the base, best streak kept", () => {
  const cfg = { coins: 200, weekendMultiplier: 2 };
  const prev = {
    userId: A,
    lastVoteAt: new Date(T0),
    weekend: false,
    votes: 4,
    perkAmount: 0,
    perkPending: false,
    perkGuildId: null,
    streak: 2,
    bestStreak: 7,
  };
  const v = buildVote(prev, T0 + 13 * HOUR, true, cfg);
  assert.deepEqual(v, { weekend: true, perkAmount: 400 + 40, streak: 3, bestStreak: 7 });
  const off = buildVote(prev, T0 + 13 * HOUR, true, { coins: 0, weekendMultiplier: 2 });
  assert.equal(off.perkAmount, 0, "perk off means no streak bonus either");
  assert.equal(buildVote(prev, T0 + 40 * HOUR, false, cfg).streak, 1);
});

test("vote store: streak and best streak follow the votes", async () => {
  const votes = memoryVoteStore();
  const cfg = { coins: 200, weekendMultiplier: 1 };
  const vote = (at: number) =>
    votes.record(A, new Date(at), 6 * HOUR, (prev) => buildVote(prev, at, false, cfg));
  await vote(T0);
  await vote(T0 + 13 * HOUR);
  const third = await vote(T0 + 26 * HOUR);
  assert.equal(third.outcome, "recorded");
  assert.equal(votes.rows.get(A)!.streak, 3);
  assert.equal(votes.rows.get(A)!.perkAmount, 240);
  assert.equal((await vote(T0 + 26 * HOUR + 1000)).outcome, "duplicate");
  await vote(T0 + 100 * HOUR);
  assert.equal(votes.rows.get(A)!.streak, 1);
  assert.equal(votes.rows.get(A)!.bestStreak, 3);
});

test("/vote text: streak shown while active, ended after the deadline", () => {
  const rec = {
    userId: A,
    lastVoteAt: new Date(T0),
    weekend: false,
    votes: 9,
    perkAmount: 240,
    perkPending: true,
    perkGuildId: null,
    streak: 3,
    bestStreak: 4,
  };
  assert.match(streakLine(rec, T0 + HOUR)!, /Vote streak: \*\*3\*\* · best 4/);
  assert.match(streakLine(rec, T0 + 40 * HOUR)!, /streak ended · best 4/);
  const lines = voteStatusLines(rec, { coins: 200, weekendMultiplier: 2 }, "claimable", false, T0);
  assert.ok(lines.some((l) => /Vote streak/.test(l)));
  assert.ok(lines.some((l) => /\+10% for each vote in a row \(up to \+50%\)/.test(l)));
  assert.ok(lines.some((l) => /Vote reminders: off/.test(l)));
  assert.deepEqual(voteStatusLines(null, { coins: 0, weekendMultiplier: 2 }, "off", false, 0), [
    "✅ You can vote now.",
    "🔕 Vote reminders: off. Get a DM when you can vote again with `/vote reminder:on`.",
  ]);
});
