/**
 * server.md is the setup blueprint for the official support server, "Thalor
 * Support & Community". It contains copy-paste slash commands, paste-ready
 * channel topics, per-channel permission overwrites and the Thalor bot role's
 * permission list, all of which drift as soon as a command is renamed, a link
 * moves or the invite permissions change. These tests run every documented
 * command through the same validator the /commands page uses and check every
 * topic, channel entry and role.
 */
import { test, before } from "node:test";
import { PermissionsBitField } from "discord.js";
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

/** Text between two headings of server.md. */
function section(start: string, end: string): string {
  const text = readDoc();
  const from = text.indexOf(start);
  const to = text.indexOf(end, from + 1);
  assert.ok(from >= 0 && to > from, `cannot find section "${start}"`);
  return text.slice(from, to);
}

/** The section 5 topic blocks: a `#channel` label line followed by a ```text fence. */
function topicBlocks(): { channel: string; topic: string }[] {
  const section = sectionFive();
  return [...section.matchAll(/^`(#[a-z0-9-]+)`\n```text\n([^]*?)\n```/gm)].map((m) => ({ channel: m[1], topic: m[2] }));
}

function sectionFive(): string {
  return section("## 5. Categories and channels", "## 6. Where Thalor writes");
}

/** Every text and forum channel in the blueprint (voice channels have no topic). */
const TOPIC_CHANNELS = [
  "verify", "rules", "announcements", "getting-started", "links-and-faq", "changelog",
  "general", "bot-commands", "suggestions", "polls", "showcase",
  "open-a-ticket", "setup-help", "bug-reports", "feature-requests",
  "staff-chat", "staff-announcements", "appeals-review", "modmail", "bot-status",
  "mod-logs", "message-logs", "server-logs", "member-logs", "ticket-transcripts", "automod-logs",
];
const VOICE_CHANNELS = ["General", "Support Voice", "Staff Voice"];

/** The invite permissions integer from README.md and the website's invite link. */
const BOT_INVITE_PERMISSIONS = 1460691659830n;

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

