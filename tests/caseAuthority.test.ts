/** /case edit and delete: who may change a case, and delete going through moderationCases. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { canManageCase } from "../src/commands/moderation/lib/caseAuthority";
import { ModerationCaseModel } from "../src/database/mongo";
import { deleteModerationCase } from "../src/services/moderationCases";
import { setTrustChangeSink } from "../src/services/trustHooks";

const OWNER = "500000000000000001";
const AUTHOR = "500000000000000002";
const OTHER = "500000000000000003";
const base = { actorId: OTHER, moderatorId: AUTHOR, ownerId: OWNER, actorHasManageGuild: false, actorTop: 5, moderatorTop: 5 };

test("canManageCase: author, outranking member, owner or Manage Server only", () => {
  assert.equal(canManageCase(base), false, "equal rank may not");
  assert.equal(canManageCase({ ...base, actorTop: 4 }), false, "lower rank may not");
  assert.equal(canManageCase({ ...base, actorTop: 6 }), true, "higher rank may");
  assert.equal(canManageCase({ ...base, actorId: AUTHOR }), true, "the author may");
  assert.equal(canManageCase({ ...base, actorHasManageGuild: true, actorTop: 1 }), true, "Manage Server may");
  assert.equal(canManageCase({ ...base, actorId: OWNER, actorTop: 0 }), true, "the owner may");
  assert.equal(canManageCase({ ...base, moderatorId: OWNER, actorTop: 99 }), false, "nobody outranks the owner");
  assert.equal(canManageCase({ ...base, actorTop: null }), false, "unknown actor fails closed");
  assert.equal(canManageCase({ ...base, actorTop: 1, moderatorTop: null }), true, "an author who left is outranked");
});

test("deleteModerationCase deletes, refreshes the trust score and reports what was removed", async (t) => {
  const seen: string[] = [];
  setTrustChangeSink((_g, u) => seen.push(u));
  t.after(() => setTrustChangeSink(null));
  const doc = { _id: "65f000000000000000000002", userId: OTHER, moderatorId: AUTHOR, action: "ban", reason: "spam" };
  const calls: unknown[] = [];
  t.mock.method(ModerationCaseModel, "findOneAndDelete", (filter: unknown) => {
    calls.push(filter);
    return { lean: async () => (calls.length === 1 ? doc : null) } as never;
  });
  const removed = await deleteModerationCase("300000000000000001", doc._id);
  assert.deepEqual(removed, { userId: OTHER, moderatorId: AUTHOR, action: "ban", reason: "spam" });
  assert.deepEqual(calls[0], { guildId: "300000000000000001", _id: doc._id });
  assert.deepEqual(seen, [OTHER]);
  assert.equal(await deleteModerationCase("300000000000000001", doc._id), null);
  assert.equal(await deleteModerationCase("300000000000000001", "not-an-id"), null);
});
