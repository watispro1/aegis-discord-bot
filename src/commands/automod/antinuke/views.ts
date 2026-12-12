/**
 * Pure helpers for /antinuke: settings edits and the text of its replies,
 * kept free of interactions so they can be unit tested.
 */
import { PermissionFlagsBits } from "discord.js";
import {
  ANTINUKE_LIMITS,
  NUKE_KIND_LABELS,
  normalizeAntiNuke,
  type AntiNukeAction,
  type AntiNukeSettings,
  type NukeKind,
} from "../../../services/antiNukeLogic";

export const ACTION_LABELS: Record<AntiNukeAction, string> = {
  strip: "Remove their dangerous roles",
  timeout: "Time them out",
};

export type WhitelistKind = "user" | "role";

export interface WhitelistChange {
  settings: AntiNukeSettings;
  /** False when nothing changed (already listed, not listed, or the list is full). */
  changed: boolean;
  message: string;
}

/** Adds or removes one user or role from the whitelist. */
export function editWhitelist(
  s: AntiNukeSettings,
  kind: WhitelistKind,
  id: string,
  add: boolean,
): WhitelistChange {
  const key = kind === "user" ? "whitelistUsers" : "whitelistRoles";
  const mention = kind === "user" ? `<@${id}>` : `<@&${id}>`;
  const list = s[key];
  if (add) {
    if (list.includes(id))
      return {
        settings: s,
        changed: false,
        message: `ℹ️ ${mention} is already on the anti-nuke whitelist.`,
      };
    if (list.length >= ANTINUKE_LIMITS.whitelist)
      return {
        settings: s,
        changed: false,
        message: `❌ The ${kind} whitelist is full (${ANTINUKE_LIMITS.whitelist}). Remove one first.`,
      };
    return {
      settings: normalizeAntiNuke({ ...s, [key]: [...list, id] }),
      changed: true,
      message: `✅ ${mention} is whitelisted: anti-nuke never acts on ${kind === "user" ? "them" : "members with this role"}.`,
    };
  }
  if (!list.includes(id))
    return {
      settings: s,
      changed: false,
      message: `ℹ️ ${mention} isn't on the anti-nuke whitelist.`,
    };
  return {
    settings: normalizeAntiNuke({ ...s, [key]: list.filter((x) => x !== id) }),
    changed: true,
    message: `✅ Removed ${mention} from the anti-nuke whitelist.`,
  };
}

/** Applies /antinuke limits and /antinuke action options; null options keep the current value. */
export function applyOptions(
  s: AntiNukeSettings,
  o: {
    threshold?: number | null;
    windowSeconds?: number | null;
    action?: string | null;
    timeoutMinutes?: number | null;
  },
): AntiNukeSettings {
  return normalizeAntiNuke({
    ...s,
    threshold: o.threshold ?? s.threshold,
    windowSeconds: o.windowSeconds ?? s.windowSeconds,
    action: o.action ?? s.action,
    timeoutMinutes: o.timeoutMinutes ?? s.timeoutMinutes,
  });
}

/** "3 within 10 seconds" */
export function limitLine(s: AntiNukeSettings): string {
  return `${s.threshold} destructive actions by one account within ${s.windowSeconds} seconds`;
}

/** "Remove their dangerous roles (falls back to a 60-minute timeout)" */
export function actionLine(s: AntiNukeSettings): string {
  return s.action === "timeout"
    ? `${ACTION_LABELS.timeout} for ${s.timeoutMinutes} minute(s) (falls back to removing roles)`
    : `${ACTION_LABELS.strip} (falls back to a ${s.timeoutMinutes}-minute timeout)`;
}

/** Mentions of the whitelist, or a dash. */
export function whitelistLine(s: AntiNukeSettings): string {
  const parts = [
    ...s.whitelistUsers.map((id) => `<@${id}>`),
    ...s.whitelistRoles.map((id) => `<@&${id}>`),
  ];
  return parts.length
    ? parts.join(", ").slice(0, 1024)
    : "Nobody (the owner and Thalor are always exempt)";
}

export const WATCHED_LINE = (Object.keys(NUKE_KIND_LABELS) as NukeKind[])
  .map((k) => NUKE_KIND_LABELS[k])
  .join(", ");

/** What Thalor is missing for anti-nuke to work, by name. */
export function missingForAntiNuke(
  perms: { has(flag: bigint): boolean } | null | undefined,
): string[] {
  const out: string[] = [];
  if (!perms?.has(PermissionFlagsBits.ViewAuditLog)) out.push("View Audit Log");
  if (!perms?.has(PermissionFlagsBits.ManageRoles)) out.push("Manage Roles");
  if (!perms?.has(PermissionFlagsBits.ModerateMembers)) out.push("Moderate Members");
  return out;
}

/** A warning line naming missing permissions, or an empty string. */
export function permissionWarning(missing: string[]): string {
  if (!missing.length) return "";
  const audit = missing.includes("View Audit Log")
    ? " Without View Audit Log, Discord sends Thalor nothing to count, so anti-nuke cannot trigger."
    : "";
  return `\n⚠️ Thalor is missing **${missing.join("**, **")}**.${audit}`;
}

/** The reply to /antinuke enable. */
export function enabledText(s: AntiNukeSettings, missing: string[]): string {
  return (
    `🛡️ Anti-nuke is on. When one account makes **${limitLine(s)}** (${WATCHED_LINE}), Thalor will: **${actionLine(s)}**, and alert the log channel (or DM the owner when there is none).\n` +
    `The server owner, Thalor and whitelisted members and roles are never acted on. Whitelist other bots that delete or ban in bulk with \`/antinuke whitelist add\`. Move Thalor's role above the staff roles it should be able to remove.` +
    permissionWarning(missing)
  );
}

/** One line for the mod log when an administrator changes anti-nuke. */
export function changeLogLine(userId: string, what: string): string {
  return `<@${userId}> ${what}`;
}
