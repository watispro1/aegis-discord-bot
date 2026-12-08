/**
 * Tells an admin exactly what to grant when Thalor lacks a permission: which
 * permission, and whether it is missing on Thalor's role (server-wide) or only
 * in this channel, where an override takes it away. Used by the command
 * executor before a command runs, by /diagnostics and by the dashboard.
 *
 * Channel overrides only matter for permissions that act inside a channel
 * (posting, embedding, reading history, deleting messages, threads). Banning,
 * kicking, timeouts, nicknames and roles are checked against the role alone,
 * so an unrelated "Manage Permissions" override in one channel never blocks
 * /temprole.
 */
import { PermissionFlagsBits, PermissionsBitField, type PermissionResolvable } from "discord.js";
import { permissionName } from "../utils/embedStyle";

/** Permissions a channel override can take away for what Thalor does in that channel. */
export const CHANNEL_SCOPED = new Set<string>([
  "ViewChannel", "SendMessages", "EmbedLinks", "AttachFiles", "ReadMessageHistory", "ManageMessages",
  "SendMessagesInThreads", "CreatePrivateThreads", "ManageThreads", "AddReactions",
]);

export interface PermissionGap {
  /** discord.js flag name, e.g. "ManageRoles". */
  flag: string;
  /** Name as Discord's settings show it, e.g. "Manage Roles". */
  name: string;
  /** "role": missing on Thalor's role. "channel": the role has it, this channel's overrides remove it. */
  scope: "role" | "channel";
}

type Bits = Pick<PermissionsBitField, "has">;

function flagNames(required: readonly PermissionResolvable[]): string[] {
  const out: string[] = [];
  for (const p of required) {
    try {
      for (const f of new PermissionsBitField(p).toArray()) if (!out.includes(f)) out.push(f);
    } catch {
      /* ignore unresolvable permissions */
    }
  }
  return out;
}

/**
 * What is missing, and where. `role` is Thalor's server-wide permissions,
 * `channel` its permissions in the channel the command runs in (Discord sends
 * them with every interaction). Either may be unknown (null).
 */
export function permissionGaps(required: readonly PermissionResolvable[], role: Bits | null, channel: Bits | null): PermissionGap[] {
  const gaps: PermissionGap[] = [];
  for (const flag of flagNames(required)) {
    const bit = (PermissionFlagsBits as Record<string, bigint>)[flag];
    // Administrator on the role covers everything, overrides included.
    if (role?.has(PermissionFlagsBits.Administrator)) continue;
    const onRole = role ? role.has(bit) : channel ? channel.has(bit) : false;
    if (channel && CHANNEL_SCOPED.has(flag)) {
      // In-channel work follows the channel's permissions: an override can grant
      // what the role lacks (common in locked-down servers) or take it away.
      if (!channel.has(bit)) gaps.push({ flag, name: permissionName(flag), scope: onRole ? "channel" : "role" });
    } else if (!onRole) {
      gaps.push({ flag, name: permissionName(flag), scope: "role" });
    }
  }
  return gaps;
}

export interface FixContext {
  /** Thalor's managed role name, shown in the steps ("Thalor" when unknown). */
  roleName?: string | null;
  /** Channel mention or name for channel-level gaps, e.g. "<#123>". */
  channel?: string | null;
  /** An invite link that re-approves every permission Thalor asks for. */
  inviteUrl?: string | null;
}

/**
 * Plain steps for the gaps, one bullet per place to change:
 *   Thalor needs these permissions to do that:
 *   • Give the **Thalor** role **Manage Roles** in Server Settings → Roles.
 *   • In <#1>, open Edit Channel → Permissions and allow **Embed Links** for Thalor (an override there denies it).
 * Empty string when nothing is missing.
 */
export function missingPermissionSteps(gaps: readonly PermissionGap[], ctx: FixContext = {}): string {
  if (!gaps.length) return "";
  const role = (ctx.roleName ?? "").trim() || "Thalor";
  const list = (names: string[]) => names.map(n => `**${n}**`).join(", ");
  const roleGaps = gaps.filter(g => g.scope === "role").map(g => g.name);
  const channelGaps = gaps.filter(g => g.scope === "channel").map(g => g.name);
  const lines = ["Thalor needs these permissions to do that:"];
  if (roleGaps.length) lines.push(`• Give the **${role}** role ${list(roleGaps)} in Server Settings → Roles.`);
  if (channelGaps.length) {
    const where = ctx.channel ? `In ${ctx.channel}` : "In this channel";
    lines.push(`• ${where}, open Edit Channel → Permissions and allow ${list(channelGaps)} for Thalor (an override there denies ${channelGaps.length === 1 ? "it" : "them"}).`);
  }
  if (roleGaps.length && ctx.inviteUrl) lines.push(`• Or open the invite again and approve it: ${ctx.inviteUrl}`);
  lines.push("Then run `/diagnostics` to check.");
  return lines.join("\n");
}
