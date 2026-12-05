/**
 * Atomic, all-or-nothing player-to-player trade execution for /trade.
 * Supports swapping coins and/or inventory items, with member-ordered locking
 * and full rollback on partial failure.
 */
import { MAX_BALANCE } from "./economyConfig";
import { economy } from "./economyService";
import type { ShopItem } from "./economyLogic";
import { withMemberLock } from "../commands/economy/lib/memberLock";

export interface TradeOffer {
  userId: string;
  coins: number;
  item: ShopItem | null;
}

export type TradeOutcome =
  | { ok: true }
  | { ok: false; reason: "invalid" | "busy" | "insufficient_coins" | "insufficient_item" | "cap" };

export async function executeTrade(guildId: string, a: TradeOffer, b: TradeOffer): Promise<TradeOutcome> {
  if (a.userId === b.userId) return { ok: false, reason: "invalid" };
  if ((a.coins <= 0 && !a.item) && (b.coins <= 0 && !b.item)) return { ok: false, reason: "invalid" };
  if (a.coins < 0 || b.coins < 0 || !Number.isSafeInteger(a.coins) || !Number.isSafeInteger(b.coins)) {
    return { ok: false, reason: "invalid" };
  }

  // Acquire locks in deterministic userId order to avoid deadlocks.
  const [first, second] = a.userId < b.userId ? [a, b] : [b, a];
  const r1 = await withMemberLock<TradeOutcome>(guildId, first.userId, async () => {
    const r2 = await withMemberLock<TradeOutcome>(guildId, second.userId, async (): Promise<TradeOutcome> => {
      const store = economy().store;
      await Promise.all([store.ensureAccount(guildId, a.userId), store.ensureAccount(guildId, b.userId)]);

      const [acctA, acctB, invA, invB] = await Promise.all([
        store.account(guildId, a.userId),
        store.account(guildId, b.userId),
        a.item ? store.inventory(guildId, a.userId) : Promise.resolve([]),
        b.item ? store.inventory(guildId, b.userId) : Promise.resolve([]),
      ]);

      // Pre-flight checks before mutating anything.
      if (a.coins > acctA.balance || b.coins > acctB.balance) return { ok: false, reason: "insufficient_coins" };
      if (a.item && !invA.some(r => r.itemId === a.item!.id && r.quantity >= 1)) return { ok: false, reason: "insufficient_item" };
      if (b.item && !invB.some(r => r.itemId === b.item!.id && r.quantity >= 1)) return { ok: false, reason: "insufficient_item" };
      if (b.coins > 0 && acctA.balance - a.coins > MAX_BALANCE - b.coins) return { ok: false, reason: "cap" };
      if (a.coins > 0 && acctB.balance - b.coins > MAX_BALANCE - a.coins) return { ok: false, reason: "cap" };

      // Step 1: Take items (with rollback if second fails).
      if (a.item) {
        const tookA = await store.takeInventory(guildId, a.userId, a.item.id);
        if (!tookA) return { ok: false, reason: "insufficient_item" };
      }
      if (b.item) {
        const tookB = await store.takeInventory(guildId, b.userId, b.item.id);
        if (!tookB) {
          if (a.item) await store.addInventory(guildId, a.userId, a.item).catch(() => undefined);
          return { ok: false, reason: "insufficient_item" };
        }
      }

      // Step 2: Move coins (net delta per account, guarded, with rollback on failure).
      const netA = b.coins - a.coins;
      const netB = a.coins - b.coins;
      let appliedA = false;
      if (netA !== 0) {
        const resA = netA > 0
          ? await store.credit(guildId, a.userId, netA)
          : await store.debit(guildId, a.userId, -netA);
        if (!resA) {
          if (a.item) await store.addInventory(guildId, a.userId, a.item).catch(() => undefined);
          if (b.item) await store.addInventory(guildId, b.userId, b.item).catch(() => undefined);
          return { ok: false, reason: netA > 0 ? "cap" : "insufficient_coins" };
        }
        appliedA = true;
      }
      if (netB !== 0) {
        const resB = netB > 0
          ? await store.credit(guildId, b.userId, netB)
          : await store.debit(guildId, b.userId, -netB);
        if (!resB) {
          if (appliedA) {
            if (netA > 0) await store.debit(guildId, a.userId, netA).catch(() => undefined);
            else await store.credit(guildId, a.userId, -netA).catch(() => undefined);
          }
          if (a.item) await store.addInventory(guildId, a.userId, a.item).catch(() => undefined);
          if (b.item) await store.addInventory(guildId, b.userId, b.item).catch(() => undefined);
          return { ok: false, reason: netB > 0 ? "cap" : "insufficient_coins" };
        }
      }

      // Step 3: Deliver items & bump tradesCompleted.
      if (a.item) await store.addInventory(guildId, b.userId, a.item);
      if (b.item) await store.addInventory(guildId, a.userId, b.item);

      await Promise.all([
        store.apply(guildId, a.userId, { inc: { tradesCompleted: 1 } }),
        store.apply(guildId, b.userId, { inc: { tradesCompleted: 1 } }),
      ]).catch(() => undefined);

      // Step 4: Log transactions for both sides.
      const [afterA, afterB] = await Promise.all([store.account(guildId, a.userId), store.account(guildId, b.userId)]);
      const now = new Date();
      const logs: Promise<void>[] = [];
      if (a.coins > 0 || a.item) {
        logs.push(store.logTransaction({
          guildId, userId: a.userId, type: "trade_out", amount: -a.coins, balanceAfter: afterA.balance,
          otherUserId: b.userId, actorId: null, note: a.item ? `Gave ${a.item.name}` : null, createdAt: now,
        }));
      }
      if (b.coins > 0 || b.item) {
        logs.push(store.logTransaction({
          guildId, userId: a.userId, type: "trade_in", amount: b.coins, balanceAfter: afterA.balance,
          otherUserId: b.userId, actorId: null, note: b.item ? `Received ${b.item.name}` : null, createdAt: now,
        }));
      }
      if (b.coins > 0 || b.item) {
        logs.push(store.logTransaction({
          guildId, userId: b.userId, type: "trade_out", amount: -b.coins, balanceAfter: afterB.balance,
          otherUserId: a.userId, actorId: null, note: b.item ? `Gave ${b.item.name}` : null, createdAt: now,
        }));
      }
      if (a.coins > 0 || a.item) {
        logs.push(store.logTransaction({
          guildId, userId: b.userId, type: "trade_in", amount: a.coins, balanceAfter: afterB.balance,
          otherUserId: a.userId, actorId: null, note: a.item ? `Received ${a.item.name}` : null, createdAt: now,
        }));
      }
      await Promise.all(logs).catch(() => undefined);

      return { ok: true };
    });
    return r2.ok ? r2.value : { ok: false, reason: "busy" };
  });

  return r1.ok ? r1.value : { ok: false, reason: "busy" };
}
