/**
 * Incident Mode restores exactly what it changed when the process restarts
 * mid-incident (including mid-start), and when its settings or the channels
 * are edited while an incident runs.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_INCIDENT_OPTIONS, normalizeIncidentConfig, planRestore, type ChannelSnapshot, type IncidentConfig, type IncidentOptions, type OverwriteRestore } from "../src/services/incidentLogic";
import { memoryIncidentStore, type IncidentStore } from "../src/services/incidentStore";
import { createIncidentService, type IncidentOps } from "../src/services/incidentService";

const G = "800000000000000001";
const GENERAL = "700000000000000001", MEMES = "700000000000000002", NEWS = "700000000000000003", RULES = "700000000000000004";
const actor = { id: "900000000000000001", tag: "mod#0001" };
const opts = (over: Partial<IncidentOptions> = {}): IncidentOptions => ({ ...DEFAULT_INCIDENT_OPTIONS, slowmodeSeconds: 30, lockMode: "public", pauseInvites: true, ...over });
const ch = (id: string, over: Partial<ChannelSnapshot> = {}): ChannelSnapshot => ({
  id, name: `c${id.slice(-1)}`, kind: "text", hidden: false, isPublic: true, canEditChannel: true, canEditOverwrites: true,
  rateLimitPerUser: 0, everyoneSend: "neutral", hasEveryoneOverwrite: false, everyoneOverwriteOnlySendDeny: false, ...over,
});

/** A server with a mix of starting states; `state()` is what a test compares before and after. */
function server() {
  const channels = new Map<string, ChannelSnapshot>([
    [GENERAL, ch(GENERAL, { name: "general", rateLimitPerUser: 5 })],
    [MEMES, ch(MEMES, { name: "memes", everyoneSend: "allow", hasEveryoneOverwrite: true })],
    [NEWS, ch(NEWS, { name: "news", rateLimitPerUser: 10, hasEveryoneOverwrite: true })],
    [RULES, ch(RULES, { name: "rules" })],
  ]);
  let invitesDisabled = false;
  /** Set to make the next Discord write never return (the process "dies" there). */
  const hang = { afterWrites: Infinity };
  let writes = 0;
  const maybeDie = () => (++writes > hang.afterWrites ? new Promise<never>(() => undefined) : Promise.resolve());
  const ops: IncidentOps = {
    async snapshotChannels() { return [...channels.values()].map(c => ({ ...c })); },
    async setSlowmode(_g, id, seconds) { await maybeDie(); channels.get(id)!.rateLimitPerUser = seconds; },
    async setEveryoneSend(_g, id, change: OverwriteRestore) {
      await maybeDie();
      const c = channels.get(id)!;
      if (change.kind === "delete") Object.assign(c, { everyoneSend: "neutral", hasEveryoneOverwrite: false, everyoneOverwriteOnlySendDeny: false });
      else Object.assign(c, { everyoneSend: change.value === true ? "allow" : change.value === false ? "deny" : "neutral", everyoneOverwriteOnlySendDeny: change.value === false && !c.hasEveryoneOverwrite, hasEveryoneOverwrite: true });
    },
    invitesState: () => ({ disabled: invitesDisabled, canChange: true }),
    async setInvitesDisabled(_g, d) { await maybeDie(); invitesDisabled = d; },
    async postModLog() { /* not under test */ },
    async gateMember() { /* not under test */ },
    async recordCase() { return null; },
    botUserId: () => "100000000000000001",
  };
  const state = () => JSON.stringify({ channels: [...channels.values()].map(c => [c.id, c.rateLimitPerUser, c.everyoneSend, c.hasEveryoneOverwrite]), invitesDisabled });
  return { channels, ops, hang, state, invites: () => invitesDisabled };
}

function service(store: IncidentStore, ops: IncidentOps, config: { value: IncidentConfig } = { value: normalizeIncidentConfig(undefined) }, clock = { now: 1_000_000 }) {
  return createIncidentService({ store, ops, getConfig: async () => config.value, now: () => clock.now, paceMs: 0 });
}

/** Wait for a start that is stuck on a write that never returns to have reached it. */
const tick = () => new Promise(r => setImmediate(r));

test("restart mid-incident, then staff end it: every channel and invites go back exactly", async () => {
  const srv = server();
  const before = srv.state();
  const store = memoryIncidentStore();
  const first = service(store, srv.ops);
  assert.ok((await first.start(G, { options: opts(), reason: "raid", trigger: "command", actor })).ok);
  assert.notEqual(srv.state(), before, "the incident changed things");
  first.stop();

  const second = service(store, srv.ops);
  await second.boot(60_000);
  second.stop();
  assert.equal(second.isActive(G), true, "the incident is still active after the restart");
  const ended = await second.end(G, { actor, reason: "calm" });
  assert.ok(ended.ok);
  assert.equal(srv.state(), before);
  assert.deepEqual(ended.notes, [], "nothing to explain");
});

test("restart in the middle of starting: what was changed is restored, untouched channels are left alone, no false notes", async () => {
  const srv = server();
  const before = srv.state();
  const store = memoryIncidentStore();
  srv.hang.afterWrites = 3; // dies on the 4th Discord write of the start
  void service(store, srv.ops).start(G, { options: opts(), reason: "raid", trigger: "command", actor });
  for (let i = 0; i < 20; i++) await tick();
  assert.notEqual(srv.state(), before, "some channels were changed before the crash");
  srv.hang.afterWrites = Infinity;

  const after = service(store, srv.ops);
  await after.boot(60_000);
  after.stop();
  const ended = await after.end(G, { actor, reason: "recovered" });
  assert.ok(ended.ok);
  assert.equal(srv.state(), before, "exact prior state");
  assert.deepEqual(ended.notes, [], "channels the crash never reached are not reported as edited by hand");
});

