import { test } from "node:test";
import assert from "node:assert/strict";
import { pollDuration, command as poll } from "../src/commands/community/poll";
import { giveawayRoleProblem } from "../src/services/giveawayEntry";
import { ignoreRoleProblem } from "../src/commands/shared/starboardSettings";
import { actAfterNotice } from "../src/services/dmNotice";
import { tempRoleTargetProblem } from "../src/commands/moderation/temprole";
import { CATEGORY_NOTES, categoryFieldLabel } from "../src/services/helpFormat";

const GUILD = "100000000000000001";
const ROLE = "100000000000000002";
const OTHER = "100000000000000003";

test("/poll: custom_duration takes friendly lengths from 1 minute to 30 days and wins over the preset", () => {
  assert.deepEqual(pollDuration(null, null), { ok: true, seconds: 3600 });
  assert.deepEqual(pollDuration("0", null), { ok: true, seconds: 0 });
  assert.deepEqual(pollDuration("600", "2d 12h"), { ok: true, seconds: 216_000 });
  assert.deepEqual(pollDuration(null, "90 minutes"), { ok: true, seconds: 5400 });
  assert.deepEqual(pollDuration("600", "   "), { ok: true, seconds: 600 }, "blank custom falls back to the preset");
  for (const bad of ["30s", "31d", "soon", "-5m"]) assert.equal(pollDuration(null, bad).ok, false, bad);
  const opts = (poll.data.toJSON() as { options: Array<{ name: string }> }).options;
  assert.ok(opts.some(o => o.name === "custom_duration"));
  assert.ok(opts.length <= 25);
});

test("/giveaway: @everyone can't be the required or bonus role, and the two must differ", () => {
  assert.equal(giveawayRoleProblem(GUILD, null, null), null);
  assert.equal(giveawayRoleProblem(GUILD, ROLE, OTHER), null);
  assert.match(giveawayRoleProblem(GUILD, GUILD, null)!, /required role/);
  assert.match(giveawayRoleProblem(GUILD, null, GUILD)!, /bonus role/);
  assert.match(giveawayRoleProblem(GUILD, ROLE, ROLE)!, /same as the required role/);
});

test("/starboard ignore: refuses to ignore @everyone, but lets it be removed", () => {
  assert.match(ignoreRoleProblem(GUILD, GUILD, "add")!, /@everyone/);
  assert.equal(ignoreRoleProblem(GUILD, GUILD, "remove"), null);
  assert.equal(ignoreRoleProblem(GUILD, ROLE, "add"), null);
  assert.equal(ignoreRoleProblem(GUILD, null, "add"), null);
});

test("kick/ban/softban: a notice DM is withdrawn when the action fails, and kept when it works", async () => {
  let deleted = 0;
  const dm = { delete: async () => { deleted++; } };
  assert.equal(await actAfterNotice(dm, async () => "done"), "done");
  assert.equal(deleted, 0);
  await assert.rejects(actAfterNotice(dm, async () => { throw new Error("Missing Permissions"); }), /Missing Permissions/);
  assert.equal(deleted, 1);
  await assert.rejects(actAfterNotice(null, async () => { throw new Error("x"); }), /x/, "no DM (silent or DMs closed) still rethrows");
  const failingDelete = { delete: async () => { throw new Error("gone"); } };
  await assert.rejects(actAfterNotice(failingDelete, async () => { throw new Error("ban failed"); }), /ban failed/, "the action's error wins");
});

test("/temprole: moderators act on themselves or members they outrank, never the owner", () => {
  const base = { ownerId: "1", actorId: "2", targetId: "3", actorTopPosition: 10, targetTopPosition: 5 };
  assert.equal(tempRoleTargetProblem(base), null);
  assert.equal(tempRoleTargetProblem({ ...base, targetId: "2" }), null, "self");
  assert.match(tempRoleTargetProblem({ ...base, targetTopPosition: 10 })!, /equal to or above/);
  assert.match(tempRoleTargetProblem({ ...base, targetId: "1", targetTopPosition: 0 })!, /owner/);
  assert.equal(tempRoleTargetProblem({ ...base, actorId: "1", targetTopPosition: 99 }), null, "the owner outranks everyone");
});

test("/help: the economy category carries its beta note and label", () => {
  assert.equal(categoryFieldLabel("economy"), "ECONOMY (BETA)");
  assert.equal(categoryFieldLabel("moderation"), "MODERATION");
  assert.match(CATEGORY_NOTES.economy, /beta/i);
});
