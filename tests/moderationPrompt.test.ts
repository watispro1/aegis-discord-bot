/** Moderation confirmation prompts: deferred, normal and slow-guard paths all yield a Message. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { MessageFlags } from "discord.js";
import {
  deferEphemeral,
  isPromptMessage,
  replyEphemeralPrompt,
  replyPrivate,
  type PromptInteraction,
} from "../src/commands/moderation/lib/prompt";
import { startSlowCommandGuard, type SlowGuardInteraction } from "../src/commands/slowGuard";

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));
const fakeMessage = (id: string) => ({ id, createMessageComponentCollector: () => ({}) });

function fake(overrides: Partial<PromptInteraction & SlowGuardInteraction> = {}) {
  const calls = { defer: [] as unknown[], reply: [] as Array<Record<string, unknown>>, edit: [] as Array<Record<string, unknown>>, followUp: [] as Array<Record<string, unknown>> };
  const interaction = {
    deferred: false,
    replied: false,
    async deferReply(options?: unknown) { calls.defer.push(options); interaction.deferred = true; },
    async reply(options: Record<string, unknown>) {
      calls.reply.push(options);
      interaction.replied = true;
      return { resource: { message: fakeMessage("replied") } };
    },
    async editReply(options: Record<string, unknown>) { calls.edit.push(options); return fakeMessage("edited"); },
    async deleteReply() {},
    async followUp(options: Record<string, unknown>) { calls.followUp.push(options); return fakeMessage("followed"); },
    ...overrides,
  };
  return { interaction, calls };
}

test("isPromptMessage recognises a collectable message only", () => {
  assert.equal(isPromptMessage(fakeMessage("x")), true);
  assert.equal(isPromptMessage({ resource: {} }), false);
  assert.equal(isPromptMessage(null), false);
});

test("replyEphemeralPrompt replies ephemerally and reads the callback resource", async () => {
  const { interaction, calls } = fake();
  const message = await replyEphemeralPrompt(interaction, { content: "confirm?" });
  assert.equal(message.id, "replied");
  assert.equal(calls.reply[0]?.flags, MessageFlags.Ephemeral);
  assert.equal(calls.reply[0]?.withResponse, true);
});

test("replyEphemeralPrompt accepts a Message returned directly (slow-guard followUp)", async () => {
  const { interaction } = fake({ async reply() { return fakeMessage("followed"); } });
  const message = await replyEphemeralPrompt(interaction, { content: "confirm?" });
  assert.equal(message.id, "followed");
});

test("replyEphemeralPrompt edits the deferred reply after deferEphemeral", async () => {
  const { interaction, calls } = fake();
  await deferEphemeral(interaction);
  assert.deepEqual(calls.defer, [{ flags: MessageFlags.Ephemeral }]);
  const message = await replyEphemeralPrompt(interaction, { content: "confirm?" });
  assert.equal(message.id, "edited");
  assert.equal(calls.reply.length, 0);
});

test("deferEphemeral does nothing once the interaction is acknowledged", async () => {
  const { interaction, calls } = fake();
  interaction.replied = true;
  await deferEphemeral(interaction);
  assert.equal(calls.defer.length, 0);
});

test("replyPrivate edits when deferred and replies ephemerally otherwise", async () => {
  const a = fake();
  await replyPrivate(a.interaction, { content: "nope" });
  assert.equal(a.calls.reply[0]?.flags, MessageFlags.Ephemeral);
  const b = fake();
  await deferEphemeral(b.interaction);
  await replyPrivate(b.interaction, { content: "nope" });
  assert.equal(b.calls.reply.length, 0);
  assert.equal(b.calls.edit[0]?.content, "nope");
});

test("a prompt sent after the slow guard fired still returns a Message", async () => {
  const { interaction, calls } = fake();
  const stop = startSlowCommandGuard(interaction as unknown as SlowGuardInteraction, 5);
  await sleep(20);
  const message = await replyEphemeralPrompt(interaction, { content: "confirm?" });
  stop();
  assert.equal(message.id, "followed");
  assert.equal(calls.followUp.length, 1);
});

test("ban, kick, timeout and softban defer ephemerally before any slow work", () => {
  for (const name of ["ban", "kick", "timeout", "softban"]) {
    const src = readFileSync(join(__dirname, "..", "src", "commands", "moderation", `${name}.ts`), "utf8");
    const body = src.slice(src.indexOf("execute: async"));
    assert.match(body.split("\n")[1] ?? "", /await deferEphemeral\(interaction\);/, `${name} should defer first`);
    assert.ok(!/interaction\.reply\(/.test(body), `${name} should answer through replyPrivate after deferring`);
  }
});

test("a refusal after the slow guard's public defer is never edited into the placeholder", async () => {
  const { interaction, calls } = fake();
  const stop = startSlowCommandGuard(interaction as unknown as SlowGuardInteraction, 5);
  await sleep(20);
  await replyPrivate(interaction, { content: "nope" });
  stop();
  assert.equal(calls.edit.length, 0);
  assert.equal(calls.followUp[0]?.content, "nope");
  assert.equal(calls.followUp[0]?.flags, MessageFlags.Ephemeral);
});
