/**
 * Extended economy leaderboards:
 * - Premium guild boards: gambling (net gambling winnings) and messages (activity count)
 * - Global leaderboard: opt-in per server (off by default), per-member opt-out,
 *   rebuilt every 15 minutes, with locked rarity-based item values so staff
 *   cannot inflate shop prices to hijack global net worth.
 */
import { EconomyAccountModel, EconomyConfigModel, EconomyTransactionModel, InventoryModel, ShopItemModel } from "../database/economyModels";
import { UserActivityModel } from "../database/extraModels";
import { RARITY_INFO, normalizeRarity } from "./economyLogic";
import type { LeaderboardRank, LeaderboardRow } from "./economyStore";

export const GLOBAL_REBUILD_MS = 15 * 60_000;

export interface GlobalBoardEntry {
  userId: string;
  guildId: string;
  balance: number;
  bank: number;
  itemValue: number;
  total: number;
}

interface GlobalSnapshot {
  builtAt: number;
  entries: GlobalBoardEntry[];
}

let cachedGlobal: GlobalSnapshot | null = null;
let rebuildInFlight: Promise<GlobalSnapshot> | null = null;

/** Locked global unit value for an item by rarity (immune to staff shop price edits). */
export function lockedGlobalItemValue(rarity: unknown): number {
  return RARITY_INFO[normalizeRarity(rarity)].globalUnitValue;
}

/** Premium guild board: net gambling winnings from EconomyTransactionModel. */
export async function gamblingLeaderboard(
  guildId: string,
  offset: number,
  limit: number,
  viewerId: string,
): Promise<{ rows: LeaderboardRow[]; total: number; rank: LeaderboardRank | null }> {
  const rows = await EconomyTransactionModel.aggregate<{ _id: string; net: number }>([
    { $match: { guildId, type: "gamble" } },
    { $group: { _id: "$userId", net: { $sum: "$amount" } } },
    { $match: { net: { $gt: 0 } } },
    { $sort: { net: -1, _id: 1 } },
    { $limit: 1000 },
  ]);
  const total = rows.length;
  const page = rows.slice(offset, offset + limit).map(r => ({
    userId: String(r._id),
    balance: 0,
    bank: 0,
    total: Number(r.net ?? 0),
    value: Number(r.net ?? 0),
  }));
  const idx = rows.findIndex(r => String(r._id) === viewerId);
  const rank: LeaderboardRank | null = idx < 0 ? null : { rank: idx + 1, total, value: Number(rows[idx].net ?? 0) };
  return { rows: page, total, rank };
}

/** Premium guild board: member message counts from UserActivityModel. */
export async function messagesLeaderboard(
  guildId: string,
  offset: number,
  limit: number,
  viewerId: string,
): Promise<{ rows: LeaderboardRow[]; total: number; rank: LeaderboardRank | null }> {
  const filter = { guildId, messageCount: { $gt: 0 } };
  const [docs, total, viewerDoc] = await Promise.all([
    UserActivityModel.find(filter).sort({ messageCount: -1, userId: 1 }).skip(offset).limit(limit).select("userId messageCount").lean(),
    UserActivityModel.countDocuments(filter),
    UserActivityModel.findOne({ guildId, userId: viewerId }).select("messageCount").lean(),
  ]);
  const rows: LeaderboardRow[] = docs.map(d => ({
    userId: String(d.userId),
    balance: 0,
    bank: 0,
    total: Number(d.messageCount ?? 0),
    value: Number(d.messageCount ?? 0),
  }));
  let rank: LeaderboardRank | null = null;
  const myCount = Number((viewerDoc as { messageCount?: number } | null)?.messageCount ?? 0);
  if (myCount > 0) {
    const ahead = await UserActivityModel.countDocuments({
      guildId,
      $or: [{ messageCount: { $gt: myCount } }, { messageCount: myCount, userId: { $lt: viewerId } }],
    });
    rank = { rank: ahead + 1, total: Math.max(total, ahead + 1), value: myCount };
  }
  return { rows, total, rank };
}

