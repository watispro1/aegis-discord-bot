/** Mongo store for top.gg votes. Each change is one atomic findOneAndUpdate guarded in its filter. */
import { TopggVoteModel } from "../database/topggVoteModels";
import type { VoteRecord, VoteStore } from "./topggVotes";

const isDuplicateKey = (err: unknown) => (err as { code?: unknown })?.code === 11000;

interface VoteDoc {
  userId: string;
  lastVoteAt: Date;
  weekend?: boolean;
  votes?: number;
  perkAmount?: number;
  perkPending?: boolean;
  perkGuildId?: string | null;
}

function toRecord(doc: VoteDoc): VoteRecord {
  return {
    userId: doc.userId,
    lastVoteAt: new Date(doc.lastVoteAt),
    weekend: Boolean(doc.weekend),
    votes: doc.votes ?? 0,
    perkAmount: doc.perkAmount ?? 0,
    perkPending: Boolean(doc.perkPending),
    perkGuildId: doc.perkGuildId ?? null,
  };
}

export function mongoVoteStore(model = TopggVoteModel): VoteStore {
  return {
    async record(userId, at, weekend, perk, windowMs) {
      const cutoff = new Date(at.getTime() - windowMs);
      try {
        // Matches only when there is no vote inside the window. An existing row that does not
        // match makes the upsert try to insert a second row for the user, which the unique
        // index refuses: that is the duplicate case.
        await model.findOneAndUpdate(
          { userId, $or: [{ lastVoteAt: { $lt: cutoff } }, { lastVoteAt: null }] },
          {
            $set: {
              lastVoteAt: at,
              weekend,
              perkAmount: perk,
              perkPending: perk > 0,
              perkGuildId: null,
            },
            $inc: { votes: 1 },
          },
          { upsert: true, returnDocument: "after" },
        );
        return "recorded";
      } catch (err) {
        if (isDuplicateKey(err)) return "duplicate";
        throw err;
      }
    },
    async get(userId) {
      const doc = await model.findOne({ userId }).lean<VoteDoc>();
      return doc ? toRecord(doc) : null;
    },
    async takePerk(userId, voteAt, guildId) {
      const doc = await model
        .findOneAndUpdate(
          { userId, lastVoteAt: voteAt, perkPending: true },
          { $set: { perkPending: false, perkGuildId: guildId } },
          { returnDocument: "after" },
        )
        .lean<VoteDoc>();
      return doc ? toRecord(doc) : null;
    },
    async returnPerk(userId, voteAt, guildId) {
      await model.updateOne(
        { userId, lastVoteAt: voteAt, perkPending: false, perkGuildId: guildId },
        { $set: { perkPending: true, perkGuildId: null } },
      );
    },
  };
}
