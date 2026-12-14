/**
 * Mongo store for top.gg votes. Each change is atomic: a vote is a
 * compare-and-set on the previous vote time (or an insert the unique index
 * guards), and a claim is one findOneAndUpdate guarded in its filter.
 */
import { TopggVoteModel } from "../database/topggVoteModels";
import type { NewVote, VoteRecord, VoteStore } from "./topggVotes";

const isDuplicateKey = (err: unknown) => (err as { code?: unknown })?.code === 11000;

interface VoteDoc {
  userId: string;
  lastVoteAt: Date;
  weekend?: boolean;
  votes?: number;
  perkAmount?: number;
  perkPending?: boolean;
  perkGuildId?: string | null;
  streak?: number;
  bestStreak?: number;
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
    streak: doc.streak ?? 0,
    bestStreak: doc.bestStreak ?? 0,
  };
}

export function mongoVoteStore(model = TopggVoteModel): VoteStore {
  return {
    async record(userId, at, windowMs, build) {
      const cutoff = at.getTime() - windowMs;
      const prevDoc = await model.findOne({ userId }).lean<VoteDoc>();
      const prev = prevDoc ? toRecord(prevDoc) : null;
      if (prev && prev.lastVoteAt.getTime() >= cutoff) return { outcome: "duplicate" };
      const next: NewVote = build(prev);
      const fields = {
        lastVoteAt: at,
        weekend: next.weekend,
        perkAmount: next.perkAmount,
        perkPending: next.perkAmount > 0,
        perkGuildId: null,
        streak: next.streak,
        bestStreak: next.bestStreak,
      };
      if (!prev) {
        try {
          // A second delivery racing this one hits the unique index: that is the duplicate case.
          await model.create({ userId, votes: 1, ...fields });
        } catch (err) {
          if (isDuplicateKey(err)) return { outcome: "duplicate" };
          throw err;
        }
        return { outcome: "recorded", record: { userId, votes: 1, ...fields } };
      }
      // Compare-and-set on the vote this was built from; a racing delivery that won changes it.
      const doc = await model
        .findOneAndUpdate(
          { userId, lastVoteAt: prev.lastVoteAt },
          { $set: fields, $inc: { votes: 1 } },
          { returnDocument: "after" },
        )
        .lean<VoteDoc>();
      return doc ? { outcome: "recorded", record: toRecord(doc) } : { outcome: "duplicate" };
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
