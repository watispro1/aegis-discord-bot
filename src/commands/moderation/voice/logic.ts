/**
 * Pure rules behind /voice (4.10.0): which Discord permission each action
 * needs, whether an action on one member can happen, and which members a
 * /voice moveall moves. No Discord calls here; unit-tested.
 */
import { PermissionFlagsBits } from "discord.js";
import { outranks } from "../../../permissions/hierarchy";

export const VOICE_ACTIONS = [
  "disconnect",
  "move",
  "mute",
  "unmute",
  "deafen",
  "undeafen",
] as const;
export type VoiceAction = (typeof VOICE_ACTIONS)[number];

/** Most members one /voice moveall moves; Discord rate-limits member edits, so a huge channel is done in parts. */
export const MOVE_ALL_MAX = 50;

/** The Discord permission a moderator and Thalor both need for each subcommand. */
export function voicePermission(action: VoiceAction | "moveall"): { flag: bigint; label: string } {
  switch (action) {
    case "mute":
    case "unmute":
      return { flag: PermissionFlagsBits.MuteMembers, label: "Mute Members" };
    case "deafen":
    case "undeafen":
      return { flag: PermissionFlagsBits.DeafenMembers, label: "Deafen Members" };
    default:
      return { flag: PermissionFlagsBits.MoveMembers, label: "Move Members" };
  }
}

export interface VoiceTarget {
  id: string;
  /** The voice channel the member is in, or null when not connected. */
  channelId: string | null;
  serverMute: boolean;
  serverDeaf: boolean;
}

export interface VoicePlanInput {
  action: VoiceAction;
  target: VoiceTarget;
  moderatorId: string;
  /** For move: the destination channel. */
  destinationId?: string | null;
}

export type VoicePlan = { ok: true } | { ok: false; kind: "error" | "noop"; message: string };

/**
 * Whether the action can run on this member. "noop" means nothing would
 * change (already muted, already in that channel); "error" means it can't.
 * Role hierarchy is checked separately (it needs Discord).
 */
export function voicePlan(input: VoicePlanInput): VoicePlan {
  const { action, target } = input;
  if (
    target.id === input.moderatorId &&
    (action === "disconnect" || action === "mute" || action === "deafen")
  ) {
    return { ok: false, kind: "error", message: "You can't use that on yourself." };
  }
  if (!target.channelId) {
    // Discord only applies server mute/deafen and moves to members who are connected.
    return { ok: false, kind: "error", message: "That member isn't in a voice channel right now." };
  }
  switch (action) {
    case "move":
      if (!input.destinationId)
        return { ok: false, kind: "error", message: "Pick a voice channel to move them to." };
      if (input.destinationId === target.channelId)
        return { ok: false, kind: "noop", message: "They are already in that channel." };
      return { ok: true };
    case "mute":
      return target.serverMute
        ? { ok: false, kind: "noop", message: "They are already server-muted." }
        : { ok: true };
    case "unmute":
      return target.serverMute
        ? { ok: true }
        : { ok: false, kind: "noop", message: "They aren't server-muted." };
    case "deafen":
      return target.serverDeaf
        ? { ok: false, kind: "noop", message: "They are already server-deafened." }
        : { ok: true };
    case "undeafen":
      return target.serverDeaf
        ? { ok: true }
        : { ok: false, kind: "noop", message: "They aren't server-deafened." };
    default:
      return { ok: true };
  }
}

/** Past-tense wording for replies and the mod log. */
export function voiceActionVerb(action: VoiceAction): string {
  switch (action) {
    case "disconnect":
      return "Disconnected";
    case "move":
      return "Moved";
    case "mute":
      return "Server-muted";
    case "unmute":
      return "Unmuted";
    case "deafen":
      return "Server-deafened";
    case "undeafen":
      return "Undeafened";
  }
}

export interface MoveAllMember {
  id: string;
  isBot: boolean;
  topRolePosition: number;
}

export interface MoveAllInput {
  members: readonly MoveAllMember[];
  ownerId: string;
  moderatorId: string;
  moderatorTopPosition: number;
  /** Leave bots (music bots) where they are; default true. */
  skipBots?: boolean;
  max?: number;
}

export interface MoveAllPlan {
  move: string[];
  /** Members the moderator doesn't outrank: moving staff around is for their seniors. */
  outranked: string[];
  bots: string[];
  /** Left behind because of MOVE_ALL_MAX. */
  overLimit: number;
}

/**
 * Who /voice moveall moves. The moderator moves themselves along if they are
 * in the channel; anyone whose top role is equal or higher stays put.
 */
export function moveAllPlan(input: MoveAllInput): MoveAllPlan {
  const max = input.max ?? MOVE_ALL_MAX;
  const skipBots = input.skipBots ?? true;
  const plan: MoveAllPlan = { move: [], outranked: [], bots: [], overLimit: 0 };
  for (const m of input.members) {
    if (skipBots && m.isBot) {
      plan.bots.push(m.id);
      continue;
    }
    const self = m.id === input.moderatorId;
    const allowed =
      self ||
      outranks({
        ownerId: input.ownerId,
        actorId: input.moderatorId,
        targetId: m.id,
        actorTopPosition: input.moderatorTopPosition,
        targetTopPosition: m.topRolePosition,
      });
    if (!allowed) {
      plan.outranked.push(m.id);
      continue;
    }
    if (plan.move.length >= max) {
      plan.overLimit++;
      continue;
    }
    plan.move.push(m.id);
  }
  return plan;
}

/** One line summing up a moveall, e.g. "Moved 12 members. Skipped 2 you don't outrank and 1 bot." */
export function moveAllSummary(
  moved: number,
  failed: number,
  plan: Pick<MoveAllPlan, "outranked" | "bots" | "overLimit">,
): string {
  const parts: string[] = [`Moved ${moved} member${moved === 1 ? "" : "s"}.`];
  const skipped: string[] = [];
  if (plan.outranked.length) skipped.push(`${plan.outranked.length} you don't outrank`);
  if (plan.bots.length) skipped.push(`${plan.bots.length} bot${plan.bots.length === 1 ? "" : "s"}`);
  if (skipped.length) parts.push(`Skipped ${skipped.join(" and ")}.`);
  if (failed)
    parts.push(
      `${failed} couldn't be moved (they may have left, or I lack access to that channel).`,
    );
  if (plan.overLimit)
    parts.push(
      `${plan.overLimit} more are still there: run it again to move the next ${MOVE_ALL_MAX}.`,
    );
  return parts.join(" ");
}
