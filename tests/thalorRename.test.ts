/**
 * The rename from Aegis to Thalor keeps a few old names working: AutoMod
 * rules created as "Aegis: …", the "aegis help" text trigger, the
 * "Aegis Blue" colour name, and release posts titled "Aegis x.y.z".
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { LEGACY_RULE_PREFIX, RULE_PREFIX } from "../src/services/discordAutomod/plan";
import { ownedRules } from "../src/services/discordAutomod/sync";
import { isTextHelpTrigger } from "../src/services/entryPointLogic";
import { parseHexColor } from "../src/commands/shared/inputChecks";
import { announceOnStartup, type AnnounceChannel, type AnnouncePayload } from "../src/services/releaseAnnounce/service";
import { memoryAnnounceStore } from "../src/services/releaseAnnounce/store";

const BOT = "100000000000000001";

test("new AutoMod rules use the Thalor prefix; Aegis-named rules are still the bot's own", () => {
  assert.equal(RULE_PREFIX, "Thalor: ");
  assert.equal(LEGACY_RULE_PREFIX, "Aegis: ");
  const rule = (id: string, name: string, creator = BOT) => ({ id, name, creator_id: creator }) as Parameters<typeof ownedRules>[0][number];
  const rules = [rule("1", "Thalor: Spam"), rule("2", "Aegis: Invites"), rule("3", "Server rule"), rule("4", "Aegis: Copy", "999")];
  assert.deepEqual(ownedRules(rules, BOT).map(r => r.id), ["1", "2"]);
});

test("thalor help is a text trigger and aegis help still works", () => {
  for (const ok of ["thalor help", "  Thalor   HELP ", "aegis help"]) assert.ok(isTextHelpTrigger(ok), ok);
  assert.ok(!isTextHelpTrigger("thalor help me"));
});

test("Thalor Blue is the preset name and Aegis Blue still parses to the same colour", () => {
  const now = parseHexColor("Thalor Blue");
  const old = parseHexColor("aegis blue");
  assert.deepEqual(now, { ok: true, value: 0x3498db });
  assert.deepEqual(old, now);
});

test("a release posted as 'Aegis x.y.z' before the rename is not posted again", async () => {
  const sent: AnnouncePayload[] = [];
  const channel: AnnounceChannel = {
    id: "200000000000000002", isAnnouncement: false,
    missingPermissions: () => [],
    recentOwnPosts: async () => [{ id: "old", title: "Aegis 3.2.0" }],
    send: async p => { sent.push(p); return { id: "new" }; },
    crosspost: async () => {},
  };
  const result = await announceOnStartup({
    store: memoryAnnounceStore(), channel, owner: "proc-a", now: () => new Date("2026-12-08T12:00:00Z"),
    version: "3.2.0", dashboardVersion: "2.4.0",
    changelog: "## [3.2.0] - 2026-12-01\n\n### In short\n\n- One.\n- Two.\n- Three.\n", dashboardChangelog: "",
    changelogUrl: "https://example.test/changelog", dashboardChangelogUrl: "https://example.test/dashboard/changelog",
    pingRoleId: null,
  });
  assert.equal(result.status, "already-posted");
  assert.equal(result.messageId, "old");
  assert.equal(sent.length, 0);
});
