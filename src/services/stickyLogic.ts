/**
 * Sticky messages: the pure rules, kept apart from Discord and the database so
 * they are unit-tested directly (tests/newFeatures.test.ts).
 *
 * A sticky message is re-posted at the bottom of its channel a few seconds
 * after other members post, and the previous copy is deleted, so it stays the
 * last thing in the channel without a re-post per message.
 */
import { COLORS } from "../utils/embedStyle";

/** Longest sticky text (a little under Discord's 2,000 so the plain-text header fits). */
export const STICKY_MAX_LENGTH = 1800;
/** Wait this long after the first new message before re-posting, so a burst gets one re-post. */
export const STICKY_DELAY_MS = 8_000;
/** And never re-post more often than this in one channel. */
export const STICKY_MIN_INTERVAL_MS = 15_000;
/** Header on the plain-text form so members can tell it apart from a normal message. */
export const STICKY_HEADER = "📌 **Sticky message**";

export type StickyTextResult = { ok: true; text: string } | { ok: false; error: string };

/**
 * Cleans what staff typed: `\n` becomes a line break (slash options are one
 * line), surrounding space is trimmed, and empty or over-long text is refused.
 */
export function normalizeStickyText(raw: string): StickyTextResult {
  const text = raw.replace(/\\n/g, "\n").replace(/\r\n?/g, "\n").trim();
  if (!text) return { ok: false, error: "❌ The sticky message can't be empty." };
  if (text.length > STICKY_MAX_LENGTH) {
    return {
      ok: false,
      error: `❌ Keep the sticky message under ${STICKY_MAX_LENGTH.toLocaleString("en-US")} characters (it has ${text.length.toLocaleString("en-US")}).`,
    };
  }
  return { ok: true, text };
}

/** The message body Thalor sends: an embed card, or plain text under a header. */
export function stickyPayload(
  text: string,
  embed: boolean,
): {
  content?: string;
  embeds?: { description: string; color: number; footer: { text: string } }[];
} {
  if (embed)
    return {
      embeds: [{ description: text, color: COLORS.brand, footer: { text: "📌 Sticky message" } }],
    };
  return { content: `${STICKY_HEADER}\n${text}`.slice(0, 2000) };
}

/**
 * When the next re-post may run, given when the last one ran. The first new
 * message waits STICKY_DELAY_MS; a channel that was re-posted moments ago
 * waits until STICKY_MIN_INTERVAL_MS has passed since then.
 */
export function nextRepostDelay(now: number, lastRepostAt: number | null): number {
  const sinceLast = lastRepostAt === null ? Infinity : now - lastRepostAt;
  return Math.max(STICKY_DELAY_MS, STICKY_MIN_INTERVAL_MS - sinceLast);
}

/**
 * Whether a new message should bring the sticky back down. Thalor's own posts
 * never do (that would loop), and neither do messages in channels without one.
 */
export function shouldBump(input: {
  hasSticky: boolean;
  authorId: string;
  botUserId: string | null;
  system: boolean;
}): boolean {
  if (!input.hasSticky || input.system) return false;
  return input.authorId !== input.botUserId;
}

/** One line for /sticky list. */
export function stickyListLine(row: {
  channelId: string;
  content: string;
  embed: boolean;
}): string {
  const flat = row.content.replace(/\s+/g, " ").trim();
  const preview = flat.length > 80 ? `${flat.slice(0, 79)}…` : flat;
  return `<#${row.channelId}> · ${row.embed ? "card" : "text"} · ${preview}`;
}
