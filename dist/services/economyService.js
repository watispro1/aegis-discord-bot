"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.EconomyService = exports.HISTORY_BROWSE_MAX = void 0;
exports.economy = economy;
exports.economyWith = economyWith;
exports.memoryEconomy = memoryEconomy;
/**
 * Economy operations on top of an EconomyStore: daily and work claims with
 * persisted cooldowns, transfers, purchases, staff adjustments and the
 * transaction log. Results are plain objects; the slash commands and the
 * dashboard turn them into replies.
 */
const node_crypto_1 = require("node:crypto");
const logger_1 = require("../utils/logger");
const premium_1 = require("./premium");
const premiumLimits_1 = require("./premiumLimits");
const economyLogic_1 = require("./economyLogic");
const economyStore_1 = require("./economyStore");
const flows = __importStar(require("./economyFlows"));
const activities = __importStar(require("./economyActivities"));
const SWAP_RETRIES = 3;
/** Most transactions /transactions loads for paging (the log keeps 90 days). */
exports.HISTORY_BROWSE_MAX = 250;
class EconomyService {
    store;
    options;
    now;
    rng;
    flow;
    constructor(store, options = {}) {
        this.store = store;
        this.options = options;
        this.now = options.now ?? Date.now;
        this.rng = options.rng ?? Math.random;
        this.flow = {
            store, now: () => this.now(), randomInt: options.randomInt ?? (max => (0, node_crypto_1.randomInt)(max)),
            log: (...args) => this.log(...args),
        };
    }
    config(guildId) { return this.store.getConfig(guildId); }
    /** Validate and save a settings change. */
    async updateConfig(guildId, input) {
        const result = (0, economyLogic_1.applyEconomySettings)(await this.store.getConfig(guildId), input);
        if (result.ok)
            await this.store.saveConfig(guildId, result.value);
        return result;
    }
    balance(guildId, userId) { return this.store.account(guildId, userId); }
    async log(guildId, userId, type, amount, balanceAfter, extra = {}) {
        // A lost log line must never undo or fail a balance change that already happened.
        await this.store.logTransaction({
            guildId, userId, type, amount, balanceAfter,
            otherUserId: extra.otherUserId ?? null, actorId: extra.actorId ?? null, note: extra.note ?? null,
            createdAt: new Date(this.now()),
        }).catch(err => logger_1.logger.warn(`Economy: failed to log ${type} for ${userId} in ${guildId}`, err));
    }
    /**
     * One claim attempt per loop: read the cooldown, compute the payout, then
     * credit only if the cooldown field is still what was read. A second claim
     * racing this one fails the swap, re-reads and sees the cooldown.
     */
    async claim(guildId, userId, kind) {
        const cfg = await this.store.getConfig(guildId);
        await this.store.ensureAccount(guildId, userId);
        for (let attempt = 0; attempt < SWAP_RETRIES; attempt++) {
            const acct = await this.store.account(guildId, userId);
            const now = this.now();
            const field = kind === "daily" ? "lastDaily" : "lastWork";
            const result = kind === "daily" ? (0, economyLogic_1.dailyClaim)(acct.lastDaily, acct.dailyStreak, now, cfg) : (0, economyLogic_1.workClaim)(acct.lastWork, now, cfg, this.rng);
            if (!result.ok)
                return { ok: false, reason: "cooldown", retryAt: result.retryAt };
            if (acct.balance > economyLogic_1.MAX_BALANCE - result.amount)
                return { ok: false, reason: "cap" };
            const set = kind === "daily" ? { lastDaily: new Date(now), dailyStreak: result.streak } : { lastWork: new Date(now) };
            const after = await this.store.credit(guildId, userId, result.amount, { field, expected: acct[field], set });
            if (after) {
                await this.log(guildId, userId, kind, result.amount, after.balance, kind === "daily" ? { note: `streak ${result.streak}` } : {});
                return { ok: true, amount: result.amount, streak: result.streak, balance: after.balance };
            }
        }
        // Lost every swap: someone else claimed in between; report their cooldown.
        const acct = await this.store.account(guildId, userId);
        const retry = kind === "daily" ? (0, economyLogic_1.dailyClaim)(acct.lastDaily, acct.dailyStreak, this.now(), cfg) : (0, economyLogic_1.workClaim)(acct.lastWork, this.now(), cfg, this.rng);
        return retry.ok ? { ok: false, reason: "cap" } : { ok: false, reason: "cooldown", retryAt: retry.retryAt };
    }
    daily(guildId, userId) { return this.claim(guildId, userId, "daily"); }
    /** /work with levels, boosts and crypto RNG (see economyActivities.work). */
    async work(guildId, userId) { return activities.work(this.flow, await this.config(guildId), guildId, userId); }
    async interest(guildId, userId) { return activities.interest(this.flow, await this.config(guildId), guildId, userId); }
    /** Rob another member. Membership, tenure and the target being a real member are checked by the caller. */
    async rob(guildId, robberId, targetId, targetIsBot) { return activities.rob(this.flow, await this.config(guildId), guildId, robberId, targetId, targetIsBot); }
    /** A member's own recent transactions (this server only). */
    history(guildId, userId, limit = 10) { return this.store.recentTransactions(guildId, Math.max(1, Math.min(25, Math.floor(limit))), userId); }
    /** Up to `limit` (≤ HISTORY_BROWSE_MAX) of a member's transactions, newest first, narrowed by type and time; for paged /transactions. */
    browseHistory(guildId, userId, filter = {}, limit = exports.HISTORY_BROWSE_MAX) {
        return this.store.recentTransactions(guildId, Math.max(1, Math.min(exports.HISTORY_BROWSE_MAX, Math.floor(limit))), userId, filter);
    }
    /** Server totals and the last `days` days of activity (this server only). */
    stats(guildId, days = 7) { return this.store.stats(guildId, new Date(this.now() - Math.max(1, Math.min(90, days)) * 86_400_000)); }
    async weekly(guildId, userId) { return flows.weekly(this.flow, await this.config(guildId), guildId, userId); }
    async crime(guildId, userId) { return flows.crime(this.flow, await this.config(guildId), guildId, userId); }
    async deposit(guildId, userId, request) { return flows.moveBank(this.flow, await this.config(guildId), guildId, userId, "deposit", request); }
    async withdraw(guildId, userId, request) { return flows.moveBank(this.flow, await this.config(guildId), guildId, userId, "withdraw", request); }
    async gamble(guildId, userId, bet, game) { return flows.gamble(this.flow, await this.config(guildId), guildId, userId, bet, game); }
    /** Transfer with the server's daily limit and tax. Membership age and self/bot rules are checked by the caller. */
    async pay(guildId, fromId, toId, amount) { return flows.pay(this.flow, await this.config(guildId), guildId, fromId, toId, amount); }
    /** Use an inventory item: an effect item (shield, boost) or a role pass. */
    async useItem(guildId, userId, itemId, hooks) {
        const item = await this.store.getItem(guildId, itemId);
        if (item?.effect) {
            const owned = (await this.store.inventory(guildId, userId)).some(r => r.itemId === itemId);
            if (!owned)
                return { ok: false, reason: "not_owned" };
            return activities.useEffect(this.flow, guildId, userId, item);
        }
        return flows.useItem(this.flow, guildId, userId, itemId, hooks);
    }
    async sellItem(guildId, userId, itemId) { return flows.sellItem(this.flow, await this.config(guildId), guildId, userId, itemId); }
    /**
     * Buy one unit. Order: count it toward the per-member limit, reserve stock,
     * take the coins, grant the role (unless it is given by /use); each later
     * failure gives back what the earlier steps took.
     * `grantRole` returns null on success or a reason it failed.
     */
    async buy(guildId, userId, itemId, opts = {}) {
        const item = await this.store.getItem(guildId, itemId);
        if (!item)
            return { ok: false, reason: "not_found" };
        const grantNow = Boolean(item.roleId) && !item.useToGrant;
        if (grantNow && opts.ownsRole?.(item.roleId))
            return { ok: false, reason: "already_owned" };
        const limited = item.perUserLimit !== null;
        if (limited && !(await this.store.reservePurchase(guildId, userId, item, item.perUserLimit)))
            return { ok: false, reason: "limit", limit: item.perUserLimit };
        const release = async () => { if (limited)
            await this.store.releasePurchase(guildId, userId, item.id); };
        if (!(await this.store.takeStock(guildId, item.id))) {
            await release();
            return { ok: false, reason: "sold_out" };
        }
        const after = await this.store.debit(guildId, userId, item.price);
        if (!after) {
            await this.store.returnStock(guildId, item.id);
            await release();
            return { ok: false, reason: "insufficient", balance: (await this.store.account(guildId, userId)).balance, price: item.price };
        }
        if (grantNow) {
            const failed = opts.grantRole ? await opts.grantRole(item.roleId, item.roleDurationHours).catch((err) => (err instanceof Error ? err.message : "Discord refused the role.")) : "Roles can't be granted here.";
            if (failed) {
                const refunded = await this.store.credit(guildId, userId, item.price) ?? await this.store.apply(guildId, userId, { inc: { bank: item.price } });
                if (!refunded)
                    logger_1.logger.error(`Economy: could not refund ${item.price} to ${userId} in ${guildId} after a failed role grant`);
                await this.store.returnStock(guildId, item.id);
                await release();
                return { ok: false, reason: "role_failed", detail: failed };
            }
        }
        await this.store.addInventory(guildId, userId, item);
        await this.log(guildId, userId, "buy", -item.price, after.balance, { note: item.name.slice(0, 100) });
        return { ok: true, item: { ...item, stock: item.stock === null ? null : item.stock - 1 }, balance: after.balance };
    }
    /** Staff give/take (wallet) and reset (wallet and bank). Recorded in the transaction log with who did it and why. */
    async adjust(guildId, userId, action, amount, actorId, reason) {
        const before = await this.store.account(guildId, userId);
        if (action !== "reset" && !(Number.isSafeInteger(amount) && amount >= 1 && amount <= economyLogic_1.MAX_BALANCE))
            return { ok: false, reason: "invalid", balance: before.balance };
        let previous = before.balance;
        let balance;
        if (action === "reset") {
            // One atomic update that reports what it removed, so the log always matches what was actually taken.
            const was = await this.store.resetAccount(guildId, userId);
            previous = was ? was.balance + was.bank : 0;
            balance = 0;
            amount = previous;
            // An account that was already empty has no balance change to record.
            if (previous > 0)
                await this.log(guildId, userId, "admin_reset", -previous, balance, { actorId, note: reason });
        }
        else if (action === "give") {
            await this.store.ensureAccount(guildId, userId);
            const after = await this.store.credit(guildId, userId, amount);
            if (!after)
                return { ok: false, reason: "cap", balance: previous };
            balance = after.balance;
            await this.log(guildId, userId, "admin_give", amount, balance, { actorId, note: reason });
        }
        else {
            const after = await this.store.debit(guildId, userId, amount);
            if (!after)
                return { ok: false, reason: "insufficient", balance: previous };
            balance = after.balance;
            await this.log(guildId, userId, "admin_take", -amount, balance, { actorId, note: reason });
        }
        await Promise.resolve(this.options.onAdjust?.({ guildId, userId, actorId, action, amount, balance, reason })).catch(err => logger_1.logger.warn("Economy: adjust hook failed", err));
        return { ok: true, balance, previous };
    }
    leaderboard(guildId, page, perPage, sort = "total") {
        const safePage = Math.max(1, Math.floor(page));
        return this.store.leaderboard(guildId, (safePage - 1) * perPage, perPage, sort);
    }
    /** A member's place on the leaderboard, or null when they have no coins. */
    rank(guildId, userId, sort = "total") { return this.store.rank(guildId, userId, sort); }
    recentTransactions(guildId, limit, userId) { return this.store.recentTransactions(guildId, limit, userId); }
    items(guildId) { return this.store.listItems(guildId); }
    item(guildId, id) { return this.store.getItem(guildId, id); }
    inventory(guildId, userId) { return this.store.inventory(guildId, userId); }
    /** Validate then add. Role hierarchy is checked by the caller, which knows the roles. */
    async addItem(guildId, raw) {
        const v = (0, economyLogic_1.validateShopItem)(raw);
        if (!v.ok)
            return v;
        const max = await (0, premium_1.premiumLimit)(guildId, "shopItems");
        const r = await this.store.addItem(guildId, v.value, max);
        if (r === "full")
            return { ok: false, errors: { name: `The shop is full (${max} items). Remove one first.${(0, premiumLimits_1.premiumUpsell)("shopItems", max)}` } };
        if (r === "duplicate")
            return { ok: false, errors: { name: "An item with that name already exists." } };
        return { ok: true, value: r };
    }
    async editItem(guildId, id, input) {
        const v = (0, economyLogic_1.validateShopItem)(input);
        if (!v.ok)
            return v;
        const r = await this.store.updateItem(guildId, id, v.value);
        if (r === null)
            return { ok: false, errors: { name: "That item no longer exists." } };
        if (r === "duplicate")
            return { ok: false, errors: { name: "An item with that name already exists." } };
        return { ok: true, value: r };
    }
    removeItem(guildId, id) { return this.store.removeItem(guildId, id); }
}
exports.EconomyService = EconomyService;
let sharedStore = null;
let shared = null;
function mongoStore() {
    if (!sharedStore) {
        const { mongoEconomyStore } = require("./economyMongo");
        sharedStore = mongoEconomyStore();
    }
    return sharedStore;
}
/** The bot's economy service (Mongo). Created on first use. */
function economy() {
    shared ??= new EconomyService(mongoStore());
    return shared;
}
/** A service on the same Mongo store (and settings cache) with its own options, e.g. the dashboard's mod-log hook. */
function economyWith(options) {
    return new EconomyService(mongoStore(), options);
}
/** In-memory service for tests and previews. */
function memoryEconomy(seed = {}, options = {}) {
    const store = (0, economyStore_1.memoryEconomyStore)(seed);
    return { store, service: new EconomyService(store, { now: seed.now, ...options }) };
}
