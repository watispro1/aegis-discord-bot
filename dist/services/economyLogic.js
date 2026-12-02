"use strict";
/**
 * Economy rules with no I/O: daily/work payouts and cooldowns, /pay rules,
 * shop item validation and the role hierarchy rule for role items. Settings
 * live in economyConfig.ts (re-exported here). Used by the slash commands,
 * the service and the dashboard.
 */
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
var __exportStar = (this && this.__exportStar) || function(m, exports) {
    for (var p in m) if (p !== "default" && !Object.prototype.hasOwnProperty.call(exports, p)) __createBinding(exports, m, p);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.DANGEROUS_ROLE_PERMISSIONS = exports.SHOP_LIMITS = exports.TRANSACTION_TTL_DAYS = exports.MAX_SHOP_ITEMS_ANY = exports.MAX_SHOP_ITEMS = void 0;
exports.formatCoins = formatCoins;
exports.parseAmount = parseAmount;
exports.dailyClaim = dailyClaim;
exports.workClaim = workClaim;
exports.relativeTimestamp = relativeTimestamp;
exports.payRefusal = payRefusal;
exports.needsPayConfirmation = needsPayConfirmation;
exports.validateShopItem = validateShopItem;
exports.itemNameKey = itemNameKey;
exports.dangerousPermissionNames = dangerousPermissionNames;
exports.roleItemRefusal = roleItemRefusal;
const premium_1 = require("../config/premium");
const economyConfig_1 = require("./economyConfig");
const economyProgress_1 = require("./economyProgress");
__exportStar(require("./economyConfig"), exports);
/** Free cap on shop items; Aegis Premium raises it (src/config/premium.ts). */
exports.MAX_SHOP_ITEMS = premium_1.PREMIUM_LIMITS.shopItems.free;
/** Largest cap any server can have, for listing what exists. */
exports.MAX_SHOP_ITEMS_ANY = (0, premium_1.maxLimitValue)("shopItems");
/** Transactions are kept this long (Mongo TTL). */
exports.TRANSACTION_TTL_DAYS = 90;
/** "🪙 1,250 coins" */
function formatCoins(cfg, amount) {
    return `${cfg.currencyEmoji} ${Math.trunc(amount).toLocaleString("en-US")} ${cfg.currencyName}`;
}
/** A user-typed amount ("1,000", "2500") as whole coins in 1..MAX_BALANCE, else null. */
function parseAmount(value) {
    if (typeof value === "number")
        return Number.isSafeInteger(value) && value >= 1 && value <= economyConfig_1.MAX_BALANCE ? value : null;
    if (typeof value !== "string")
        return null;
    const clean = value.replace(/[,_\s]/g, "");
    if (!/^\d{1,13}$/.test(clean))
        return null;
    return parseAmount(Number(clean));
}
function dailyClaim(last, streak, now, cfg) {
    const cooldown = cfg.dailyCooldownHours * 3_600_000;
    const lastMs = last ? last.getTime() : null;
    if (lastMs !== null && now - lastMs < cooldown)
        return { ok: false, retryAt: lastMs + cooldown };
    // Claiming again within two cooldowns keeps the streak going.
    const nextStreak = lastMs !== null && now - lastMs < cooldown * 2 ? Math.max(1, streak) + 1 : 1;
    const bonusDays = Math.min(nextStreak - 1, cfg.dailyStreakCapDays);
    return { ok: true, amount: cfg.dailyAmount + bonusDays * cfg.dailyStreakBonus, streak: nextStreak };
}
function workClaim(last, now, cfg, rng = Math.random) {
    const cooldown = cfg.workCooldownMinutes * 60_000;
    const lastMs = last ? last.getTime() : null;
    if (lastMs !== null && now - lastMs < cooldown)
        return { ok: false, retryAt: lastMs + cooldown };
    const span = cfg.workMax - cfg.workMin + 1;
    const roll = Math.min(span - 1, Math.max(0, Math.floor(rng() * span)));
    return { ok: true, amount: cfg.workMin + roll, streak: 0 };
}
/** Discord relative timestamp, e.g. "<t:1700000000:R>". */
function relativeTimestamp(ms) {
    return `<t:${Math.ceil(ms / 1000)}:R>`;
}
/* Pay */
function payRefusal(input) {
    if (input.fromId === input.toId)
        return "You can't pay yourself.";
    if (input.toBot)
        return "Bots can't hold coins.";
    if (input.amount === null)
        return `Amount must be a whole number from 1 to ${economyConfig_1.MAX_BALANCE.toLocaleString("en-US")}.`;
    return null;
}
function needsPayConfirmation(amount, cfg) {
    return cfg.payConfirmThreshold > 0 && amount >= cfg.payConfirmThreshold;
}
exports.SHOP_LIMITS = { name: 40, description: 200, maxStock: 1_000_000, maxPerUser: 1000, maxRoleHours: 8760 };
const SNOWFLAKE = /^\d{17,20}$/;
/** Validate a shop item; returns the cleaned item or field errors. */
function validateShopItem(raw) {
    const errors = {};
    const name = typeof raw.name === "string" ? raw.name.replace(/\s+/g, " ").trim() : "";
    if (!name || name.length > exports.SHOP_LIMITS.name)
        errors.name = `Item name: 1–${exports.SHOP_LIMITS.name} characters.`;
    else if (/[@<>`]|https?:/i.test(name))
        errors.name = "Item names can't contain mentions, links, < > @ or `.";
    const description = typeof raw.description === "string" ? raw.description.trim() : "";
    if (description.length > exports.SHOP_LIMITS.description)
        errors.description = `Description: at most ${exports.SHOP_LIMITS.description} characters.`;
    const price = parseAmount(raw.price);
    if (price === null)
        errors.price = `Price must be a whole number from 1 to ${economyConfig_1.MAX_BALANCE.toLocaleString("en-US")}.`;
    let roleId = null;
    if (raw.roleId !== undefined && raw.roleId !== null && raw.roleId !== "") {
        if (typeof raw.roleId !== "string" || !SNOWFLAKE.test(raw.roleId))
            errors.roleId = "Pick a role from the list.";
        else
            roleId = raw.roleId;
    }
    let stock = null;
    if (raw.stock !== undefined && raw.stock !== null && raw.stock !== "") {
        stock = (0, economyConfig_1.intIn)(raw.stock, [0, exports.SHOP_LIMITS.maxStock]);
        if (stock === null)
            errors.stock = `Stock must be blank (unlimited) or a whole number from 0 to ${exports.SHOP_LIMITS.maxStock.toLocaleString("en-US")}.`;
    }
    const perUserLimit = optionalInt(raw.perUserLimit, [1, exports.SHOP_LIMITS.maxPerUser]);
    if (perUserLimit === undefined)
        errors.perUserLimit = `Per-member limit must be blank (no limit) or a whole number from 1 to ${exports.SHOP_LIMITS.maxPerUser.toLocaleString("en-US")}.`;
    const roleDurationHours = optionalInt(raw.roleDurationHours, [1, exports.SHOP_LIMITS.maxRoleHours]);
    if (roleDurationHours === undefined)
        errors.roleDurationHours = `Role duration must be blank (permanent) or 1 to ${exports.SHOP_LIMITS.maxRoleHours.toLocaleString("en-US")} hours.`;
    else if (roleDurationHours !== null && !roleId && !errors.roleId)
        errors.roleDurationHours = "A duration only applies to items that give a role.";
    const useToGrant = roleId !== null && (raw.useToGrant === true || raw.useToGrant === "on" || raw.useToGrant === "true");
    let effect = null;
    let effectHours = null;
    let effectPercent = null;
    if (raw.effect !== undefined && raw.effect !== null && raw.effect !== "" && raw.effect !== "none") {
        if (!(0, economyProgress_1.isItemEffect)(raw.effect))
            errors.effect = "Pick an effect from the list.";
        else if (roleId)
            errors.effect = "An item can give a role or an effect, not both.";
        else
            effect = raw.effect;
    }
    if (effect) {
        const hours = optionalInt(raw.effectHours, [1, economyProgress_1.EFFECT_LIMITS.maxHours]);
        if (hours === undefined || hours === null)
            errors.effectHours = `Effect length must be 1 to ${economyProgress_1.EFFECT_LIMITS.maxHours} hours.`;
        else
            effectHours = hours;
        if (effect === "work_boost") {
            const pct = optionalInt(raw.effectPercent, [1, economyProgress_1.EFFECT_LIMITS.maxPercent]);
            if (pct === undefined || pct === null)
                errors.effectPercent = `Work boost must be 1 to ${economyProgress_1.EFFECT_LIMITS.maxPercent} percent.`;
            else
                effectPercent = pct;
        }
    }
    if (Object.keys(errors).length)
        return { ok: false, errors };
    return {
        ok: true,
        value: {
            name, description, price: price, roleId, stock, perUserLimit: perUserLimit ?? null, roleDurationHours: roleDurationHours ?? null, useToGrant,
            effect, effectHours, effectPercent,
        },
    };
}
/** Blank → null, a valid whole number → it, anything else → undefined (an error). */
function optionalInt(value, range) {
    if (value === undefined || value === null || value === "")
        return null;
    return (0, economyConfig_1.intIn)(value, range) ?? undefined;
}
/** Lower-cased name used to keep item names unique in a server. */
function itemNameKey(name) {
    return name.normalize("NFKC").toLowerCase().replace(/\s+/g, " ").trim();
}
/**
 * Permissions a shop role must never carry: anything that moderates members,
 * changes the server, or pings everyone. Selling one would let coins buy
 * staff powers (and Administrator bypasses every other check).
 */
exports.DANGEROUS_ROLE_PERMISSIONS = [
    [1n << 3n, "Administrator"],
    [1n << 1n, "Kick Members"],
    [1n << 2n, "Ban Members"],
    [1n << 4n, "Manage Channels"],
    [1n << 5n, "Manage Server"],
    [1n << 7n, "View Audit Log"],
    [1n << 13n, "Manage Messages"],
    [1n << 17n, "Mention Everyone"],
    [1n << 22n, "Mute Members"],
    [1n << 23n, "Deafen Members"],
    [1n << 24n, "Move Members"],
    [1n << 27n, "Manage Nicknames"],
    [1n << 28n, "Manage Roles"],
    [1n << 29n, "Manage Webhooks"],
    [1n << 30n, "Manage Expressions"],
    [1n << 33n, "Manage Events"],
    [1n << 34n, "Manage Threads"],
    [1n << 40n, "Timeout Members"],
];
/** Names of the dangerous permissions in a role's permission bits (empty when it is safe to sell). */
function dangerousPermissionNames(bits) {
    return exports.DANGEROUS_ROLE_PERMISSIONS.filter(([bit]) => (bits & bit) === bit).map(([, name]) => name);
}
/**
 * Whether a role may be sold in the shop. Aegis must be able to hand it out
 * (below Aegis's highest role, not managed, not @everyone, no staff permissions) and the staff
 * member adding it must outrank it (server owner exempt), the same rule as
 * role panels.
 */
function roleItemRefusal(role, ctx) {
    if (role.id === ctx.guildId)
        return "@everyone can't be sold.";
    if (role.managed)
        return "That role is managed by an integration (a bot or booster role), so it can't be handed out.";
    const risky = dangerousPermissionNames(role.permissions ?? 0n);
    if (risky.length)
        return `That role has staff permissions (${risky.slice(0, 3).join(", ")}${risky.length > 3 ? ", …" : ""}), so it can't be sold. Shop roles must be cosmetic or access roles.`;
    if (role.position >= ctx.botTopPosition)
        return "That role is at or above Aegis's highest role, so Aegis can't hand it out. Move Aegis's role above it first.";
    if (!ctx.actorIsOwner && (ctx.actorTopPosition === null || role.position >= ctx.actorTopPosition))
        return "That role is equal to or above your highest role, so you can't sell it.";
    return null;
}
