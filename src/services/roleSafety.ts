/**
 * Roles Thalor hands out to anyone who clicks or joins (role panels, the
 * verified role, the welcome auto-role) must never carry staff permissions:
 * otherwise a click or a join would grant Administrator, Ban Members and the
 * like. The same list the economy shop uses.
 */
import { dangerousPermissionNames } from "./economyLogic";

/** A role's permissions as discord.js (bitfield) or the raw API (string) gives them. */
export type PermissionSource = { bitfield: bigint } | bigint | string | number | null | undefined;

/** Permission bits from a Role, an APIRole, or plain bits; 0n when unreadable. */
export function permissionBits(permissions: PermissionSource): bigint {
  if (permissions === null || permissions === undefined) return 0n;
  if (typeof permissions === "bigint") return permissions;
  if (typeof permissions === "object") return typeof permissions.bitfield === "bigint" ? permissions.bitfield : 0n;
  try {
    return BigInt(permissions);
  } catch {
    return 0n;
  }
}

/** Names of the staff permissions a role carries (empty when it is safe to hand out). */
export function dangerousRolePermissions(role: { permissions?: PermissionSource }): string[] {
  return dangerousPermissionNames(permissionBits(role.permissions));
}

/**
 * Why a role can't be handed out automatically, or null when it can. `use`
 * finishes the sentence, e.g. "on a role panel" or "as the welcome role".
 */
export function dangerousRoleProblem(role: { id: string; permissions?: PermissionSource }, use: string): string | null {
  const risky = dangerousRolePermissions(role);
  if (!risky.length) return null;
  const list = `${risky.slice(0, 3).join(", ")}${risky.length > 3 ? ", …" : ""}`;
  return `❌ <@&${role.id}> has staff permissions (${list}), so it can't be used ${use}. Anyone could get them without a moderator's say. Pick a role without staff permissions, or remove them from this role in Server Settings → Roles.`;
}
