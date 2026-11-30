/**
 * Dashboard polish from 2026-11-30 (toasts, link arrows, stat labels, copy
 * buttons) and the command loader no longer skipping developer helpers.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { dashboardAppScript } from "../src/web/dashboard/clientApp";
import { styles } from "../src/web/theme";
import { healthTiles, statCard } from "../src/web/dashboard/views/overviewHero";
import { commands, loadCommands } from "../src/commands/loader";
import { logger } from "../src/utils/logger";

test("a success toast goes as soon as the page is used; an error toast stays until dismissed or timed out", () => {
  const s = dashboardAppScript;
  assert.match(s, /if \(bad\) return;/);
  for (const evt of ["pointerdown", "focusin", "keydown"]) {
    assert.ok(s.includes(`doc.addEventListener('${evt}', onUse, true)`), evt);
    assert.ok(s.includes(`doc.removeEventListener('${evt}', onUse, true)`), `${evt} listener is removed again`);
  }
  assert.match(s, /t\.contains\(e\.target\)/, "clicking the toast itself (its close button) is not a page use");
  assert.ok(!s.includes("${"), "no template literals in client scripts");
  assert.match(styles, /\.toast-region \{[^}]*width: min\(22rem/);
});

test("link arrows can't wrap onto a line of their own", () => {
  const tiles = healthTiles("800000000000000001", { missingBotPermissions: ["Manage Server"], reinviteUrl: "https://discord.com/oauth2/authorize?x=1" } as never, [], null);
  assert.match(tiles, /Approve them on Discord&nbsp;<span aria-hidden="true">&rarr;<\/span><\/a>/);
});

test("overview stat labels keep one line and say the full label on hover", () => {
  assert.match(statCard("Automod hits, 7 days", 14, { icon: "automod" }), /<dt title="Automod hits, 7 days">/);
  assert.match(styles, /\.app-body \.ov-stats \.stat dt \{ display: block; white-space: nowrap;/);
  assert.match(styles, /\.app-body \.ov-stats \.stat-ico \{ position: absolute;/);
  assert.match(styles, /@media \(min-width: 1400px\) \{ \.app-body \.app-content \.ov-stats \{ grid-template-columns: repeat\(6/);
});

test("copy buttons sit beside their ID without stretching the row", () => {
  assert.match(styles, /\.app-body \.btn\.copy-id \{[^}]*min-height: 24px; margin: -\.2rem \.35rem -\.2rem \.2rem;/);
});

test("every file directly in a command folder is a command, so the loader skips none", async () => {
  const skipped: string[] = [];
  const warn = logger.warn;
  logger.warn = (msg: unknown, ...rest: unknown[]) => {
    if (String(msg).startsWith("Skipping invalid command module")) skipped.push(String(msg));
    return warn.call(logger, msg as string, ...rest);
  };
  try {
    await loadCommands();
  } finally {
    logger.warn = warn;
  }
  assert.deepEqual(skipped, []);
  assert.ok(commands.has("developer"), "/developer still loads its premium-grant, automod-stats and announce-release helpers");
  const dev = readdirSync(join(__dirname, "..", "src", "commands", "developer")).filter(f => f.endsWith(".ts")).sort();
  assert.deepEqual(dev, ["developer.ts", "sync.ts"]);
});
