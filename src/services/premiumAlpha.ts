/**
 * Hand-granted alpha access to Thalor Premium. Bot owners grant it to a server
 * that asked in the support server; it writes one entitlement row per server
 * (see alphaGrantEntitlement) and clears the cached isPremium answer so the
 * higher limits apply at once. Nothing is billed.
 */
import { alphaGrantEntitlement, alphaRevokedEntitlement, ALPHA_GRANT_PREFIX } from "../config/premiumAlpha";
import { clearPremiumCache, premiumStore } from "./premium";
import type { Entitlement } from "./premiumState";
import type { PremiumStore } from "./premiumStore";

const SNOWFLAKE = /^\d{17,20}$/;

export type AlphaGrantResult =
  | { ok: true; entitlement: Entitlement }
  | { ok: false; reason: "bad_guild" | "not_granted" };

export async function grantAlphaPremium(guildId: string, grantedBy: string, days: number, s: PremiumStore = premiumStore(), now = new Date()): Promise<AlphaGrantResult> {
  if (!SNOWFLAKE.test(guildId)) return { ok: false, reason: "bad_guild" };
  const existing = await s.bySubscription(`${ALPHA_GRANT_PREFIX}${guildId}`);
  const row = alphaGrantEntitlement(guildId, grantedBy, days, now, existing);
  await s.save(row);
  clearPremiumCache(guildId);
  return { ok: true, entitlement: row };
}

export async function revokeAlphaPremium(guildId: string, s: PremiumStore = premiumStore(), now = new Date()): Promise<AlphaGrantResult> {
  if (!SNOWFLAKE.test(guildId)) return { ok: false, reason: "bad_guild" };
  const existing = await s.bySubscription(`${ALPHA_GRANT_PREFIX}${guildId}`);
  if (!existing || existing.status === "canceled") return { ok: false, reason: "not_granted" };
  const row = alphaRevokedEntitlement(existing, now);
  await s.save(row);
  clearPremiumCache(guildId);
  return { ok: true, entitlement: row };
}
