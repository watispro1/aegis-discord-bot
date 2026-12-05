/**
 * Syncs FRAMEWORK_CHANGELOG.md from the installed MythicalPluginMk3 package
 * (or from GitHub when --remote is passed).
 */
import { copyFileSync, existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(__dirname, "..");
const TARGET = join(ROOT, "FRAMEWORK_CHANGELOG.md");
const LOCAL_SOURCE = join(ROOT, "node_modules", "mythicalpluginmk3", "CHANGELOG.md");
const REMOTE_URL = "https://raw.githubusercontent.com/watispro1/MythicalPluginMk3/main/CHANGELOG.md";

async function main(): Promise<void> {
  const remote = process.argv.includes("--remote");
  if (!remote && existsSync(LOCAL_SOURCE)) {
    copyFileSync(LOCAL_SOURCE, TARGET);
    console.log(`Synced FRAMEWORK_CHANGELOG.md from ${LOCAL_SOURCE}`);
    return;
  }
  const res = await fetch(REMOTE_URL);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${REMOTE_URL}: ${res.status} ${res.statusText}`);
  }
  const text = await res.text();
  writeFileSync(TARGET, text, "utf8");
  console.log(`Synced FRAMEWORK_CHANGELOG.md from ${REMOTE_URL}`);
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
