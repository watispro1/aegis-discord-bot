/**
 * Star counts for the starboard, read from Discord instead of the reaction cache.
 *
 * The client keeps no reactions in its cache (ReactionManager: 0 in
 * bot/cacheOptions.ts), so `message.reactions.cache` is empty for every
 * message. The count comes from the message as Discord returns it
 * (GET /channels/:id/messages/:id carries a `reactions` array), and whether
 * the author starred their own message from the reaction's user list, as
 * `reaction.users.fetch()` did before (first 100 users).
 */
import { Routes } from "discord.js";

/** One entry of a raw message's `reactions` array (only the fields used here). */
export interface RawReaction {
  count: number;
  emoji: { id: string | null; name: string | null; animated?: boolean };
}

/** The REST client's `get`, kept structural so tests can pass a fake. */
export interface RestGetter {
  get(route: `/${string}`, options?: { query?: URLSearchParams }): Promise<unknown>;
}

export interface StarTally {
  /** Raw reaction count, including the author's own star. */
  count: number;
  /** Whether the author is among the reactors (false when not checked). */
  authorReacted: boolean;
}

/** How a raw emoji prints in a message: `<:name:id>`, `<a:name:id>` or the unicode character. */
export function rawEmojiString(emoji: RawReaction["emoji"]): string {
  if (!emoji.id) return emoji.name ?? "";
  return `<${emoji.animated ? "a" : ""}:${emoji.name ?? "_"}:${emoji.id}>`;
}

/** The emoji as the reactions route wants it: `name:id` for custom emoji, URL-encoded unicode otherwise (discord.js Emoji#identifier). */
export function emojiRouteIdentifier(emoji: RawReaction["emoji"]): string {
  if (emoji.id) return `${emoji.animated ? "a:" : ""}${emoji.name ?? "_"}:${emoji.id}`;
  return encodeURIComponent(emoji.name ?? "");
}

/** The reaction matching the configured star emoji, by name or by its printed form (same rule as starEmojiMatches). */
export function findStarReaction(reactions: readonly RawReaction[] | undefined, configured: string): RawReaction | null {
  for (const r of reactions ?? []) {
    const printed = rawEmojiString(r.emoji);
    if ((r.emoji.name ?? printed) === configured || printed === configured) return r;
  }
  return null;
}

/**
 * Reads the star count (and, unless self-starring is allowed, whether the
 * author starred) from Discord. Throws when the message can't be read; the
 * caller decides what that means.
 */
export async function fetchStarTally(
  rest: RestGetter,
  channelId: string,
  messageId: string,
  authorId: string,
  configuredEmoji: string,
  checkAuthor: boolean,
): Promise<StarTally> {
  const raw = (await rest.get(Routes.channelMessage(channelId, messageId))) as { reactions?: RawReaction[] } | null;
  const reaction = findStarReaction(raw?.reactions, configuredEmoji);
  if (!reaction) return { count: 0, authorReacted: false };
  let authorReacted = false;
  if (checkAuthor && reaction.count > 0) {
    const users = (await rest
      .get(Routes.channelMessageReaction(channelId, messageId, emojiRouteIdentifier(reaction.emoji)), { query: new URLSearchParams({ limit: "100" }) })
      .catch(() => null)) as Array<{ id: string }> | null;
    authorReacted = Array.isArray(users) && users.some((u) => u.id === authorId);
  }
  return { count: reaction.count, authorReacted };
}
