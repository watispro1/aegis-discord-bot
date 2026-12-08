/**
 * Shared embed styling so every command looks the same: brand colours,
 * a consistent "Thalor · …" footer, and actionable error text.
 */
export const COLORS = {
  brand: 0x5865f2, ok: 0x57f287, warn: 0xfee75c, danger: 0xed4245, muted: 0x99aab5,
  /** Kicks and softbans: firmer than a timeout, short of a ban. */
  caution: 0xe67e22,
  /** A revoked case or warning. */
  revoked: 0x95a5a6,
  info: 0x3498db,
} as const;

/**
 * One colour per moderation action, shared by command confirmations, DMs,
 * mod-log entries and /case, so the same action always looks the same.
 */
export function actionColor(action: string, revoked = false): number {
  if (revoked) return COLORS.revoked;
  switch (action.toLowerCase()) {
    case "ban": case "massban": return COLORS.danger;
    case "kick": case "softban": return COLORS.caution;
    case "timeout": case "warn": return COLORS.warn;
    case "unban": case "untimeout": case "removetimeout": case "unlock": case "clearwarnings": return COLORS.ok;
    default: return COLORS.info;
  }
}

/** Footer for a moderation result: "Thalor · Case 65a1…" so staff can paste the ID into /case. */
export function caseFooter(caseId?: string | null, label = "Case"): { text: string } {
  return footer(caseId ? `${label} ${caseId}` : null);
}

/** Footer for a confirm/cancel prompt that times out. */
export function confirmFooter(seconds = 30): { text: string } {
  return footer(`This confirmation expires in ${seconds} seconds`);
}

/** Footer for a DM telling a member about an action taken in a server. */
export function noticeFooter(text = "If you think this was a mistake, contact the server's staff"): { text: string } {
  return footer(text);
}

/** Footer in the house style: "Thalor · <text>". Text is capped to Discord's 2048. */
export function footer(text?: string | null): { text: string } {
  const t = (text ?? "").trim();
  return { text: (t ? `Thalor · ${t}` : "Thalor").slice(0, 2048) };
}

/** Human names for the permissions commands most often lack. */
const PERMISSION_NAMES: Record<string, string> = {
  ManageGuild: "Manage Server", ModerateMembers: "Timeout Members", KickMembers: "Kick Members", BanMembers: "Ban Members",
  ManageMessages: "Manage Messages", ManageChannels: "Manage Channels", ManageRoles: "Manage Roles", ManageThreads: "Manage Threads",
  SendMessages: "Send Messages", EmbedLinks: "Embed Links", ViewChannel: "View Channel", ReadMessageHistory: "Read Message History",
  CreatePrivateThreads: "Create Private Threads", SendMessagesInThreads: "Send Messages in Threads", AddReactions: "Add Reactions",
  ManageNicknames: "Manage Nicknames", Administrator: "Administrator",
};

export function permissionName(flag: string): string {
  return PERMISSION_NAMES[flag] ?? flag.replace(/([a-z])([A-Z])/g, "$1 $2");
}

/** "You need Manage Server. Ask an admin…" / "Thalor needs …" with where to fix it. */
export function missingPermissionHint(who: "you" | "bot", flags: readonly string[], where = "this channel"): string {
  const names = flags.map(permissionName).map(n => `**${n}**`).join(", ");
  return who === "you"
    ? `❌ You need ${names} to use this. An admin can grant it in Server Settings → Roles.`
    : `❌ Thalor needs ${names} in ${where}. Fix it in the channel's settings → Permissions → Thalor (or Thalor's role in Server Settings → Roles).`;
}
