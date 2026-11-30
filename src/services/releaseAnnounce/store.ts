/** Where the last announced release per channel is kept, and the lease that keeps two processes from posting at once. */
import { ReleaseAnnouncementModel } from "../../database/releaseAnnouncementModels";

export interface AnnouncedRecord {
  version: string | null;
  dashboardVersion: string | null;
  messageId: string | null;
}

export interface AnnounceStore {
  /** The record for a channel, or null when nothing was ever posted there. */
  get(channelId: string): Promise<AnnouncedRecord | null>;
  save(channelId: string, record: AnnouncedRecord, at: Date): Promise<void>;
  /** Take the channel's lease for `ms`; false while another live owner holds it. */
  claim(channelId: string, owner: string, ms: number, now: Date): Promise<boolean>;
  release(channelId: string, owner: string): Promise<void>;
}

/** How long one announcement may hold the lease; it is released as soon as the post is saved. */
export const ANNOUNCE_LEASE_MS = 5 * 60_000;

const str = (v: unknown): string | null => (typeof v === "string" && v ? v : null);

/** MongoDB duplicate key: another process inserted the channel's record first. */
function isDuplicateKey(err: unknown): boolean {
  return typeof err === "object" && err !== null && (err as { code?: unknown }).code === 11000;
}

export const mongoAnnounceStore: AnnounceStore = {
  async get(channelId) {
    const doc = await ReleaseAnnouncementModel.findOne({ channelId }).lean() as Record<string, unknown> | null;
    if (!doc || !str(doc.version)) return null;
    return { version: str(doc.version), dashboardVersion: str(doc.dashboardVersion), messageId: str(doc.messageId) };
  },
  async save(channelId, record, at) {
    await ReleaseAnnouncementModel.updateOne({ channelId }, {
      $set: { version: record.version, dashboardVersion: record.dashboardVersion, messageId: record.messageId, announcedAt: at },
    }, { upsert: true });
  },
  async claim(channelId, owner, ms, now) {
    try {
      const doc = await ReleaseAnnouncementModel.findOneAndUpdate(
        { channelId, $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: owner }] },
        { $set: { leaseOwner: owner, leaseUntil: new Date(now.getTime() + ms) } },
        { upsert: true, returnDocument: "after" },
      ).lean();
      return doc !== null;
    } catch (err) {
      // The filter missed because another owner holds the lease, so the upsert hit the unique channelId.
      if (isDuplicateKey(err)) return false;
      throw err;
    }
  },
  async release(channelId, owner) {
    await ReleaseAnnouncementModel.updateOne({ channelId, leaseOwner: owner }, { $set: { leaseOwner: null, leaseUntil: null } });
  },
};

/** In-memory store for tests, with the same lease rules as Mongo. */
export function memoryAnnounceStore(): AnnounceStore & { rows: Map<string, AnnouncedRecord>; leases: Map<string, { owner: string; until: number }> } {
  const rows = new Map<string, AnnouncedRecord>();
  const leases = new Map<string, { owner: string; until: number }>();
  return {
    rows, leases,
    async get(channelId) { const r = rows.get(channelId); return r?.version ? { ...r } : null; },
    async save(channelId, record) { rows.set(channelId, { ...record }); },
    async claim(channelId, owner, ms, now) {
      const held = leases.get(channelId);
      if (held && held.owner !== owner && held.until > now.getTime()) return false;
      leases.set(channelId, { owner, until: now.getTime() + ms });
      return true;
    },
    async release(channelId, owner) { if (leases.get(channelId)?.owner === owner) leases.delete(channelId); },
  };
}
