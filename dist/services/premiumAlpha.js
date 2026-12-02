"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.grantAlphaPremium = grantAlphaPremium;
exports.revokeAlphaPremium = revokeAlphaPremium;
/**
 * Hand-granted alpha access to Aegis Premium. Bot owners grant it to a server
 * that asked in the support server; it writes one entitlement row per server
 * (see alphaGrantEntitlement) and clears the cached isPremium answer so the
 * higher limits apply at once. Nothing is billed.
 */
const premiumAlpha_1 = require("../config/premiumAlpha");
const premium_1 = require("./premium");
const SNOWFLAKE = /^\d{17,20}$/;
async function grantAlphaPremium(guildId, grantedBy, days, s = (0, premium_1.premiumStore)(), now = new Date()) {
    if (!SNOWFLAKE.test(guildId))
        return { ok: false, reason: "bad_guild" };
    const existing = await s.bySubscription(`${premiumAlpha_1.ALPHA_GRANT_PREFIX}${guildId}`);
    const row = (0, premiumAlpha_1.alphaGrantEntitlement)(guildId, grantedBy, days, now, existing);
    await s.save(row);
    (0, premium_1.clearPremiumCache)(guildId);
    return { ok: true, entitlement: row };
}
async function revokeAlphaPremium(guildId, s = (0, premium_1.premiumStore)(), now = new Date()) {
    if (!SNOWFLAKE.test(guildId))
        return { ok: false, reason: "bad_guild" };
    const existing = await s.bySubscription(`${premiumAlpha_1.ALPHA_GRANT_PREFIX}${guildId}`);
    if (!existing || existing.status === "canceled")
        return { ok: false, reason: "not_granted" };
    const row = (0, premiumAlpha_1.alphaRevokedEntitlement)(existing, now);
    await s.save(row);
    (0, premium_1.clearPremiumCache)(guildId);
    return { ok: true, entitlement: row };
}
