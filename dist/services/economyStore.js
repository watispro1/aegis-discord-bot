"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.zeroAccount = exports.TRANSACTION_TYPES = exports.leaderboardScore = void 0;
exports.guardsHold = guardsHold;
exports.validAmount = validAmount;
exports.safeIncrements = safeIncrements;
exports.withBounds = withBounds;
exports.memoryEconomyStore = memoryEconomyStore;
/**
 * Storage behind the economy. Every balance change is one conditional,
 * atomic update (Mongo: findOneAndUpdate with a guard in the filter and $inc),
 * never read-modify-write, so concurrent commands cannot overdraw, double
 * claim a cooldown, or push a balance past MAX_BALANCE.
 *
 * The memory version below keeps the same semantics (each operation runs
 * without yielding between its check and its write) for tests and previews;
 * production uses economyMongo.ts.
 */
const economyLogic_1 = require("./economyLogic");
/** The score an account is ranked by (wallet, bank or both). */
const leaderboardScore = (a, sort = "total") => sort === "wallet" ? a.balance : sort === "bank" ? a.bank : a.balance + a.bank;
exports.leaderboardScore = leaderboardScore;
exports.TRANSACTION_TYPES = [
    "daily", "weekly", "work", "crime", "crime_fine", "deposit", "withdraw", "gamble", "pay_in", "pay_out", "buy", "sell", "use", "refund",
    "admin_give", "admin_take", "admin_reset", "rob", "robbed", "rob_fine", "interest",
];
/** Whether an update's guards hold for an account (memory store; the Mongo filter is built from the same spec). */
function guardsHold(a, guard = {}) {
    for (const [f, v] of Object.entries(guard.atLeast ?? {}))
        if ((a[f] ?? 0) < v)
            return false;
    for (const [f, v] of Object.entries(guard.atMost ?? {}))
        if ((a[f] ?? 0) > v)
            return false;
    for (const [f, v] of Object.entries(guard.notAfter ?? {})) {
        const at = a[f];
        if (at && at.getTime() > v.getTime())
            return false;
    }
    for (const [f, v] of Object.entries(guard.dayIs ?? {}))
        if (a[f] !== v)
            return false;
    for (const [f, v] of Object.entries(guard.dayIsNot ?? {}))
        if (a[f] === v)
            return false;
    return true;
}
/** An update can never leave a number field negative or above MAX_BALANCE. */
/** A whole number of coins that a single credit or debit may move: 1 to MAX_BALANCE. */
function validAmount(amount) {
    return typeof amount === "number" && Number.isSafeInteger(amount) && amount >= 1 && amount <= economyLogic_1.MAX_BALANCE;
}
/** Every increment is a safe integer within ±MAX_BALANCE (NaN, fractions and huge values are refused). */
function safeIncrements(update) {
    return Object.values(update.inc ?? {}).every(by => typeof by === "number" && Number.isSafeInteger(by) && Math.abs(by) <= economyLogic_1.MAX_BALANCE);
}
function withBounds(update) {
    const guard = { ...update.guard, atLeast: { ...update.guard?.atLeast }, atMost: { ...update.guard?.atMost } };
    for (const [f, by] of Object.entries(update.inc ?? {})) {
        if (f !== "balance" && f !== "bank")
            continue;
        if (by < 0)
            guard.atLeast[f] = Math.max(guard.atLeast[f] ?? 0, -by);
        if (by > 0)
            guard.atMost[f] = Math.min(guard.atMost[f] ?? economyLogic_1.MAX_BALANCE, economyLogic_1.MAX_BALANCE - by);
    }
    return { ...update, guard };
}
const zeroAccount = (guildId, userId) => ({
    guildId, userId, balance: 0, bank: 0, lastDaily: null, dailyStreak: 0, lastWork: null,
    lastWeekly: null, lastCrime: null, lastGamble: null, gambleDay: null, gambleLoss: 0, payDay: null, payTotal: 0,
    workXp: 0, workBoostPercent: 0, workBoostUntil: null, shieldUntil: null, lastRob: null, lastRobbed: null, lastInterest: null,
});
exports.zeroAccount = zeroAccount;
const zero = exports.zeroAccount;
const sameTime = (a, b) => (a === null || b === null ? a === b : a.getTime() === b.getTime());
function memoryEconomyStore(seed = {}) {
    const now = seed.now ?? Date.now;
    const configs = new Map();
    const accounts = new Map();
    const transactions = [];
    const items = [];
    const inv = new Map();
    let seq = 0;
    const key = (g, u) => `${g}:${u}`;
    const copy = (a) => ({ ...a });
    const ranked = (guildId, sort) => [...accounts.values()]
        .filter(a => a.guildId === guildId && (0, exports.leaderboardScore)(a, sort) > 0)
        .sort((x, y) => (0, exports.leaderboardScore)(y, sort) - (0, exports.leaderboardScore)(x, sort) || (x.userId < y.userId ? -1 : 1));
    const nameTaken = (guildId, name, except) => items.some(i => i.guildId === guildId && i.id !== except && (0, economyLogic_1.itemNameKey)(i.name) === (0, economyLogic_1.itemNameKey)(name));
    return {
        accounts, transactions, items,
        async getConfig(guildId) { return configs.get(guildId) ?? (0, economyLogic_1.normalizeEconomyConfig)({ ...seed.config }); },
        async saveConfig(guildId, config) { configs.set(guildId, { ...config }); },
        async account(guildId, userId) { const a = accounts.get(key(guildId, userId)); return a ? copy(a) : zero(guildId, userId); },
        async ensureAccount(guildId, userId) { if (!accounts.has(key(guildId, userId)))
            accounts.set(key(guildId, userId), zero(guildId, userId)); },
        async credit(guildId, userId, amount, swap) {
            const a = accounts.get(key(guildId, userId));
            if (!a || !validAmount(amount) || a.balance > economyLogic_1.MAX_BALANCE - amount)
                return null;
            if (swap && !sameTime(a[swap.field], swap.expected))
                return null;
            a.balance += amount;
            if (swap)
                Object.assign(a, swap.set);
            return copy(a);
        },
        async debit(guildId, userId, amount) {
            const a = accounts.get(key(guildId, userId));
            if (!a || !validAmount(amount) || a.balance < amount)
                return null;
            a.balance -= amount;
            return copy(a);
        },
        async apply(guildId, userId, raw) {
            const a = accounts.get(key(guildId, userId));
            const update = withBounds(raw);
            if (!a || !safeIncrements(raw) || !guardsHold(a, update.guard))
                return null;
            for (const [f, by] of Object.entries(update.inc ?? {}))
                a[f] = (a[f] ?? 0) + by;
            Object.assign(a, update.set ?? {});
            return copy(a);
        },
        async resetAccount(guildId, userId) {
            const a = accounts.get(key(guildId, userId));
            if (!a)
                return null;
            const before = copy(a);
            a.balance = 0;
            a.bank = 0;
            return before;
        },
        async stats(guildId, since) {
            const mine = [...accounts.values()].filter(a => a.guildId === guildId);
            const byType = new Map();
            for (const t of transactions) {
                if (t.guildId !== guildId || t.createdAt.getTime() < since.getTime())
                    continue;
                const row = byType.get(t.type) ?? { type: t.type, count: 0, total: 0 };
                row.count += 1;
                row.total += t.amount;
                byType.set(t.type, row);
            }
            return {
                accounts: mine.filter(a => a.balance > 0 || a.bank > 0).length,
                wallet: mine.reduce((n, a) => n + a.balance, 0),
                bank: mine.reduce((n, a) => n + a.bank, 0),
                activity: [...byType.values()].sort((x, y) => y.count - x.count || x.type.localeCompare(y.type)),
                since,
            };
        },
        async setBalance(guildId, userId, balance, bank) {
            const k = key(guildId, userId);
            const a = accounts.get(k) ?? zero(guildId, userId);
            a.balance = balance;
            if (bank !== undefined)
                a.bank = bank;
            accounts.set(k, a);
            return copy(a);
        },
        async leaderboard(guildId, offset, limit, sort = "total") {
            const all = ranked(guildId, sort);
            return { rows: all.slice(offset, offset + limit).map(a => ({ userId: a.userId, balance: a.balance, bank: a.bank, total: a.balance + a.bank })), total: all.length };
        },
        async rank(guildId, userId, sort = "total") {
            const all = ranked(guildId, sort);
            const at = all.findIndex(a => a.userId === userId);
            return at < 0 ? null : { rank: at + 1, total: all.length, value: (0, exports.leaderboardScore)(all[at], sort) };
        },
        async logTransaction(tx) { transactions.push({ ...tx }); },
        async recentTransactions(guildId, limit, userId, filter = {}) {
            return transactions.filter(t => t.guildId === guildId && (!userId || t.userId === userId)
                && (!filter.types || filter.types.includes(t.type))
                && (!filter.since || t.createdAt.getTime() >= filter.since.getTime())).slice().reverse().slice(0, limit);
        },
        async listItems(guildId) { return items.filter(i => i.guildId === guildId).sort((a, b) => a.price - b.price || a.name.localeCompare(b.name)).map(i => ({ ...i })); },
        async getItem(guildId, id) { const i = items.find(x => x.guildId === guildId && x.id === id); return i ? { ...i } : null; },
        async addItem(guildId, input, maxItems = economyLogic_1.MAX_SHOP_ITEMS) {
            if (items.filter(i => i.guildId === guildId).length >= maxItems)
                return "full";
            if (nameTaken(guildId, input.name))
                return "duplicate";
            const item = { ...input, id: (++seq).toString(16).padStart(24, "0"), guildId, createdAt: new Date(now()) };
            items.push(item);
            return { ...item };
        },
        async updateItem(guildId, id, input) {
            const i = items.find(x => x.guildId === guildId && x.id === id);
            if (!i)
                return null;
            if (nameTaken(guildId, input.name, id))
                return "duplicate";
            Object.assign(i, input);
            return { ...i };
        },
        async removeItem(guildId, id) {
            const at = items.findIndex(x => x.guildId === guildId && x.id === id);
            return at < 0 ? null : items.splice(at, 1)[0];
        },
        async takeStock(guildId, id) {
            const i = items.find(x => x.guildId === guildId && x.id === id);
            if (!i)
                return false;
            if (i.stock === null)
                return true;
            if (i.stock <= 0)
                return false;
            i.stock -= 1;
            return true;
        },
        async returnStock(guildId, id) {
            const i = items.find(x => x.guildId === guildId && x.id === id);
            if (i && i.stock !== null)
                i.stock += 1;
        },
        async addInventory(guildId, userId, item) {
            const rows = inv.get(key(guildId, userId)) ?? [];
            const row = rows.find(r => r.itemId === item.id);
            if (row)
                Object.assign(row, { quantity: row.quantity + 1, name: item.name, roleId: item.roleId });
            else
                rows.push({ itemId: item.id, name: item.name, quantity: 1, roleId: item.roleId, bought: 0 });
            inv.set(key(guildId, userId), rows);
        },
        async takeInventory(guildId, userId, itemId) {
            const row = (inv.get(key(guildId, userId)) ?? []).find(r => r.itemId === itemId);
            if (!row || row.quantity < 1)
                return false;
            row.quantity -= 1;
            return true;
        },
        async reservePurchase(guildId, userId, item, limit) {
            const rows = inv.get(key(guildId, userId)) ?? [];
            let row = rows.find(r => r.itemId === item.id);
            if (!row) {
                row = { itemId: item.id, name: item.name, quantity: 0, roleId: item.roleId, bought: 0 };
                rows.push(row);
                inv.set(key(guildId, userId), rows);
            }
            if (row.bought >= limit)
                return false;
            row.bought += 1;
            return true;
        },
        async releasePurchase(guildId, userId, itemId) {
            const row = (inv.get(key(guildId, userId)) ?? []).find(r => r.itemId === itemId);
            if (row && row.bought > 0)
                row.bought -= 1;
        },
        async inventory(guildId, userId) {
            return (inv.get(key(guildId, userId)) ?? []).filter(r => r.quantity > 0).map(({ bought: _bought, ...r }) => ({ ...r }));
        },
    };
}
