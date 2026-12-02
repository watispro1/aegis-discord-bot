"use strict";
/**
 * Discord In-App Subscriptions (SKU) configuration.
 *
 * Aegis Premium is sold only through Discord's in-app subscriptions. The SKU
 * is created in the Discord Developer Portal -> Monetization -> SKUs and set
 * as DISCORD_PREMIUM_SKU_ID. Only an entitlement to that SKU grants Premium.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.discordSkuId = discordSkuId;
exports.isDiscordSkuConfigured = isDiscordSkuConfigured;
exports.discordApplicationId = discordApplicationId;
exports.discordStoreUrl = discordStoreUrl;
exports.discordPremiumOffer = discordPremiumOffer;
const SNOWFLAKE = /^\d{17,20}$/;
function clean(v) {
    return (v ?? "").trim();
}
/** The Discord Premium Subscription SKU ID, or null when not configured. */
function discordSkuId(env = process.env) {
    const id = clean(env.DISCORD_PREMIUM_SKU_ID);
    return SNOWFLAKE.test(id) ? id : null;
}
/** Whether Discord native SKU monetization is configured. */
function isDiscordSkuConfigured(env = process.env) {
    return discordSkuId(env) !== null;
}
/** The bot's application ID (DISCORD_APPLICATION_ID), or null when it is not a valid snowflake. */
function discordApplicationId(env = process.env) {
    const id = clean(env.DISCORD_APPLICATION_ID);
    return SNOWFLAKE.test(id) ? id : null;
}
/**
 * The app's store page in Discord's App Directory, deep-linked to the Premium
 * SKU when it is set: https://discord.com/application-directory/{APP_ID}/store/{SKU_ID}.
 * Null without a valid application ID.
 */
function discordStoreUrl(env = process.env) {
    const appId = discordApplicationId(env);
    if (!appId)
        return null;
    const sku = discordSkuId(env);
    return `https://discord.com/application-directory/${appId}/store${sku ? `/${sku}` : ""}`;
}
/**
 * The Discord offer when Premium can be bought (the SKU and the application ID
 * are both set), else null and every surface says "Coming soon on Discord".
 */
function discordPremiumOffer(env = process.env) {
    const skuId = discordSkuId(env);
    const storeUrl = discordStoreUrl(env);
    if (!skuId || !storeUrl)
        return null;
    return { storeUrl, skuId };
}
