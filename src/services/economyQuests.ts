/**
 * Daily economy quests: 3 quests for free servers, 5 with Thalor Premium.
 * Progress is derived strictly from today's UTC transaction log so quests
 * cannot be farmed by repeating or undoing actions.
 */
import { premiumLimit } from "./premium";
import { MAX_BALANCE } from "./economyConfig";
import { utcDay } from "./economyRules";
import { economy } from "./economyService";
import type { Account, Transaction } from "./economyStore";

export interface QuestDef {
  id: string;
  title: string;
  description: string;
  reward: number;
  target: number;
  progress: (txs: readonly Transaction[]) => number;
}

export const DAILY_QUESTS: readonly QuestDef[] = [
  {
    id: "work_1",
    title: "Put in a shift",
    description: "Complete `/work` once today",
    reward: 60,
    target: 1,
    progress: (txs) => txs.filter(t => t.type === "work").length,
  },
  {
    id: "daily_1",
    title: "Check in",
    description: "Claim `/daily` today",
    reward: 40,
    target: 1,
    progress: (txs) => txs.filter(t => t.type === "daily").length,
  },
  {
    id: "deposit_250",
    title: "Save up",
    description: "Deposit at least 250 coins into your bank today",
    reward: 80,
    target: 250,
    progress: (txs) => txs.filter(t => t.type === "deposit").reduce((s, t) => s + Math.abs(t.amount), 0),
  },
  {
    id: "risk_1",
    title: "Take a chance",
    description: "Run `/crime` or `/gamble` once today",
    reward: 110,
    target: 1,
    progress: (txs) => txs.filter(t => t.type === "crime" || t.type === "crime_fine" || t.type === "gamble").length,
  },
  {
    id: "social_1",
    title: "Spread the wealth",
    description: "Send coins with `/pay` or complete a `/trade` today",
    reward: 140,
    target: 1,
    progress: (txs) => txs.filter(t => t.type === "pay_out" || t.type === "trade_out" || t.type === "trade_in").length,
  },
];

export interface QuestStatus {
  quest: QuestDef;
  progress: number;
  completed: boolean;
  claimed: boolean;
}

export function utcDayStart(nowMs: number): Date {
  const d = new Date(nowMs);
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), 0, 0, 0, 0));
}

export function evaluateQuests(
  acct: Pick<Account, "questDay" | "questClaims">,
  txs: readonly Transaction[],
  limit: number,
  nowMs: number = Date.now(),
): QuestStatus[] {
  const today = utcDay(nowMs);
  const claimedSet = new Set(acct.questDay === today ? (acct.questClaims ?? []) : []);
  return DAILY_QUESTS.slice(0, Math.max(1, Math.min(DAILY_QUESTS.length, limit))).map(quest => {
    const progress = Math.min(quest.target, quest.progress(txs));
    return {
      quest,
      progress,
      completed: progress >= quest.target,
      claimed: claimedSet.has(quest.id),
    };
  });
}

export type ClaimQuestsResult =
  | { ok: true; claimed: QuestDef[]; totalReward: number; balance: number }
  | { ok: false; reason: "none_ready" | "cap" };

export async function claimCompletedQuests(guildId: string, userId: string, nowMs: number = Date.now()): Promise<ClaimQuestsResult> {
  const svc = economy();
  const today = utcDay(nowMs);
  const since = utcDayStart(nowMs);
  const [limit, acct, txs] = await Promise.all([
    premiumLimit(guildId, "dailyQuests").catch(() => 3),
    svc.balance(guildId, userId),
    svc.store.recentTransactions(guildId, 250, userId, { since }),
  ]);

  const statuses = evaluateQuests(acct, txs, limit, nowMs);
  const ready = statuses.filter(s => s.completed && !s.claimed).map(s => s.quest);
  if (ready.length === 0) return { ok: false, reason: "none_ready" };

  const totalReward = ready.reduce((sum, q) => sum + q.reward, 0);
  if (acct.balance > MAX_BALANCE - totalReward) return { ok: false, reason: "cap" };

  await svc.store.ensureAccount(guildId, userId);
  const prevClaims = acct.questDay === today ? (acct.questClaims ?? []) : [];
  const nextClaims = [...new Set([...prevClaims, ...ready.map(q => q.id)])];
  const after = await svc.store.apply(guildId, userId, {
    inc: { balance: totalReward, questsCompleted: ready.length },
    set: { questDay: today, questClaims: nextClaims } as Partial<Account>,
    guard: { atMost: { balance: MAX_BALANCE - totalReward } },
  });
  if (!after) return { ok: false, reason: "cap" };

  await svc.store.logTransaction({
    guildId,
    userId,
    type: "quest",
    amount: totalReward,
    balanceAfter: after.balance,
    otherUserId: null,
    actorId: null,
    note: `Claimed ${ready.map(q => q.id).join(", ")}`,
    createdAt: new Date(nowMs),
  }).catch(() => undefined);

  return { ok: true, claimed: ready, totalReward, balance: after.balance };
}
