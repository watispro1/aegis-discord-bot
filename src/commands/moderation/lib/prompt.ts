/**
 * Shared bits for the moderation confirmation prompts (/ban, /kick,
 * /timeout, /softban, /lock server). Replaces `fetchReply: true`, which
 * discord.js 14 deprecates, with `withResponse`.
 */
import {
  MessageFlags,
  type ChatInputCommandInteraction,
  type InteractionReplyOptions,
  type Message,
} from "discord.js";

type PromptPayload = Omit<InteractionReplyOptions, "flags" | "withResponse" | "fetchReply">;

/** The parts of a chat-input interaction the prompt helpers touch (structural for tests). */
export interface PromptInteraction {
  deferred: boolean;
  replied: boolean;
  deferReply(options: { flags: number }): Promise<unknown>;
  reply(options: Record<string, unknown>): Promise<unknown>;
  editReply(options: Record<string, unknown>): Promise<unknown>;
}

/** True when a value is a sent message a component collector can listen on. */
export function isPromptMessage(value: unknown): value is Message {
  return !!value && typeof (value as { createMessageComponentCollector?: unknown }).createMessageComponentCollector === "function";
}

/** Interactions this module deferred ephemerally, so editing their reply stays private. */
const privatelyDeferred = new WeakSet<object>();

/**
 * Acknowledge the command privately straight away, so the slow-command guard
 * never posts a public "thinking" placeholder for a moderation prompt.
 */
export async function deferEphemeral(interaction: PromptInteraction): Promise<void> {
  if (interaction.deferred || interaction.replied) return;
  await interaction.deferReply({ flags: MessageFlags.Ephemeral });
  privatelyDeferred.add(interaction);
}

/**
 * Answer privately: edit our own ephemeral deferral, otherwise reply
 * ephemerally. A public deferral (the slow guard's) is never edited; reply()
 * goes through the guard, which removes the placeholder and follows up privately.
 */
export async function replyPrivate(interaction: PromptInteraction, payload: PromptPayload): Promise<void> {
  if (privatelyDeferred.has(interaction)) await interaction.editReply({ ...payload });
  else await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
}

/**
 * Reply ephemerally and return the reply message so a collector can listen on it.
 *
 * Works whether the command deferred first (the prompt edits the deferred reply),
 * replied normally (Discord returns an interaction callback response), or was
 * caught by the slow-command guard, whose reply() turns into a followUp() that
 * resolves to the Message itself.
 */
export async function replyEphemeralPrompt(
  interaction: ChatInputCommandInteraction | PromptInteraction,
  payload: PromptPayload,
): Promise<Message> {
  const target = interaction as PromptInteraction;
  const response = privatelyDeferred.has(target)
    ? await target.editReply({ ...payload })
    : await target.reply({ ...payload, flags: MessageFlags.Ephemeral, withResponse: true });
  if (isPromptMessage(response)) return response;
  const message = (response as { resource?: { message?: Message | null } } | null)?.resource?.message;
  if (!message) throw new Error("Discord returned no message for the confirmation prompt");
  return message;
}

/**
 * Whether a quick "timeout for N minutes" would cut short a longer timeout
 * the member already has. Pure.
 */
export function wouldShortenTimeout(currentUntil: Date | null | undefined, addMs: number, nowMs = Date.now()): boolean {
  if (!currentUntil) return false;
  return currentUntil.getTime() > nowMs + addMs;
}

/** A temporary ban's reason starts with "[temp:ref] 7 days: …"; show moderators the reason without the marker. */
export function stripTempBanMarker(reason: string | null | undefined): string {
  return String(reason ?? "").replace(/^\[temp:[0-9a-f]+\]\s*/i, "");
}
