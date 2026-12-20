/**
 * Posts Thalor's server count to top.gg: once when the bot is ready, then
 * about every 30 minutes. Off (one log line) when TOPGG_TOKEN is unset.
 *
 * A 429 waits for the Retry-After top.gg sends; other failures back off
 * exponentially up to the normal interval. Each request times out after 15
 * seconds. Nothing here throws: a failed post is logged and the next one is
 * scheduled. initTopGG also starts the vote-reminder scan (topggReminders.ts).
 */
import type { Client } from "discord.js";
import { logger } from "../utils/logger";
import { initVoteReminders, reminderMessage, stopVoteReminders } from "./topggReminders";
import { voteUrl } from "./topggVotes";

export const POST_INTERVAL_MS = 30 * 60 * 1000;
const FIRST_RETRY_MS = 60 * 1000;
const MAX_RETRY_AFTER_MS = 2 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 15_000;

type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body: string; signal?: AbortSignal },
) => Promise<{ ok: boolean; status: number; headers: { get(name: string): string | null } }>;

export interface StatsPayload {
  server_count: number;
  shard_id?: number;
  shard_count?: number;
}

export type PostResult =
  | { ok: true }
  | { ok: false; status: number; retryAfterMs: number | null }
  | { ok: false; status: 0; error: string };

/** The stats body; shard fields only when the bot runs sharded. */
export function statsPayload(
  serverCount: number,
  shard?: { id: number; count: number } | null,
): StatsPayload {
  const body: StatsPayload = { server_count: Math.max(0, Math.floor(serverCount)) };
  if (shard && shard.count > 1) {
    body.shard_id = shard.id;
    body.shard_count = shard.count;
  }
  return body;
}

/** Retry-After in ms (seconds or an HTTP date), capped; null when absent or unreadable. */
export function retryAfterMs(header: string | null, now = Date.now()): number | null {
  if (!header) return null;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(ms) || ms < 0) return null;
  return Math.min(MAX_RETRY_AFTER_MS, Math.ceil(ms));
}

/** One POST to top.gg. Never throws. */
export async function postStats(
  fetchImpl: FetchLike,
  token: string,
  botId: string,
  body: StatsPayload,
): Promise<PostResult> {
  try {
    const res = await fetchImpl("https://top.gg/api/bots/" + encodeURIComponent(botId) + "/stats", {
      method: "POST",
      headers: { Authorization: token, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (res.ok) return { ok: true };
    return {
      ok: false,
      status: res.status,
      retryAfterMs: retryAfterMs(res.headers.get("retry-after")),
    };
  } catch (err) {
    return { ok: false, status: 0, error: err instanceof Error ? err.name : "error" };
  }
}

/** Delay before the next post: the interval after success, Retry-After on 429, otherwise exponential backoff. */
export function nextDelay(result: PostResult, failures: number): number {
  if (result.ok) return POST_INTERVAL_MS;
  if ("retryAfterMs" in result && result.status === 429)
    return Math.max(FIRST_RETRY_MS, result.retryAfterMs ?? FIRST_RETRY_MS * 5);
  // A refused token (401/403) will not fix itself soon; try again on the normal schedule.
  if (result.status === 401 || result.status === 403) return POST_INTERVAL_MS;
  return Math.min(POST_INTERVAL_MS, FIRST_RETRY_MS * 2 ** Math.max(0, failures - 1));
}

export interface StatsPosterDeps {
  token: string | undefined;
  botId: () => string | null;
  serverCount: () => number;
  shard?: () => { id: number; count: number } | null;
  fetchImpl?: FetchLike;
  setTimer?: (fn: () => void, ms: number) => { unref?: () => void };
  clearTimer?: (t: unknown) => void;
}

export interface StatsPoster {
  stop(): void;
  runOnce(): Promise<PostResult | null>;
}

/** Starts posting (returns null and logs once when there is no token). */
export function startStatsPoster(deps: StatsPosterDeps): StatsPoster | null {
  const token = (deps.token ?? "").trim();
  if (!token) {
    logger.info("top.gg: TOPGG_TOKEN is not set, so server-count posting is off.");
    return null;
  }
  const fetchImpl = deps.fetchImpl ?? (fetch as unknown as FetchLike);
  const setTimer = deps.setTimer ?? ((fn, ms) => setTimeout(fn, ms));
  const clearTimer = deps.clearTimer ?? ((t) => clearTimeout(t as ReturnType<typeof setTimeout>));
  let failures = 0;
  let timer: unknown = null;
  let stopped = false;

  const runOnce = async (): Promise<PostResult | null> => {
    const botId = deps.botId();
    if (!botId) return null;
    const body = statsPayload(deps.serverCount(), deps.shard?.() ?? null);
    const result = await postStats(fetchImpl, token, botId, body);
    if (result.ok) {
      if (failures > 0)
        logger.info("top.gg: server count posted again after " + failures + " failed attempt(s).");
      else logger.debug("top.gg: posted " + body.server_count + " server(s).");
      failures = 0;
    } else {
      failures++;
      logger.warn(
        "top.gg: server count post failed (" +
          (result.status || ("error" in result ? result.error : "network")) +
          "), attempt " +
          failures +
          ".",
      );
    }
    return result;
  };

  const loop = async (): Promise<void> => {
    if (stopped) return;
    const result = await runOnce().catch(() => null);
    if (stopped) return;
    const delay = result ? nextDelay(result, failures) : FIRST_RETRY_MS;
    const t = setTimer(() => void loop(), delay);
    t.unref?.();
    timer = t;
  };

  void loop();
  return {
    stop() {
      stopped = true;
      if (timer) clearTimer(timer);
      timer = null;
    },
    runOnce,
  };
}

let active: StatsPoster | null = null;

/**
 * Called from the ready handler (src/main.ts already calls it). Starts the
 * server-count poster and the vote-reminder scan, so reminders need no line of
 * their own in main.ts. Safe to call twice (the old poster and scan are stopped).
 */
export function initTopGG(client: Client): void {
  stopTopGG();
  initVoteReminders((userId) =>
    client.users.send(userId, {
      content: reminderMessage(voteUrl(client.user?.id ?? process.env.DISCORD_APPLICATION_ID ?? "")),
      allowedMentions: { parse: [] },
    }),
  );
  active = startStatsPoster({
    token: process.env.TOPGG_TOKEN,
    botId: () => client.user?.id ?? null,
    serverCount: () => client.guilds.cache.size,
    shard: () => {
      const ids = client.shard?.ids;
      const count = client.shard?.count ?? 1;
      return ids && ids.length === 1 && count > 1 ? { id: ids[0]!, count } : null;
    },
  });
}

/**
 * Stops the server-count poster and the vote-reminder scan. Both timers are
 * unref'd, so a process exit never waits on them; this is for an orderly
 * shutdown (to be called from main.ts's shutdown steps once that is approved).
 */
export function stopTopGG(): void {
  active?.stop();
  active = null;
  stopVoteReminders();
}
