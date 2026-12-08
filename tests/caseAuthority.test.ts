/** /case edit and delete: who may change a case, and delete going through moderationCases. */
import { after, test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { canManageCase } from "../src/commands/moderation/lib/caseAuthority";
import { AegisDbEngine } from "../src/database/aegisDb/engine";
import * as ops from "../src/database/aegisDb/operations";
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

const dirs: string[] = [];
after(() => { for (const d of dirs) fs.rmSync(d, { recursive: true, force: true }); });

test("AegisDB deleteCase removes the case and its case_ref", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aegis-casedel-"));
  dirs.push(dir);
  const db = new AegisDbEngine(dir);
  try {
    const G = "300000000000000001";
    const ref = "65f000000000000000000001";
    assert.equal(ops.createCase(db, G, { case_ref: ref, target_id: OTHER, mod_id: AUTHOR, action: "warn", reason: "r" }).status, 201);
    assert.equal(ops.deleteCase(db, G, ref).status, 200);
    assert.equal(ops.getCase(db, G, ref).status, 404);
    assert.equal(ops.deleteCase(db, G, ref).status, 404, "a second delete finds nothing");
    assert.equal(ops.deleteCase(db, G, "../x").status, 400);
  } finally {
    db.close();
  }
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
