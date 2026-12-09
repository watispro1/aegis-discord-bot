/**
 * Sticky messages: storage, the in-memory channel index and the re-post timer.
 *
 * Memory on the 256 MB host: the index holds only channel IDs that have a
 * sticky (capped per server by PREMIUM_LIMITS.stickyMessages), and one timer
 * and one timestamp per such channel. The sticky text itself is read from the
 * database when a re-post runs, never cached.
 */
import mongoose from "mongoose";
import { StickyMessageModel } from "../database/featureModels";
import { nextRepostDelay, shouldBump } from "./stickyLogic";
import { logger } from "../utils/logger";

export interface StickyRow {
  guildId: string;
  channelId: string;
  content: string;
  embed: boolean;
  lastMessageId: string | null;
  createdBy: string;
}

export interface StickyStore {
  allChannels(): Promise<{ guildId: string; channelId: string }[]>;
  get(channelId: string): Promise<StickyRow | null>;
  listGuild(guildId: string): Promise<StickyRow[]>;
  upsert(row: Omit<StickyRow, "lastMessageId">): Promise<StickyRow | null>;
  setLastMessage(channelId: string, messageId: string | null): Promise<void>;
  remove(channelId: string): Promise<StickyRow | null>;
}

const SAFE_ID = /^\d{17,20}$/;

function toRow(doc: Record<string, unknown> | null): StickyRow | null {
  if (!doc) return null;
  return {
    guildId: String(doc.guildId),
    channelId: String(doc.channelId),
    content: typeof doc.content === "string" ? doc.content : "",
    embed: doc.embed !== false,
    lastMessageId: typeof doc.lastMessageId === "string" ? doc.lastMessageId : null,
    createdBy: typeof doc.createdBy === "string" ? doc.createdBy : "",
  };
}

