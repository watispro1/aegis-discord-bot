"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.weekly = weekly;
exports.moveBank = moveBank;
exports.crime = crime;
exports.gamble = gamble;
exports.pay = pay;
exports.useItem = useItem;
exports.sellItem = sellItem;
/**
 * Economy operations beyond daily/work/shop: /weekly, the bank, /crime,
 * /gamble, guarded /pay, item use and sale. Each balance change is one
 * guarded store.apply (a single findOneAndUpdate in Mongo); when a guard
 * fails because something else changed the account in between, the flow
 * re-reads and tries again a few times.
 */
const logger_1 = require("../utils/logger");
const economyConfig_1 = require("./economyConfig");
const economyRules_1 = require("./economyRules");
const economyProgress_1 = require("./economyProgress");
const RETRIES = 3;
async function weekly(ctx, cfg, guildId, userId) {
    if (cfg.weeklyAmount <= 0)
        return { ok: false, reason: "off" };
    await ctx.store.ensureAccount(guildId, userId);
    const now = ctx.now();
    const after = await ctx.store.apply(guildId, userId, {
        inc: { balance: cfg.weeklyAmount },
        set: { lastWeekly: new Date(now) },
        guard: { notAfter: { lastWeekly: new Date(now - economyRules_1.WEEKLY_COOLDOWN_MS) } },
    });
    if (!after) {
        const acct = await ctx.store.account(guildId, userId);
        const retryAt = (0, economyRules_1.cooldownLeft)(acct.lastWeekly, economyRules_1.WEEKLY_COOLDOWN_MS, now);
        return retryAt ? { ok: false, reason: "cooldown", retryAt } : { ok: false, reason: "cap" };
    }
    await ctx.log(guildId, userId, "weekly", cfg.weeklyAmount, after.balance);
    return { ok: true, amount: cfg.weeklyAmount, balance: after.balance };
}
/** Move coins between wallet and bank, both in one update. */
async function moveBank(ctx, cfg, guildId, userId, direction, request) {
    await ctx.store.ensureAccount(guildId, userId);
    for (let attempt = 0; attempt < RETRIES; attempt++) {
        const acct = await ctx.store.account(guildId, userId);
        const plan = direction === "deposit" ? (0, economyRules_1.planDeposit)(request, acct.balance, acct.bank, cfg.bankCap) : (0, economyRules_1.planWithdraw)(request, acct.balance, acct.bank);
        if (!plan.ok)
            return { ok: false, reason: plan.reason, wallet: acct.balance, bank: acct.bank };
        const amount = plan.amount;
        const update = direction === "deposit"
            ? { inc: { balance: -amount, bank: amount }, guard: cfg.bankCap > 0 ? { atMost: { bank: cfg.bankCap - amount } } : {} }
            : { inc: { balance: amount, bank: -amount } };
        const after = await ctx.store.apply(guildId, userId, update);
        if (after) {
            await ctx.log(guildId, userId, direction, direction === "deposit" ? -amount : amount, after.balance, { note: `bank ${after.bank}` });
            return { ok: true, amount, wallet: after.balance, bank: after.bank };
        }
    }
    return { ok: false, reason: "busy" };
}
/**
 * One /crime. The roll happens once, before any retry, so losing a race
 * never earns a second chance; a fine is re-capped to the wallet on retry.
 */
async function crime(ctx, cfg, guildId, userId) {
    if (!cfg.crimeEnabled)
        return { ok: false, reason: "off" };
    await ctx.store.ensureAccount(guildId, userId);
    const cooldown = cfg.crimeCooldownMinutes * 60_000;
    let roll = null;
    for (let attempt = 0; attempt < RETRIES; attempt++) {
        const acct = await ctx.store.account(guildId, userId);
        const now = ctx.now();
        const retryAt = (0, economyRules_1.cooldownLeft)(acct.lastCrime, cooldown, now);
        if (retryAt)
            return { ok: false, reason: "cooldown", retryAt };
        roll ??= (0, economyRules_1.rollCrime)(cfg, acct.balance, ctx.randomInt);
        const guard = { notAfter: { lastCrime: new Date(now - cooldown) } };
        const set = { lastCrime: new Date(now) };
        if (roll.success) {
            if (acct.balance > economyConfig_1.MAX_BALANCE - roll.amount)
                return { ok: false, reason: "cap" };
            const after = await ctx.store.apply(guildId, userId, { inc: { balance: roll.amount }, set, guard });
            if (after) {
                await ctx.log(guildId, userId, "crime", roll.amount, after.balance);
                return { ok: true, success: true, amount: roll.amount, balance: after.balance };
            }
        }
        else {
            const fine = Math.min(cfg.crimeFine, acct.balance);
            const after = await ctx.store.apply(guildId, userId, { inc: fine > 0 ? { balance: -fine } : {}, set, guard });
            if (after) {
                if (fine > 0)
                    await ctx.log(guildId, userId, "crime_fine", -fine, after.balance);
                return { ok: true, success: false, fine, balance: after.balance };
            }
        }
    }
    return { ok: false, reason: "busy" };
}
/**
 * Place a bet and settle it. The bet is taken in one update that also checks
 * the cooldown and the daily loss cap (on the stored day, or starting a new
 * day), so concurrent bets can't slip past either.
 */
