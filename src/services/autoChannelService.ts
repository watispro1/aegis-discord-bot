/**
 * Auto-thread and auto-publish channels: storage, the in-memory index and the
 * message handler.
 *
 * Only configured channels are held in memory (at most AUTO_CHANNEL_MAX per
 * server, a few fields each), so a message in any other channel costs one Map
 * lookup and no database read.
 */
import { AutoChannelModel } from "../database/featureModels";
import {
  AUTO_CHANNEL_MAX,
  PublishLimiter,
  archiveMinutes,
  threadName,
  wantsPublish,
  wantsThread,
  type AutoMessage,
} from "./autoChannelLogic";

export interface AutoChannelRow {
  guildId: string;
  channelId: string;
  thread: boolean;
  threadName: string | null;
  archiveMinutes: number;
  threadBots: boolean;
  publish: boolean;
  publishBots: boolean;
}

export type AutoChannelPatch = Partial<Omit<AutoChannelRow, "guildId" | "channelId">>;

export interface AutoChannelStore {
  all(): Promise<AutoChannelRow[]>;
  listGuild(guildId: string): Promise<AutoChannelRow[]>;
  /** Applies the patch, creating the row when needed; null if nothing is left on (the row is then deleted). */
  patch(
    guildId: string,
    channelId: string,
    patch: AutoChannelPatch,
  ): Promise<AutoChannelRow | null>;
  remove(channelId: string): Promise<boolean>;
}

const SAFE_ID = /^\d{17,20}$/;

function toRow(doc: Record<string, unknown>): AutoChannelRow {
  return {
    guildId: String(doc.guildId),
    channelId: String(doc.channelId),
    thread: doc.thread === true,
    threadName: typeof doc.threadName === "string" && doc.threadName ? doc.threadName : null,
    archiveMinutes: archiveMinutes(Number(doc.archiveMinutes)),
    threadBots: doc.threadBots === true,
    publish: doc.publish === true,
    publishBots: doc.publishBots === true,
  };
}

/** Only the known fields, with their types forced (never an operator object). */
function cleanPatch(patch: AutoChannelPatch): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (patch.thread !== undefined) out.thread = patch.thread === true;
  if (patch.threadName !== undefined)
    out.threadName = patch.threadName === null ? null : String(patch.threadName).slice(0, 100);
  if (patch.archiveMinutes !== undefined) out.archiveMinutes = archiveMinutes(patch.archiveMinutes);
  if (patch.threadBots !== undefined) out.threadBots = patch.threadBots === true;
  if (patch.publish !== undefined) out.publish = patch.publish === true;
  if (patch.publishBots !== undefined) out.publishBots = patch.publishBots === true;
  return out;
}

export const mongoAutoChannelStore: AutoChannelStore = {
  async all() {
    const rows = await AutoChannelModel.find({}).lean();
    return rows.map((r) => toRow(r as Record<string, unknown>));
  },
  async listGuild(guildId) {
    if (!SAFE_ID.test(guildId)) return [];
    const rows = await AutoChannelModel.find({ guildId: String(guildId) })
      .limit(AUTO_CHANNEL_MAX * 2)
      .lean();
    return rows.map((r) => toRow(r as Record<string, unknown>));
  },
  async patch(guildId, channelId, patch) {
    const doc = await AutoChannelModel.findOneAndUpdate(
      { channelId: String(channelId) },
      { $set: { ...cleanPatch(patch), guildId: String(guildId), updatedAt: new Date() } },
      { upsert: true, returnDocument: "after" },
    ).lean();
    const row = toRow(doc);
    if (!row.thread && !row.publish) {
      await AutoChannelModel.deleteOne({ channelId: String(channelId) });
      return null;
    }
    return row;
  },
  async remove(channelId) {
    const res = await AutoChannelModel.deleteOne({ channelId: String(channelId) });
    return (res.deletedCount ?? 0) > 0;
  },
};

/** What the handler needs from Discord, so tests can pass fakes. */
export interface AutoChannelDiscord {
  startThread(
    channelId: string,
    messageId: string,
    name: string,
    archive: 60 | 1440 | 4320 | 10080,
  ): Promise<boolean>;
  crosspost(channelId: string, messageId: string): Promise<boolean>;
  botUserId(): string | null;
}

export interface AutoChannelEvent extends AutoMessage {
  channelId: string;
  messageId: string;
  content: string;
  userName: string;
  crosspostable: boolean;
}

export class AutoChannelManager {
  private readonly index = new Map<string, AutoChannelRow>();
  private readonly limiter = new PublishLimiter();
  private loaded = false;
  private discord: AutoChannelDiscord | null = null;

  constructor(
    private readonly store: AutoChannelStore,
    private readonly now: () => number = Date.now,
  ) {}

  attach(discord: AutoChannelDiscord): void {
    this.discord = discord;
  }

  get isLoaded(): boolean {
    return this.loaded;
  }

  async load(): Promise<number> {
    const rows = await this.store.all();
    this.index.clear();
    for (const r of rows) this.index.set(r.channelId, r);
    this.loaded = true;
    return rows.length;
  }

  get(channelId: string): AutoChannelRow | undefined {
    return this.index.get(channelId);
  }

  /** Number of configured channels a server already has (from the database, for the cap). */
  async countGuild(guildId: string): Promise<number> {
    return (await this.store.listGuild(guildId)).length;
  }

  async listGuild(guildId: string): Promise<AutoChannelRow[]> {
    return this.store.listGuild(guildId);
  }

  async update(
    guildId: string,
    channelId: string,
    patch: AutoChannelPatch,
  ): Promise<AutoChannelRow | null> {
    const row = await this.store.patch(guildId, channelId, patch);
    if (row) this.index.set(channelId, row);
    else this.forget(channelId);
    return row;
  }

  async remove(channelId: string): Promise<boolean> {
    this.forget(channelId);
    return this.store.remove(channelId);
  }

  forget(channelId: string): void {
    this.index.delete(channelId);
    this.limiter.forget(channelId);
  }

  forgetGuild(guildId: string): number {
    let n = 0;
    for (const [channelId, row] of [...this.index])
      if (row.guildId === guildId) {
        this.forget(channelId);
        n++;
      }
    return n;
  }

  /** Handles one new message: opens a thread, publishes it, or both. Returns what it did. */
  async onMessage(
    ev: AutoChannelEvent,
  ): Promise<{ thread: boolean; published: boolean; limited: boolean }> {
    const out = { thread: false, published: false, limited: false };
    const cfg = this.index.get(ev.channelId);
    if (!cfg || !this.discord) return out;
    const botUserId = this.discord.botUserId();

    if (wantsPublish(ev, cfg, botUserId)) {
      const now = this.now();
      this.limiter.prune(now);
      if (this.limiter.take(ev.channelId, now))
        out.published = await this.discord.crosspost(ev.channelId, ev.messageId);
      else out.limited = true;
    }
    if (wantsThread(ev, cfg, botUserId)) {
      const name = threadName(cfg.threadName, {
        userName: ev.userName,
        content: ev.content,
        now: this.now(),
      });
      out.thread = await this.discord.startThread(
        ev.channelId,
        ev.messageId,
        name,
        archiveMinutes(cfg.archiveMinutes),
      );
    }
    return out;
  }
}

export const autoChannelManager = new AutoChannelManager(mongoAutoChannelStore);