test("restart right after invites were paused (before it was recorded): invites are resumed on end", async () => {
  const srv = server();
  const before = srv.state();
  const store = memoryIncidentStore();
  // The process dies on the first database write after invites were paused.
  const live = service(store, srv.ops);
  const dying: IncidentStore = { ...store, saveChanges: async (...a) => (srv.invites() ? new Promise<never>(() => undefined) : store.saveChanges(...a)) };
  void service(dying, srv.ops).start(G, { options: opts(), reason: "raid", trigger: "command", actor });
  for (let i = 0; i < 40; i++) await tick();
  assert.equal(srv.invites(), true, "invites were paused before the crash");

  await live.boot(60_000);
  live.stop();
  assert.ok((await live.end(G, { actor, reason: "recovered" })).ok);
  assert.equal(srv.invites(), false, "invites are back on");
  assert.equal(srv.state(), before);
});

test("editing Incident Mode settings during an incident changes neither the running incident nor what end restores", async () => {
  const srv = server();
  const before = srv.state();
  const store = memoryIncidentStore();
  const config = { value: normalizeIncidentConfig(undefined) };
  const svc = service(store, srv.ops, config);
  const started = await svc.start(G, { options: opts({ slowmodeSeconds: 30, durationMinutes: 60 }), reason: "raid", trigger: "dashboard", actor });
  assert.ok(started.ok);
  // Staff save new defaults on the dashboard while the incident runs.
  config.value = normalizeIncidentConfig({ defaults: { ...DEFAULT_INCIDENT_OPTIONS, slowmodeSeconds: 120, lockMode: "off", pauseInvites: false, durationMinutes: 5 } });
  const active = await svc.getActive(G);
  assert.equal(active?.options.slowmodeSeconds, 30, "the running incident keeps the options it started with");
  assert.equal(active?.endsAt.getTime(), started.incident.endsAt.getTime(), "and its end time");
  assert.equal(await svc.sweep(), 0, "a shorter default does not end it early");
  assert.ok((await svc.end(G, { actor, reason: "done" })).ok);
  assert.equal(srv.state(), before);
});

test("a moderator's edits during an incident are kept, everything else is restored exactly", async () => {
  const srv = server();
  const store = memoryIncidentStore();
  const svc = service(store, srv.ops);
  assert.ok((await svc.start(G, { options: opts(), reason: "raid", trigger: "command", actor })).ok);
  // During the incident: #general's slowmode is changed by hand, #memes is unlocked by hand (to neutral, not its old allow).
  srv.channels.get(GENERAL)!.rateLimitPerUser = 60;
  Object.assign(srv.channels.get(MEMES)!, { everyoneSend: "neutral" });
  const ended = await svc.end(G, { actor, reason: "done" });
  assert.ok(ended.ok);
  assert.equal(srv.channels.get(GENERAL)!.rateLimitPerUser, 60, "hand-set slowmode kept");
  assert.equal(srv.channels.get(GENERAL)!.everyoneSend, "neutral", "but its lock was undone");
  assert.equal(srv.channels.get(MEMES)!.everyoneSend, "neutral", "hand unlock kept");
  assert.equal(srv.channels.get(MEMES)!.rateLimitPerUser, 0, "its slowmode restored");
  assert.equal(srv.channels.get(NEWS)!.rateLimitPerUser, 10);
  assert.equal(srv.channels.get(NEWS)!.hasEveryoneOverwrite, true, "an overwrite that existed before is kept, not deleted");
  assert.equal(srv.channels.get(NEWS)!.everyoneSend, "neutral");
  assert.equal(srv.channels.get(RULES)!.hasEveryoneOverwrite, false, "an overwrite Thalor created is removed");
  assert.equal(ended.notes.length, 2, "one note per hand edit");
});

test("restore planning: a channel already back at its original state needs nothing and gets no note", () => {
  const change = { channelId: GENERAL, name: "general", slowmode: { from: 5, to: 30 }, lock: { previous: "neutral" as const, hadOverwrite: false } };
  const untouched = ch(GENERAL, { rateLimitPerUser: 5 });
  assert.deepEqual(planRestore(change, untouched), { channelId: GENERAL, name: "general", notes: [] });
  const allowBefore = { ...change, lock: { previous: "allow" as const, hadOverwrite: true } };
  assert.deepEqual(planRestore(allowBefore, ch(GENERAL, { rateLimitPerUser: 5, everyoneSend: "allow", hasEveryoneOverwrite: true })).notes, []);
});

test("an end racing a restart's recovery sweep restores once", async () => {
  const srv = server();
  const before = srv.state();
  const store = memoryIncidentStore();
  const clock = { now: 1_000_000 };
  const a = service(store, srv.ops, undefined, clock);
  assert.ok((await a.start(G, { options: opts({ durationMinutes: 30 }), reason: "raid", trigger: "command", actor })).ok);
  clock.now += 31 * 60_000;
  const b = service(store, srv.ops, undefined, clock);
  let restores = 0;
  const counting = { ...srv.ops, setInvitesDisabled: async (g: string, d: boolean, r: string) => { if (!d) restores++; await srv.ops.setInvitesDisabled(g, d, r); } };
  const c = service(store, counting, undefined, clock);
  const results = await Promise.all([b.sweep(), c.end(G, { actor, reason: "manual" })]);
  b.stop();
  assert.equal(results[0] + (results[1].ok ? 1 : 0), 1, "exactly one of them ended it");
  assert.equal(srv.state(), before);
  assert.ok(restores <= 1);
});
