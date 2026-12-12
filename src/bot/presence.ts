/**
 * The bot's presence (the line under its name in the member list). It
 * alternates every PRESENCE_ROTATE_MS between the server and member counts
 * and a help line with the support server link, so people who see Thalor
 * somewhere learn how to start. Re-sending it every minute also keeps it from
 * being dropped (Discord forgets a presence that is not refreshed).
 */
import {
  ActivityType,
  PresenceUpdateStatus,
  type ActivitiesOptions,
  type Client,
} from "discord.js";
import { supportServerUrl } from "../config/links";
import { logger } from "../utils/logger";

/** How often the presence changes to the next line. */
export const PRESENCE_ROTATE_MS = 60_000;

/** "https://discord.gg/abc" -> "discord.gg/abc": short enough for a status line. */
export function shortLink(url: string): string {
  return url.replace(/^https?:\/\//i, "").replace(/\/+$/, "");
}

/**
 * The activity for one tick: even ticks show counts, odd ticks the help line.
 * Discord shows one activity, so only one is sent.
 */
export function presenceActivity(
  tick: number,
  counts: { guilds: number; members: number },
  supportUrl: string,
): ActivitiesOptions {
  if (tick % 2 === 1) {
    const link = shortLink(supportUrl);
    return {
      name: "help",
      type: ActivityType.Custom,
      state: `Use /help · Support: ${link}`.slice(0, 128),
    };
  }
  const servers =
    counts.guilds === 1 ? "1 server" : `${counts.guilds.toLocaleString("en-US")} servers`;
  const members = counts.members > 0 ? ` · ${counts.members.toLocaleString("en-US")} members` : "";
  return { name: `${servers}${members}`, type: ActivityType.Watching };
}

/** Sends the presence for `tick`; never throws. */
export function applyPresence(c: Client, tick: number): void {
  if (!c.user) return;
  const guilds = c.guilds.cache.size;
  const members = c.guilds.cache.reduce((acc, g) => acc + (g.memberCount ?? 0), 0);
  try {
    c.user.setPresence({
      activities: [presenceActivity(tick, { guilds, members }, supportServerUrl())],
      status: PresenceUpdateStatus.Online,
    });
  } catch (err) {
    logger.warn("Could not set presence:", err);
  }
}

/** Sets the presence now and rotates it every PRESENCE_ROTATE_MS. Returns a stop function. */
export function startPresenceRotation(client: Client, everyMs = PRESENCE_ROTATE_MS): () => void {
  let tick = 0;
  if (client.isReady()) applyPresence(client, tick);
  const timer = setInterval(() => {
    tick++;
    if (client.isReady()) applyPresence(client, tick);
  }, everyMs);
  timer.unref?.();
  return () => clearInterval(timer);
}
