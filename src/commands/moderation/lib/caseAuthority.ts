/**
 * Who may change or remove a moderation case: the moderator who wrote it,
 * someone whose highest role is above that moderator's, the server owner, or
 * anyone with Manage Server. Stops a junior moderator rewriting or removing a
 * senior moderator's record.
 */
import { PermissionFlagsBits, type Guild } from "discord.js";
import { memberTopRolePosition } from "../../../permissions/hierarchy";

export interface CaseAuthorityInput {
  actorId: string;
  moderatorId: string;
  ownerId: string;
  actorHasManageGuild: boolean;
  /** The actor's highest role position, or null when they could not be fetched. */
  actorTop: number | null;
  /** The case author's highest role position, or null when they left the server. */
  moderatorTop: number | null;
}

/** Whether the actor may edit or delete a case written by `moderatorId`. Pure. */
export function canManageCase(input: CaseAuthorityInput): boolean {
  if (input.actorHasManageGuild) return true;
  if (input.actorId === input.moderatorId) return true;
  if (input.actorId === input.ownerId) return true;
  if (input.moderatorId === input.ownerId) return false;
  if (input.actorTop === null) return false;
  // A moderator who left has no roles any more, so anyone with a role outranks them.
  return input.actorTop > (input.moderatorTop ?? 0);
}

/** The refusal shown when `canManageCase` says no, or null when the actor may go ahead. */
export async function caseAuthorityRefusal(
  guild: Guild,
  actor: { id: string; permissions: { has(bit: bigint): boolean } | null },
  moderatorId: string,
  verb: "edit" | "delete",
): Promise<string | null> {
  const actorHasManageGuild = actor.permissions?.has(PermissionFlagsBits.ManageGuild) ?? false;
  if (actorHasManageGuild || actor.id === moderatorId || actor.id === guild.ownerId) return null;
  const [actorTop, moderatorTop] = await Promise.all([
    memberTopRolePosition(guild, actor.id),
    memberTopRolePosition(guild, moderatorId),
  ]);
  const ok = canManageCase({ actorId: actor.id, moderatorId, ownerId: guild.ownerId, actorHasManageGuild, actorTop, moderatorTop });
  return ok
    ? null
    : `❌ You can't ${verb} this case: <@${moderatorId}> wrote it and their highest role is equal to or above yours. Ask them, someone above them, or a member with \`Manage Server\`.`;
}