test("server.md: is the blueprint for Thalor Support & Community, with every section", () => {
  const text = readDoc();
  assert.ok(text.startsWith("# Thalor Support & Community"), "title names the real server");
  assert.ok(text.includes("1572786815339991121"), "names the server ID");
  for (const heading of [
    "## 1. Overview",
    "## 2. Joining and verifying",
    "## 3. Server settings",
    "## 4. Roles",
    "## 5. Categories and channels",
    "## 6. Where Thalor writes: logs and staff tools",
    "## 7. Server rules",
    "## 8. Getting help and reporting bugs",
    "## 9. What exists today and what to create",
    "## 10. Setup checklist",
    "## 11. Links",
    "## 12. Checks after changing the server",
  ]) {
    assert.ok(text.includes(heading), `missing "${heading}"`);
  }
  // The old server is mentioned at most once, as unused.
  const old = text.split("AegisDeno Support Server").length - 1;
  assert.ok(old <= 1, `the old server is named ${old} times`);
  if (old === 1) assert.match(text, /AegisDeno Support Server"?,? is no longer used/);
  assert.match(text, /\d{4}-\d{2}-\d{2}/, "absolute dates");
});

test("server.md: every channel has an entry, and every text channel a permission table", () => {
  const five = sectionFive();
  for (const category of ["### 5.2 START HERE", "### 5.3 COMMUNITY", "### 5.4 SUPPORT CENTER", "### 5.5 VOICE", "### 5.6 STAFF", "### 5.7 LOGS"]) {
    assert.ok(five.includes(category), `missing category ${category}`);
  }
  // Six categories, each with its own overwrite table, plus one table or "synced" note per channel.
  const entries = [...five.matchAll(/^#### `([^`]+)`/gm)].map((m) => m[1]);
  for (const channel of [...TOPIC_CHANNELS, ...VOICE_CHANNELS]) {
    assert.ok(entries.some((e) => e === channel), `${channel} has its own entry`);
  }
  for (const entry of five.split(/^#### /m).slice(1)) {
    const name = entry.slice(0, entry.indexOf("\n"));
    assert.ok(/\| Role \| Allow \| Deny \|/.test(entry) || /synced with/i.test(entry), `${name} says its overwrites`);
    assert.match(entry, /\*\*Type:\*\*/, `${name} says its type`);
  }
  // Each category states its own overwrites before its channels.
  for (const block of five.split(/^### 5\.[2-7] /m).slice(1)) {
    const head = block.slice(0, block.indexOf("#### "));
    assert.match(head, /\| Role \| Allow \| Deny \|/, `category ${block.slice(0, 20)} has overwrites`);
    assert.match(head, /`@everyone` \| \| View/, `category ${block.slice(0, 20)} hides itself from @everyone`);
  }
});

test("server.md: forums let members post, and staff categories stay hidden", () => {
  const five = sectionFive();
  const entry = (name: string) => five.slice(five.indexOf(`#### \`${name}\``), five.indexOf("####", five.indexOf(`#### \`${name}\``) + 5));
  for (const forum of ["setup-help", "bug-reports", "feature-requests"]) {
    const text = entry(forum);
    assert.match(text, /\*\*Type:\*\* forum/, `${forum} is a forum`);
    assert.match(text, /\| `Member` \| View, Send, Send in Threads/, `${forum} lets members create posts and reply`);
  }
  for (const staff of ["### 5.6 STAFF", "### 5.7 LOGS"]) {
    const block = five.slice(five.indexOf(staff));
    assert.ok(!/^\| `Member` \|/m.test(block.slice(0, block.indexOf("#### "))), `${staff} gives Member nothing`);
  }
});

test("server.md: roles keep the real staff roles, and only the owner role has Administrator", () => {
  const roles = section("## 4. Roles", "## 5. Categories and channels");
  for (const role of ["Founder / Owner", "Lead Developer", "Head Moderator", "Moderator", "Trial Moderator", "Support Team",
    "AegisDeno", "Bots", "Server Booster", "Contributor", "Member"]) {
    assert.ok(roles.includes(`| \`${role}\` |`), `${role} is in the role table`);
  }
  for (const block of roles.split(/^#### /m).slice(1)) {
    const name = block.slice(1, block.indexOf("`", 1));
    const allowed = /\*\*Allowed:\*\*([^]*?)(?:\n- |\n\n|$)/.exec(block)?.[1] ?? "";
    if (name === "Founder / Owner") assert.match(allowed, /Administrator/);
    else assert.doesNotMatch(allowed, /Administrator/, `${name} must not have Administrator`);
  }
});

test("server.md: the Thalor role lists exactly the invite permissions", () => {
  const roles = section("#### `AegisDeno` (bot role)", "#### `Bots`");
  assert.ok(roles.includes(String(BOT_INVITE_PERMISSIONS)), "names the invite integer");
  const documented = [...roles.matchAll(/^\| [^|]+ \| `([A-Za-z]+)` \|$/gm)].map((m) => m[1]).sort();
  const expected = new PermissionsBitField(BOT_INVITE_PERMISSIONS).toArray().sort();
  assert.deepEqual(documented, expected);
  const readme = fs.readFileSync(path.join(__dirname, "..", "README.md"), "utf8");
  assert.ok(readme.includes(String(BOT_INVITE_PERMISSIONS)), "README still uses the same integer");
});

test("server.md: each log channel names what writes to it", () => {
  const six = section("## 6. Where Thalor writes", "## 7. Server rules");
  for (const channel of ["#mod-logs", "#message-logs", "#server-logs", "#member-logs", "#ticket-transcripts", "#automod-logs", "#modmail", "#appeals-review", "#bot-status"]) {
    assert.ok(six.includes(`| \`${channel}\` |`), `${channel} is in the mapping table`);
  }
  for (const line of ["/logging channel channel:#mod-logs", "/ticket settings log_channel:#ticket-transcripts", "/modmail setup channel:#modmail", "/verify setup channel:#verify verified_role:@Member"]) {
    assert.ok(six.includes(line), `section 6 runs ${line}`);
  }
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

test("server.md section 5: every channel topic is plain text under Discord's 1024-character limit", () => {
  const blocks = topicBlocks();
  assert.deepEqual(blocks.map((b) => b.channel), TOPIC_CHANNELS.map((c) => `#${c}`), "one topic per text or forum channel, in order");
  for (const { channel, topic } of blocks) {
    assert.ok(topic.length <= 1024, `${channel} topic is ${topic.length} characters`);
    assert.ok(!/[*_`]{2}|\[[^\]]+\]\(/.test(topic), `${channel} topic should be plain text`);
  }
});

test("server.md section 5: topics name only real commands and real Thalor links", () => {
  const known = new Set<string>();
  for (const cmd of catalog) {
    known.add(cmd.name);
    for (const sub of cmd.subcommands ?? []) known.add(`${cmd.name} ${sub.name}`);
  }
  const allowedLinks = /^https:\/\/(aegis-d7af\.fadehost\.app\/(|status|features|commands|docs|dashboard|dashboard\/changelog|changelog|invite|security|terms|privacy)|github\.com\/watispro1\/MythicalPluginMk3|discord\.gg\/kyRXD5S89N)$/;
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