/** Build the global leaderboard snapshot across opted-in servers. */
export async function rebuildGlobalLeaderboard(nowMs: number = Date.now()): Promise<GlobalSnapshot> {
  const optedInConfigs = await EconomyConfigModel.find({ globalLeaderboardOptIn: true, enabled: { $ne: false } })
    .select("guildId").limit(5000).lean();
  const guildIds = optedInConfigs.map(c => String(c.guildId));
  if (guildIds.length === 0) {
    cachedGlobal = { builtAt: nowMs, entries: [] };
    return cachedGlobal;
  }

  const [accounts, items, inventories] = await Promise.all([
    EconomyAccountModel.find({
      guildId: { $in: guildIds },
      globalOptOut: { $ne: true },
      $or: [{ balance: { $gt: 0 } }, { bank: { $gt: 0 } }],
    }).select("guildId userId balance bank").limit(10_000).lean(),
    ShopItemModel.find({ guildId: { $in: guildIds } }).select("_id rarity").limit(20_000).lean(),
    InventoryModel.find({ guildId: { $in: guildIds }, quantity: { $gt: 0 } }).select("guildId userId itemId quantity").limit(20_000).lean(),
  ]);

  const itemRarity = new Map<string, string>();
  for (const it of items) itemRarity.set(String(it._id), String(it.rarity ?? "common"));

  const userItemValue = new Map<string, number>();
  for (const inv of inventories) {
    const k = `${inv.guildId}:${inv.userId}`;
    const unit = lockedGlobalItemValue(itemRarity.get(String(inv.itemId)));
    userItemValue.set(k, (userItemValue.get(k) ?? 0) + unit * Number(inv.quantity ?? 0));
  }

  // Aggregate per user across opted-in servers (take best or sum — summing across opted-in guilds, capped).
  const byUser = new Map<string, GlobalBoardEntry>();
  for (const a of accounts) {
    const userId = String(a.userId);
    const guildId = String(a.guildId);
    const bal = Number(a.balance ?? 0);
    const bank = Number(a.bank ?? 0);
    const iv = userItemValue.get(`${guildId}:${userId}`) ?? 0;
    const total = bal + bank + iv;
    const prev = byUser.get(userId);
    if (!prev || total > prev.total) {
      byUser.set(userId, { userId, guildId, balance: bal, bank, itemValue: iv, total });
    }
  }

  const entries = [...byUser.values()].sort((a, b) => b.total - a.total || (a.userId < b.userId ? -1 : 1));
  cachedGlobal = { builtAt: nowMs, entries };
  return cachedGlobal;
}

export async function getGlobalLeaderboard(
  offset: number,
  limit: number,
  viewerId: string,
  nowMs: number = Date.now(),
): Promise<{ rows: GlobalBoardEntry[]; total: number; rank: LeaderboardRank | null; rebuiltAt: number }> {
  if (!cachedGlobal || nowMs - cachedGlobal.builtAt >= GLOBAL_REBUILD_MS) {
    if (!rebuildInFlight) {
      rebuildInFlight = rebuildGlobalLeaderboard(nowMs).finally(() => { rebuildInFlight = null; });
    }
    await rebuildInFlight;
  }
  const snap = cachedGlobal!;
  const rows = snap.entries.slice(offset, offset + limit);
  const idx = snap.entries.findIndex(e => e.userId === viewerId);
  const rank: LeaderboardRank | null = idx < 0 ? null : { rank: idx + 1, total: snap.entries.length, value: snap.entries[idx].total };
  return { rows, total: snap.entries.length, rank, rebuiltAt: snap.builtAt };
}

export function resetGlobalLeaderboardCacheForTests(): void {
  cachedGlobal = null;
  rebuildInFlight = null;
}
