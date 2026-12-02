"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isPremiumSku = isPremiumSku;
exports.applyDiscordEntitlement = applyDiscordEntitlement;
exports.removeDiscordEntitlement = removeDiscordEntitlement;
exports.syncDiscordEntitlements = syncDiscordEntitlements;
exports.registerDiscordEntitlementEvents = registerDiscordEntitlementEvents;
/**
 * Discord In-App Subscriptions (SKU) Entitlement processing and synchronization.
 *
 * Handles Discord's native Entitlement lifecycle events:
 *   - Events.EntitlementCreate: member subscribes via Discord in-app modal
 *   - Events.EntitlementUpdate: renewal or subscription state change
 *   - Events.EntitlementDelete: subscription canceled or revoked
 *
 * Persists entitlements into the unified PremiumEntitlement collection and clears
 * the premium cache so perks activate immediately.
 */
const discord_js_1 = require("discord.js");
const logger_1 = require("../utils/logger");
const discordSku_1 = require("../config/discordSku");
const premium_1 = require("./premium");
/**
 * Whether an entitlement is for the Premium SKU. DISCORD_PREMIUM_SKU_ID is
 * required: without it no SKU grants Premium, and an entitlement to any other
 * SKU of the app never does.
 */
function isPremiumSku(skuId, configuredId = (0, discordSku_1.discordSkuId)()) {
    if (!configuredId)
        return false;
    return skuId === configuredId;
}
/** Convert and apply a Discord Entitlement to the Premium store. */
async function applyDiscordEntitlement(entitlement, s = (0, premium_1.premiumStore)(), now = new Date()) {
    const guildId = entitlement.guildId;
    if (!guildId || !/^\d{17,20}$/.test(guildId)) {
        logger_1.logger.debug(`Discord Entitlement ${entitlement.id} has no valid guildId (user subscription or unlinked); skipping guild premium.`);
        return null;
    }
    const sku = (0, discordSku_1.discordSkuId)();
    if (!isPremiumSku(entitlement.skuId, sku)) {
        logger_1.logger.debug(sku
            ? `Discord Entitlement ${entitlement.id} SKU ${entitlement.skuId} does not match configured ${sku}; skipping.`
            : `Discord Entitlement ${entitlement.id} ignored: DISCORD_PREMIUM_SKU_ID is not set, so no SKU grants Premium.`);
        return null;
    }
    const isExpired = Boolean(entitlement.endsAt && entitlement.endsAt.getTime() < now.getTime());
    const status = entitlement.deleted || isExpired ? "canceled" : "active";
    const subId = `discord_${entitlement.id}`;
    const existing = await s.bySubscription(subId).catch(() => null);
    const record = {
        guildId,
        userId: entitlement.userId ?? existing?.userId ?? null,
        subscriptionId: subId,
        customerId: entitlement.userId ? `discord_${entitlement.userId}` : existing?.customerId ?? null,
        status,
        currentPeriodEnd: entitlement.endsAt ?? null,
        pastDueSince: null,
        cancelAt: null,
        lastEventAt: now,
        createdAt: entitlement.startsAt ?? existing?.createdAt ?? now,
        updatedAt: now,
    };
    await s.save(record);
    (0, premium_1.clearPremiumCache)(guildId);
    logger_1.logger.info(`Discord Entitlement ${status}: guild ${guildId}, user ${entitlement.userId}, entitlement ${entitlement.id}`);
    return record;
}
/** Handle deletion or cancellation of a Discord Entitlement. */
async function removeDiscordEntitlement(entitlement, s = (0, premium_1.premiumStore)(), now = new Date()) {
    const guildId = entitlement.guildId;
    if (!guildId)
        return null;
    const subId = `discord_${entitlement.id}`;
    const existing = await s.bySubscription(subId).catch(() => null);
    if (!existing)
        return null;
    const updated = {
        ...existing,
        status: "canceled",
        currentPeriodEnd: null,
        lastEventAt: now,
        updatedAt: now,
    };
    await s.save(updated);
    (0, premium_1.clearPremiumCache)(guildId);
    logger_1.logger.info(`Discord Entitlement removed: guild ${guildId}, entitlement ${entitlement.id}`);
    return updated;
}
/**
 * Sync active Discord Entitlements from Discord REST API on startup. Ended
 * and deleted ones are left out, so a record the owner deleted after the
 * subscription ended is not written back.
 */
async function syncDiscordEntitlements(client, s = (0, premium_1.premiumStore)()) {
    const sku = (0, discordSku_1.discordSkuId)();
    if (!sku || !client.application)
        return 0;
    try {
        const entitlements = await client.application.entitlements.fetch({ skus: [sku], excludeEnded: true, excludeDeleted: true });
        let count = 0;
        const now = new Date();
        for (const ent of entitlements.values()) {
            if (ent.guildId) {
                await applyDiscordEntitlement(ent, s, now);
                count++;
            }
        }
        if (count > 0) {
            logger_1.logger.info(`Discord Entitlements sync: ${count} active entitlement(s) synchronized.`);
        }
        return count;
    }
    catch (err) {
        logger_1.logger.warn("Discord Entitlements sync failed (non-fatal):", err);
        return 0;
    }
}
/** Register Discord Entitlement lifecycle events with the client. */
function registerDiscordEntitlementEvents(client, s = (0, premium_1.premiumStore)()) {
    client.on(discord_js_1.Events.EntitlementCreate, async (entitlement) => {
        if (!entitlement)
            return;
        try {
            await applyDiscordEntitlement(entitlement, s);
        }
        catch (err) {
            logger_1.logger.error(`Error handling EntitlementCreate for ${entitlement.id}:`, err);
        }
    });
    client.on(discord_js_1.Events.EntitlementUpdate, async (entitlement) => {
        if (!entitlement)
            return;
        try {
            await applyDiscordEntitlement(entitlement, s);
        }
        catch (err) {
            logger_1.logger.error(`Error handling EntitlementUpdate for ${entitlement.id}:`, err);
        }
    });
    client.on(discord_js_1.Events.EntitlementDelete, async (entitlement) => {
        if (!entitlement)
            return;
        try {
            await removeDiscordEntitlement(entitlement, s);
        }
        catch (err) {
            logger_1.logger.error(`Error handling EntitlementDelete for ${entitlement.id}:`, err);
        }
    });
}
