/**
 * server.md is the guide to the official support server. Its staff section
 * contains copy-paste slash commands and its channel reference contains
 * paste-ready topics, so both drift as soon as a command is renamed or a link
 * moves. These tests run every documented command through the same validator
 * the /commands page uses and check every topic.
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { loadCommands } from "../src/commands/loader";
import { buildCatalog, clearCatalogCache, type CommandInfo } from "../src/web/catalog";
import { checkExample, parseExample } from "../src/web/commandExamples";
import { SUPPORT_SERVER_INVITE } from "../src/web/layout";

const SERVER_DOC = path.join(__dirname, "..", "server.md");

function readDoc(): string {
  // The regexes below assume LF; git checks the file out as CRLF on Windows.
  return fs.readFileSync(SERVER_DOC, "utf8").replace(/\r\n/g, "\n");
}

/** Lines that are a slash command invocation, not a website path mentioned in prose. */
function documentedCommands(): { line: string; lineNumber: number }[] {
  return readDoc()
    .split(/\r?\n/)
    .map((line, index) => ({ line: line.trim(), lineNumber: index + 1 }))
    .filter((entry) => /^\/[a-z][\w-]*(?:\s|$)/.test(entry.line));
}

/** The section 3 topic blocks: a `#channel` label line followed by a ```text fence. */
function topicBlocks(): { channel: string; topic: string }[] {
  const text = readDoc();
  const section = text.slice(text.indexOf("## 3. Channel reference"), text.indexOf("## 4. Getting help"));
  return [...section.matchAll(/^`(#[a-z0-9-]+)`\n```text\n([^]*?)\n```/gm)].map((m) => ({ channel: m[1], topic: m[2] }));
}

let catalog: CommandInfo[] = [];

before(async () => {
  await loadCommands();
  clearCatalogCache();
  catalog = buildCatalog();
});

test("server.md: every documented slash command matches the live definitions", () => {
  const entries = documentedCommands();
  assert.ok(entries.length >= 15, `only found ${entries.length} command lines; the parser may be broken`);
  for (const { line, lineNumber } of entries) {
    assert.notEqual(parseExample(line), null, `server.md:${lineNumber} cannot parse: ${line}`);
    assert.equal(checkExample(line, catalog), null, `server.md:${lineNumber}: ${line}`);
  }
});

test("server.md: retired command forms stay retired", () => {
  const documented = documentedCommands().map((entry) => entry.line);
  for (const retired of [
    "/logging setup",
    "/logging categories",
    "/automod exempt role",
    "/automod exempt channel",
    "/starboard channel:",
    "/welcome message message:",
    "/preset apply preset:",
  ]) {
    assert.ok(!documented.some((line) => line.startsWith(retired)), `server.md still documents "${retired}"`);
  }
});

test("server.md: covers joining, rules, every real channel, help, bugs, roles and links", () => {
  const text = readDoc();
  for (const heading of [
    "## 1. Joining and verifying",
    "## 2. Server rules",
    "## 3. Channel reference",
    "## 4. Getting help",
    "## 5. Reporting bugs and security issues",
    "## 7. Roles",
    "## 8. Links",
    "## 10. Staff notes: known gaps on the server",
  ]) {
    assert.ok(text.includes(heading), `missing "${heading}"`);
  }
  // The channels on the live server (read through the Discord API on 2026-11-29).
  for (const channel of ["verify", "moderator-only", "📜・rules", "📢・announcements", "🚀-getting-started", "🔗-links", "🗳️-topgg-votes",
    "💬-general", "🤖-bot-commands", "💡-suggestions", "📊-polls", "🎟️-open-a-ticket", "❓-setup-help"]) {
    assert.ok(text.includes(`#### \`${channel}\``), `${channel} has its own entry`);
  }
  for (const role of ["🛡️ Aegis Founder", "⚔️ Moderator", "🛠️ Support Team", "👤 Member", "AegisDeno"]) assert.ok(text.includes(`\`${role}\``), role);
  assert.match(text, /\d{4}-\d{2}-\d{2}/, "absolute dates");
});

test("server.md: links are current; old hosts appear only where the guide says they are retired", () => {
  const text = readDoc();
  assert.ok(text.includes(SUPPORT_SERVER_INVITE), "uses the production support invite");
  assert.ok(text.includes("https://aegis-d7af.fadehost.app/invite") && text.includes("https://aegis-d7af.fadehost.app/dashboard"));
  // Each paragraph or list item that names an old address has to say it is old.
  for (const part of text.split(/\n\n|\n(?=\s*(?:-|\d+\.)\s)/)) {
    if (!/fly\.dev|fly\.io|watispro1\/aegisdeno|HwTbCYC4PM/i.test(part)) continue;
    assert.match(part, /retired|expired|still|old|no longer/i, `old address used as if current: ${part}`);
  }
  assert.doesNotMatch(text, /Docker|self-host/i, "no self-hosting instructions");
});

test("server.md section 3: every channel topic is plain text under Discord's 1024-character limit", () => {
  const blocks = topicBlocks();
  assert.equal(blocks.length, 13, "one topic per channel");
  for (const { channel, topic } of blocks) {
    assert.ok(topic.length <= 1024, `${channel} topic is ${topic.length} characters`);
    assert.ok(!/[*_`]{2}|\[[^\]]+\]\(/.test(topic), `${channel} topic should be plain text`);
  }
});

test("server.md section 3: topics name only real commands and real Aegis links", () => {
  const known = new Set<string>();
  for (const cmd of catalog) {
    known.add(cmd.name);
    for (const sub of cmd.subcommands ?? []) known.add(`${cmd.name} ${sub.name}`);
  }
  const allowedLinks = /^https:\/\/(aegis-d7af\.fadehost\.app\/(|status|features|commands|docs|dashboard|dashboard\/changelog|changelog|invite|security|terms|privacy)|github\.com\/watispro1\/aegis-discord-bot|discord\.gg\/DkZUgm3q4F)$/;
  for (const { channel, topic } of topicBlocks()) {
    for (const m of topic.matchAll(/(?:^|[\s(])\/([a-z]+)(?: ([a-z]+))?/g)) {
      if (topic.slice(Math.max(0, m.index! - 30), m.index! + 1).includes("http")) continue;
      const full = m[2] && known.has(`${m[1]} ${m[2]}`) ? `${m[1]} ${m[2]}` : m[1];
      assert.ok(known.has(full), `${channel}: /${m[1]}${m[2] ? ` ${m[2]}` : ""} is not a command`);
    }
    for (const link of topic.match(/https?:\/\/[^\s,)]+/g) ?? []) {
      assert.match(link.replace(/[.]$/, ""), allowedLinks, `${channel}: unexpected link ${link}`);
    }
  }
});