async function gamble(ctx, cfg, guildId, userId, bet, game) {
    if (game.game === "dice" && !(Number.isSafeInteger(game.guess) && game.guess >= 1 && game.guess <= 6)) {
        return { ok: false, reason: "refused", refusal: { reason: "invalid" }, resetsAt: (0, economyRules_1.nextUtcMidnight)(ctx.now()) };
    }
    if (!Number.isSafeInteger(bet) || bet < 1)
        return { ok: false, reason: "refused", refusal: { reason: "invalid" }, resetsAt: (0, economyRules_1.nextUtcMidnight)(ctx.now()) };
    await ctx.store.ensureAccount(guildId, userId);
    const cooldown = cfg.gambleCooldownSeconds * 1000;
    for (let attempt = 0; attempt < RETRIES; attempt++) {
        const acct = await ctx.store.account(guildId, userId);
        const now = ctx.now();
        const day = (0, economyRules_1.utcDay)(now);
        const retryAt = (0, economyRules_1.cooldownLeft)(acct.lastGamble, cooldown, now);
        if (retryAt && cooldown > 0)
            return { ok: false, reason: "cooldown", retryAt };
        const lossToday = acct.gambleDay === day ? acct.gambleLoss : 0;
        const refusal = (0, economyRules_1.betRefusal)(bet, { cfg, wallet: acct.balance, lossToday });
        if (refusal)
            return { ok: false, reason: "refused", refusal, resetsAt: (0, economyRules_1.nextUtcMidnight)(now) };
        const notAfter = { lastGamble: new Date(now - cooldown) };
        const capGuard = cfg.gambleDailyLossCap > 0 ? { gambleLoss: cfg.gambleDailyLossCap - bet } : {};
        const placed = acct.gambleDay === day
            ? await ctx.store.apply(guildId, userId, { inc: { balance: -bet, gambleLoss: bet }, set: { lastGamble: new Date(now) }, guard: { dayIs: { gambleDay: day }, atMost: capGuard, notAfter } })
            : await ctx.store.apply(guildId, userId, { inc: { balance: -bet }, set: { gambleDay: day, gambleLoss: bet, lastGamble: new Date(now) }, guard: { dayIsNot: { gambleDay: day }, notAfter } });
        if (!placed)
            continue;
        const result = game.game === "coinflip" ? (0, economyRules_1.playCoinflip)(bet, game.call, ctx.randomInt)
            : game.game === "dice" ? (0, economyProgress_1.playDice)(bet, game.guess, ctx.randomInt)
                : (0, economyRules_1.playSlots)(bet, ctx.randomInt);
        let after = placed;
        if (result.payout > 0) {
            // Winnings go to the wallet; if coins that arrived meanwhile filled it, they go to the bank instead of vanishing.
            // Winnings only offset the loss of the day the bet was placed on; once another bet has started a new UTC
            // day they are paid without touching that day's counter, so a late win can't buy extra room tomorrow.
            const settle = async (field) => await ctx.store.apply(guildId, userId, { inc: { [field]: result.payout, gambleLoss: -result.payout }, guard: { dayIs: { gambleDay: day } } })
                ?? await ctx.store.apply(guildId, userId, { inc: { [field]: result.payout }, guard: { dayIsNot: { gambleDay: day } } });
            const settled = await settle("balance") ?? await settle("bank");
            if (settled)
                after = settled;
            else
                logger_1.logger.error(`Economy: could not pay out ${result.payout} to ${userId} in ${guildId} after a ${game.game} bet`);
        }
        await ctx.log(guildId, userId, "gamble", result.payout - bet, after.balance, { note: `${game.game} bet ${bet}: ${result.detail}`.slice(0, 100) });
        return { ok: true, result, bet, balance: after.balance, lossToday: after.gambleLoss };
    }
    return { ok: false, reason: "busy" };
}
/**
 * Move coins: debit the sender (balance and daily limit checked in the same
 * update), credit the recipient the amount minus tax, and refund the sender
 * if the recipient is full. Tax is removed from circulation.
 */
