/**
 * Where release posts go. RELEASE_ANNOUNCE_CHANNEL_ID picks the channel ("off"
 * turns posting off). Unset, Thalor looks for a channel named "changelog" in
 * the Thalor support server, which only the official bot is in.
 */
const SNOWFLAKE = /^\d{17,20}$/;

/** "Thalor Support & Community". */
export const SUPPORT_GUILD_ID = "1572786815339991121";
/** Channel name looked up in the support server when no channel is configured. */
export const DEFAULT_CHANNEL_NAME = "changelog";

export type AnnounceTarget =
  | { kind: "off" }
  | { kind: "channel"; channelId: string }
  | { kind: "lookup"; guildId: string; name: string };

export interface AnnounceConfig {
  target: AnnounceTarget;
  pingRoleId: string | null;
}

/** Read the two environment variables. Invalid values are rejected at startup by the env check. */
export function announceConfig(env: Record<string, string | undefined> = process.env): AnnounceConfig {
  const raw = (env.RELEASE_ANNOUNCE_CHANNEL_ID ?? "").trim();
  const role = (env.RELEASE_ANNOUNCE_ROLE_ID ?? "").trim();
  const pingRoleId = SNOWFLAKE.test(role) ? role : null;
  if (raw.toLowerCase() === "off") return { target: { kind: "off" }, pingRoleId };
  if (SNOWFLAKE.test(raw)) return { target: { kind: "channel", channelId: raw }, pingRoleId };
  return { target: { kind: "lookup", guildId: SUPPORT_GUILD_ID, name: DEFAULT_CHANNEL_NAME }, pingRoleId };
}

/** The channel to use from a server's channels: an exact name match, text or announcement only. */
export function pickNamedChannel<T extends { id: string; name: string; postable: boolean }>(channels: Iterable<T>, name: string): T | null {
  for (const c of channels) if (c.postable && c.name === name) return c;
  return null;
}
