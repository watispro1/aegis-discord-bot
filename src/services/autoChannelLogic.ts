/**
 * Auto-thread and auto-publish channels: the pure rules (thread names, who
 * counts, the crosspost rate limit), unit-tested in tests/newFeatures.test.ts.
 */

/** Rows (channels) one server may configure; each row can do threads, publishing or both. */
export const AUTO_CHANNEL_MAX = 15;
/** Discord allows 10 crossposts per channel per hour; Thalor stays inside that. */
export const PUBLISH_PER_HOUR = 10;
const HOUR_MS = 3_600_000;

export const DEFAULT_THREAD_NAME = "{content}";
export const ARCHIVE_CHOICES = [
  { name: "1 hour", value: 60 },
  { name: "1 day", value: 1440 },
  { name: "3 days", value: 4320 },
  { name: "1 week", value: 10080 },
] as const;
const ARCHIVE_VALUES: ReadonlySet<number> = new Set(ARCHIVE_CHOICES.map((c) => c.value));

/** A valid auto-archive duration (Discord accepts only these four). */
export function archiveMinutes(value: number | null | undefined): 60 | 1440 | 4320 | 10080 {
  return (typeof value === "number" && ARCHIVE_VALUES.has(value) ? value : 1440) as
    60 | 1440 | 4320 | 10080;
}

/** Message text made safe for a thread title: no mentions, markdown, links or line breaks. */
export function plainSnippet(content: string, max = 60): string {
  const flat = content
    .replace(/<a?:(\w+):\d+>/g, "$1")
    .replace(/<(@[!&]?|#)\d+>/g, "")
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[`*_~|>#]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return flat.length > max ? `${flat.slice(0, max - 1).trimEnd()}…` : flat;
}

/**
 * The thread name for a message from a template. {user} is the poster's
 * display name, {content} the start of the message and {date} today's date
 * (YYYY-MM-DD, UTC). Empty results fall back to "<user>'s thread". Discord
 * caps thread names at 100 characters.
 */
export function threadName(
  template: string | null | undefined,
  input: { userName: string; content: string; now: number },
): string {
  const tpl = (template ?? "").trim() || DEFAULT_THREAD_NAME;
  const user = plainSnippet(input.userName, 32) || "member";
  const date = new Date(input.now).toISOString().slice(0, 10);
  const name = tpl
    .replace(/\{user\}/gi, user)
    .replace(/\{content\}/gi, plainSnippet(input.content))
    .replace(/\{date\}/gi, date)
    .replace(/\s+/g, " ")
    .trim();
  return (name || `${user}'s thread`).slice(0, 100);
}

/** Checks a template staff typed; null when fine. */
export function threadTemplateProblem(template: string): string | null {
  const t = template.trim();
  if (!t) return null;
  if (t.length > 100) return "❌ Keep the thread name under 100 characters.";
  if (/[\n\r]/.test(t)) return "❌ The thread name must be one line.";
  return null;
}

export interface AutoMessage {
  authorId: string;
  authorIsBot: boolean;
  /** Sent by a webhook (feeds, integrations). Treated like a bot. */
  webhook: boolean;
  system: boolean;
  inThread: boolean;
  hasThread: boolean;
}

/** Whether a message in an auto-thread channel gets its own thread. */
export function wantsThread(
  msg: AutoMessage,
  cfg: { thread: boolean; threadBots: boolean },
  botUserId: string | null,
): boolean {
  if (!cfg.thread || msg.system || msg.inThread || msg.hasThread) return false;
  if (msg.authorId === botUserId) return false;
  if ((msg.authorIsBot || msg.webhook) && !cfg.threadBots) return false;
  return true;
}

/** Whether a message in an auto-publish channel is crossposted. Thalor's own announcements publish themselves. */
export function wantsPublish(
  msg: AutoMessage & { crosspostable: boolean },
  cfg: { publish: boolean; publishBots: boolean },
  botUserId: string | null,
): boolean {
  if (!cfg.publish || msg.system || msg.inThread || !msg.crosspostable) return false;
  if (msg.authorId === botUserId) return false;
  if ((msg.authorIsBot || msg.webhook) && !cfg.publishBots) return false;
  return true;
}

/**
 * Per-channel sliding hour window for crossposts. Only channels that published
 * in the last hour are held, each with at most PUBLISH_PER_HOUR timestamps.
 */
export class PublishLimiter {
  private readonly sent = new Map<string, number[]>();

  constructor(
    private readonly limit = PUBLISH_PER_HOUR,
    private readonly windowMs = HOUR_MS,
  ) {}

  /** Records a crosspost and returns true, or returns false when the channel is at its limit. */
  take(channelId: string, now: number): boolean {
    const recent = (this.sent.get(channelId) ?? []).filter((t) => now - t < this.windowMs);
    if (recent.length >= this.limit) {
      this.sent.set(channelId, recent);
      return false;
    }
    recent.push(now);
    this.sent.set(channelId, recent);
    return true;
  }

  /** Drops channels with nothing in the window. */
  prune(now: number): void {
    for (const [id, list] of this.sent)
      if (!list.some((t) => now - t < this.windowMs)) this.sent.delete(id);
  }

  forget(channelId: string): void {
    this.sent.delete(channelId);
  }

  get size(): number {
    return this.sent.size;
  }
}

/** One line for /autochannel list. */
export function autoChannelLine(row: {
  channelId: string;
  thread: boolean;
  threadName: string | null;
  archiveMinutes: number;
  threadBots: boolean;
  publish: boolean;
  publishBots: boolean;
}): string {
  const parts: string[] = [];
  if (row.thread) {
    const archive = ARCHIVE_CHOICES.find((c) => c.value === row.archiveMinutes)?.name ?? "1 day";
    parts.push(
      `🧵 threads (“${row.threadName || DEFAULT_THREAD_NAME}”, archive after ${archive}${row.threadBots ? ", bots too" : ""})`,
    );
  }
  if (row.publish) parts.push(`📣 auto-publish${row.publishBots ? " (bots too)" : ""}`);
  return `<#${row.channelId}> · ${parts.join(" · ") || "nothing on"}`;
}