export const mongoStickyStore: StickyStore = {
  async allChannels() {
    const rows = await StickyMessageModel.find({}, { guildId: 1, channelId: 1, _id: 0 }).lean();
    return rows.map((r) => ({ guildId: String(r.guildId), channelId: String(r.channelId) }));
  },
  async get(channelId) {
    if (!SAFE_ID.test(channelId)) return null;
    return toRow(await StickyMessageModel.findOne({ channelId: String(channelId) }).lean());
  },
  async listGuild(guildId) {
    if (!SAFE_ID.test(guildId)) return [];
    const rows = await StickyMessageModel.find({ guildId: String(guildId) })
      .sort({ updatedAt: 1 })
      .limit(100)
      .lean();
    return rows.map((r) => toRow(r as Record<string, unknown>)!).filter(Boolean);
  },
  async upsert(row) {
    const doc = await StickyMessageModel.findOneAndUpdate(
      { channelId: String(row.channelId) },
      {
        $set: {
          guildId: String(row.guildId),
          content: String(row.content),
          embed: row.embed === true,
          createdBy: String(row.createdBy),
          updatedAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after" },
    ).lean();
    return toRow(doc);
  },
  async setLastMessage(channelId, messageId) {
    await StickyMessageModel.updateOne(
      { channelId: String(channelId) },
      { $set: { lastMessageId: messageId === null ? null : String(messageId) } },
    );
  },
  async remove(channelId) {
    return toRow(
      await StickyMessageModel.findOneAndDelete({ channelId: String(channelId) }).lean(),
    );
  },
};

/** What the manager needs from Discord, so tests can pass fakes. */
export interface StickyDiscord {
  /** Post the sticky in its channel; the new message ID, or null when Thalor can't post there. */
  post(row: StickyRow): Promise<string | null>;
  /** Delete an earlier copy; failures (already deleted, no access) are ignored. */
  remove(channelId: string, messageId: string): Promise<void>;
  botUserId(): string | null;
}

type Timer = ReturnType<typeof setTimeout>;

export interface StickyManagerDeps {
  store: StickyStore;
  now?: () => number;
  setTimer?: (fn: () => void, ms: number) => Timer;
  clearTimer?: (t: Timer) => void;
  onError?: (err: unknown) => void;
}

export class StickyManager {
  /** channelId → guildId for every channel with a sticky. */
  private readonly index = new Map<string, string>();
  private readonly timers = new Map<string, Timer>();
  private readonly lastRepost = new Map<string, number>();
  private readonly running = new Set<string>();
  private loaded = false;
  private discord: StickyDiscord | null = null;

  constructor(private readonly deps: StickyManagerDeps) {}

  private now(): number {
    return (this.deps.now ?? Date.now)();
  }

  attach(discord: StickyDiscord): void {
    this.discord = discord;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  /** Loads the channel index once (on ready); safe to call again after a failure. */
  async load(): Promise<number> {
    const rows = await this.deps.store.allChannels();
    this.index.clear();
    for (const r of rows) this.index.set(r.channelId, r.guildId);
    this.loaded = true;
    return rows.length;
  }

  has(channelId: string): boolean {
    return this.index.has(channelId);
  }

  track(guildId: string, channelId: string): void {
    this.index.set(channelId, guildId);
  }

  /** Drops a channel from memory (timer included). */
  forget(channelId: string): void {
    this.index.delete(channelId);
    this.lastRepost.delete(channelId);
    const t = this.timers.get(channelId);
    if (t) (this.deps.clearTimer ?? clearTimeout)(t);
    this.timers.delete(channelId);
  }

  /** Every channel of one server, for the data purge. */
  forgetGuild(guildId: string): number {
    let n = 0;
    for (const [channelId, g] of [...this.index])
      if (g === guildId) {
        this.forget(channelId);
        n++;
      }
    return n;
  }

  /** Called for every new guild message; schedules at most one re-post per channel. */
  onMessage(msg: { channelId: string; authorId: string; system: boolean }): boolean {
    const botUserId = this.discord?.botUserId() ?? null;
    if (
      !shouldBump({
        hasSticky: this.index.has(msg.channelId),
        authorId: msg.authorId,
        botUserId,
        system: msg.system,
      })
    )
      return false;
    if (this.timers.has(msg.channelId)) return false;
    const delay = nextRepostDelay(this.now(), this.lastRepost.get(msg.channelId) ?? null);
    const fire = () => {
      this.timers.delete(msg.channelId);
      this.repost(msg.channelId).catch((err) => this.deps.onError?.(err));
    };
    const timer = this.deps.setTimer ? this.deps.setTimer(fire, delay) : setTimeout(fire, delay);
    (timer as { unref?: () => void }).unref?.();
    this.timers.set(msg.channelId, timer);
    return true;
  }

  /** Posts a fresh copy and deletes the previous one. Returns the new message ID. */
  async repost(channelId: string): Promise<string | null> {
    if (!this.discord || this.running.has(channelId)) return null;
    this.running.add(channelId);
    try {
      const row = await this.deps.store.get(channelId);
      if (!row) {
        this.forget(channelId);
        return null;
      }
      this.lastRepost.set(channelId, this.now());
      const id = await this.discord.post(row);
      if (!id) return null;
      if (row.lastMessageId && row.lastMessageId !== id)
        await this.discord.remove(channelId, row.lastMessageId);
      await this.deps.store.setLastMessage(channelId, id);
      return id;
    } finally {
      this.running.delete(channelId);
    }
  }

  /** Removes a channel's sticky and its last posted copy. */
  async clear(channelId: string): Promise<StickyRow | null> {
    const row = await this.deps.store.remove(channelId);
    this.forget(channelId);
    if (row?.lastMessageId && this.discord) await this.discord.remove(channelId, row.lastMessageId);
    return row;
  }

  /** How many timers are armed (for tests and diagnostics). */
  get pending(): number {
    return this.timers.size;
  }
}

/** The bot's one manager, backed by MongoDB. */
export const stickyManager = new StickyManager({
  store: mongoStickyStore,
  onError: (err) => logger.warn("Sticky message re-post failed:", err),
});

/** Whether MongoDB is connected; the index loads only then. */
export function mongoReady(): boolean {
  return mongoose.connection.readyState === mongoose.ConnectionStates.connected;
}
