/** Mongo store for vote reminders. Each change is one atomic update guarded in its filter. */
import { TopggVoteReminderModel } from "../database/topggVoteModels";
import type { ReminderRow, ReminderStore } from "./topggReminders";

interface ReminderDoc {
  userId: string;
  remindAt?: Date | null;
  failures?: number;
  lastActiveAt: Date;
}

function toRow(doc: ReminderDoc): ReminderRow {
  return {
    userId: doc.userId,
    remindAt: doc.remindAt ? new Date(doc.remindAt) : null,
    failures: doc.failures ?? 0,
    lastActiveAt: new Date(doc.lastActiveAt),
  };
}

const isDuplicateKey = (err: unknown) => (err as { code?: unknown })?.code === 11000;

export function mongoReminderStore(model = TopggVoteReminderModel): ReminderStore {
  return {
    async get(userId) {
      const doc = await model.findOne({ userId }).lean<ReminderDoc>();
      return doc ? toRow(doc) : null;
    },
    async enable(userId, remindAt, now) {
      try {
        await model.updateOne(
          { userId },
          { $set: { remindAt, lastActiveAt: now }, $setOnInsert: { failures: 0 } },
          { upsert: true },
        );
      } catch (err) {
        // Two /vote reminder:on at once raced on the upsert; the other one created the row.
        if (!isDuplicateKey(err)) throw err;
      }
    },
    async disable(userId) {
      const r = await model.deleteOne({ userId });
      return r.deletedCount > 0;
    },
    async voted(userId, remindAt, now) {
      const r = await model.updateOne({ userId }, { $set: { remindAt, lastActiveAt: now } });
      return r.matchedCount > 0;
    },
    async due(now, limit) {
      const docs = await model
        .find({ remindAt: { $ne: null, $lte: now } })
        .sort({ remindAt: 1 })
        .limit(limit)
        .lean<ReminderDoc[]>();
      return docs.map(toRow);
    },
    async claim(userId, remindAt) {
      const r = await model.updateOne({ userId, remindAt }, { $set: { remindAt: null } });
      return r.modifiedCount > 0;
    },
    async delivered(userId, ok, maxFailures) {
      if (ok) {
        await model.updateOne({ userId }, { $set: { failures: 0 } });
        return;
      }
      await model.updateOne({ userId }, { $inc: { failures: 1 } });
      await model.deleteOne({ userId, failures: { $gte: maxFailures } });
    },
  };
}