async function pay(ctx, cfg, guildId, fromId, toId, amount) {
    // The command checks these too; the service refuses them on its own so no caller can mint coins with a negative amount.
    if (fromId === toId || !Number.isSafeInteger(amount) || amount < 1 || amount > economyConfig_1.MAX_BALANCE)
        return { ok: false, reason: "invalid" };
    await ctx.store.ensureAccount(guildId, fromId);
    const tax = (0, economyRules_1.payTax)(amount, cfg.payTaxPercent);
    const net = amount - tax;
    for (let attempt = 0; attempt < RETRIES; attempt++) {
        const acct = await ctx.store.account(guildId, fromId);
        const now = ctx.now();
        const day = (0, economyRules_1.utcDay)(now);
        const room = (0, economyRules_1.payRoomToday)(cfg.payDailyLimit, acct.payDay, acct.payTotal, day);
        if (amount > room)
            return { ok: false, reason: "limit", room, resetsAt: (0, economyRules_1.nextUtcMidnight)(now) };
        if (acct.balance < amount)
            return { ok: false, reason: "insufficient", balance: acct.balance };
        const limitGuard = cfg.payDailyLimit > 0 ? { payTotal: cfg.payDailyLimit - amount } : {};
        const from = acct.payDay === day
            ? await ctx.store.apply(guildId, fromId, { inc: { balance: -amount, payTotal: amount }, guard: { dayIs: { payDay: day }, atMost: limitGuard } })
            : await ctx.store.apply(guildId, fromId, { inc: { balance: -amount }, set: { payDay: day, payTotal: amount }, guard: { dayIsNot: { payDay: day } } });
        if (!from)
            continue;
        await ctx.store.ensureAccount(guildId, toId);
        const to = net > 0 ? await ctx.store.credit(guildId, toId, net) : await ctx.store.account(guildId, toId);
        if (!to) {
            const refunded = await ctx.store.apply(guildId, fromId, { inc: { balance: amount, payTotal: -amount }, guard: { dayIs: { payDay: day } } })
                ?? await ctx.store.credit(guildId, fromId, amount)
                ?? await ctx.store.apply(guildId, fromId, { inc: { bank: amount } });
            if (!refunded)
                logger_1.logger.error(`Economy: could not refund ${amount} to ${fromId} in ${guildId} after a failed pay`);
            return { ok: false, reason: "recipient_full" };
        }
        await ctx.log(guildId, fromId, "pay_out", -amount, from.balance, { otherUserId: toId, note: tax > 0 ? `tax ${tax}` : null });
        await ctx.log(guildId, toId, "pay_in", net, to.balance, { otherUserId: fromId, note: tax > 0 ? `after ${tax} tax` : null });
        return { ok: true, from, to, sent: net, tax };
    }
    return { ok: false, reason: "busy" };
}
/** Use one unit of an inventory item: take it, then grant its role; a failed grant gives the unit back. */
async function useItem(ctx, guildId, userId, itemId, hooks) {
    const owned = (await ctx.store.inventory(guildId, userId)).find(r => r.itemId === itemId);
    if (!owned)
        return { ok: false, reason: "not_owned" };
    const item = await ctx.store.getItem(guildId, itemId);
    const refusal = (0, economyRules_1.useRefusal)(item, Boolean(item?.roleId && hooks.ownsRole?.(item.roleId)));
    if (refusal || !item?.roleId)
        return { ok: false, reason: "refused", detail: refusal ?? "That item can't be used." };
    if (!(await ctx.store.takeInventory(guildId, userId, item.id)))
        return { ok: false, reason: "not_owned" };
    const failed = hooks.grantRole
        ? await hooks.grantRole(item.roleId, item.roleDurationHours).catch((err) => (err instanceof Error ? err.message : "Discord refused the role."))
        : "Roles can't be granted here.";
    if (failed) {
        await ctx.store.addInventory(guildId, userId, item);
        return { ok: false, reason: "role_failed", detail: failed };
    }
    const acct = await ctx.store.account(guildId, userId);
    await ctx.log(guildId, userId, "use", 0, acct.balance, { note: item.name.slice(0, 100) });
    return { ok: true, item };
}
async function sellItem(ctx, cfg, guildId, userId, itemId) {
    if (cfg.shopSellPercent <= 0)
        return { ok: false, reason: "off" };
    const owned = (await ctx.store.inventory(guildId, userId)).find(r => r.itemId === itemId);
    if (!owned)
        return { ok: false, reason: "not_owned" };
    const item = await ctx.store.getItem(guildId, itemId);
    const price = item ? (0, economyRules_1.sellPrice)(item, cfg.shopSellPercent) : null;
    if (!item || price === null)
        return { ok: false, reason: "not_sellable" };
    if (!(await ctx.store.takeInventory(guildId, userId, item.id)))
        return { ok: false, reason: "not_owned" };
    await ctx.store.ensureAccount(guildId, userId);
    const after = price > 0 ? await ctx.store.credit(guildId, userId, price) : await ctx.store.account(guildId, userId);
    if (!after) {
        await ctx.store.addInventory(guildId, userId, item);
        return { ok: false, reason: "cap" };
    }
    await ctx.log(guildId, userId, "sell", price, after.balance, { note: item.name.slice(0, 100) });
    return { ok: true, item, price, balance: after.balance };
}
