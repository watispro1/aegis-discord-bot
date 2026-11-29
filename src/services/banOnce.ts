/**
 * Ban a user once even when two moderators (or /ban and the dashboard) confirm
 * at the same moment. Bans of one user in one server run one at a time in this
 * process, and each checks Discord's ban list first, so the second one sees the
 * first ban and records no second case or appeal code.
 */
import { serializeByKey } from "../utils/keyedQueue";

export interface BanGuild {
  id: string;
  bans: { fetch(userId: string): Promise<unknown> };
}

export type BanOnceResult<T> = { ok: true; value: T } | { ok: false; reason: "already_banned" };

/** Runs `ban` only when the user is not banned yet; `ban` does the Discord call (and anything that must come before it). */
export async function banOnce<T>(guild: BanGuild, userId: string, ban: () => Promise<T>): Promise<BanOnceResult<T>> {
  let result: BanOnceResult<T> = { ok: false, reason: "already_banned" };
  await serializeByKey(`ban:${guild.id}:${userId}`, async () => {
    if (await guild.bans.fetch(userId).catch(() => null)) return;
    result = { ok: true, value: await ban() };
  });
  return result;
}
