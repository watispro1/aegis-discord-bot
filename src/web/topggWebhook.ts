/**
 * The top.gg vote webhook: POST /webhooks/topgg (and the older
 * /api/topgg/webhook, deprecated: it keeps working, and the first hit after a
 * start logs one warning so the listing can be moved).
 *
 * - 503 until TOPGG_WEBHOOK_AUTH is set; 401 unless the Authorization header
 *   matches it (constant-time).
 * - "test" votes (top.gg's Test button) are acknowledged and logged only.
 * - An upvote is recorded once: a redelivery of the same vote answers 200
 *   and changes nothing. A storage failure answers 500 so top.gg retries.
 * - After the response, best effort: the next vote reminder is scheduled (if
 *   the voter turned reminders on) and the voter gets a thank-you DM with the
 *   bonus, how to claim it, and their streak.
 */
import express, { type Express, type Request, type Response } from "express";
import { logger } from "../utils/logger";
import { secretMatches } from "./securityHeaders";
import {
  DUPLICATE_WINDOW_MS,
  buildVote,
  parseWebhookVote,
  voteStore,
  votePerkConfig,
  type RecordOutcome,
  type VotePerkConfig,
  type VoteStore,
} from "../services/topggVotes";
import { reminderDueAt, reminderStore, type ReminderStore } from "../services/topggReminders";
import { thanksMessage } from "../services/topggVoteText";

export const TOPGG_WEBHOOK_PATH = "/webhooks/topgg";
/** Deprecated alias, kept so a listing still pointing here keeps working. */
export const TOPGG_LEGACY_WEBHOOK_PATH = "/api/topgg/webhook";
export const TOPGG_WEBHOOK_PATHS = [TOPGG_WEBHOOK_PATH, TOPGG_LEGACY_WEBHOOK_PATH] as const;

export interface TopggWebhookDeps {
  /** Sends the thank-you DM; omit to send none. */
  sendDm?: (userId: string, content: string) => Promise<unknown>;
  store?: () => VoteStore;
  reminders?: () => ReminderStore;
  /** Where the legacy-path deprecation warning goes (default: logger.warn). */
  warn?: (message: string) => void;
  perk?: () => VotePerkConfig;
  now?: () => number;
  secret?: () => string | undefined;
}

export function topggWebhookHandler(deps: TopggWebhookDeps = {}) {
  const store = deps.store ?? voteStore;
  const reminders = deps.reminders ?? reminderStore;
  const perkCfg = deps.perk ?? (() => votePerkConfig());
  const now = deps.now ?? Date.now;
  const secret = deps.secret ?? (() => process.env.TOPGG_WEBHOOK_AUTH);

  return async (req: Request, res: Response): Promise<void> => {
    res.setHeader("Cache-Control", "no-store");
    const auth = (secret() ?? "").trim();
    if (!auth) {
      logger.warn("top.gg webhook: rejected because TOPGG_WEBHOOK_AUTH is not set.");
      res.status(503).json({ error: "webhook_not_configured" });
      return;
    }
    if (!secretMatches(req.headers.authorization, auth)) {
      res.status(401).json({ error: "unauthorized" });
      return;
    }
    const vote = parseWebhookVote(req.body);
    if (vote.kind === "invalid") {
      res.status(400).json({ error: "invalid_vote", reason: vote.reason });
      return;
    }
    if (vote.kind === "test") {
      logger.info(
        "top.gg webhook: test vote received" +
          (vote.userId ? " for user " + vote.userId : "") +
          ".",
      );
      res.json({ status: "ok", test: true });
      return;
    }
    const at = now();
    const cfg = perkCfg();
    let recorded: RecordOutcome;
    try {
      recorded = await store().record(vote.userId, new Date(at), DUPLICATE_WINDOW_MS, (prev) =>
        buildVote(prev, at, vote.weekend, cfg),
      );
    } catch (err) {
      logger.error("top.gg webhook: could not store the vote for user " + vote.userId + ".", err);
      res.status(500).json({ error: "storage_failed" });
      return;
    }
    const duplicate = recorded.outcome === "duplicate";
    logger.info(
      "top.gg vote: user " +
        vote.userId +
        ", weekend " +
        vote.weekend +
        (recorded.outcome === "recorded" ? ", streak " + recorded.record.streak : "") +
        (duplicate ? " (repeat delivery, ignored)" : "") +
        ".",
    );
    res.json({ status: "ok", duplicate });
    if (recorded.outcome === "recorded")
      void afterVote(recorded.record.userId, recorded.record, at);
  };

  async function afterVote(
    userId: string,
    record: { perkAmount: number; streak: number },
    at: number,
  ): Promise<void> {
    const reminderOn = await reminders()
      .voted(userId, reminderDueAt(at), new Date(at))
      .catch((err: unknown) => {
        logger.debug("top.gg webhook: could not schedule the vote reminder.", err);
        return false;
      });
    if (!deps.sendDm) return;
    await deps
      .sendDm(userId, thanksMessage(record, reminderOn, at))
      .catch((err: unknown) => logger.debug("top.gg webhook: thank-you DM not delivered.", err));
  }
}

let legacyWarned = false;

/** Tests reset the once-per-process deprecation warning. */
export function resetLegacyWebhookWarning(): void {
  legacyWarned = false;
}

/** Registers the webhook on both paths with a 16 KB JSON body limit. */
export function registerTopggWebhook(app: Express, deps: TopggWebhookDeps = {}): void {
  const handler = topggWebhookHandler(deps);
  const warn = deps.warn ?? ((message: string) => logger.warn(message));
  for (const path of TOPGG_WEBHOOK_PATHS) {
    app.post(path, express.json({ limit: "16kb" }), (req, res, next) => {
      if (path === TOPGG_LEGACY_WEBHOOK_PATH && !legacyWarned) {
        legacyWarned = true;
        warn(
          "top.gg webhook: a vote arrived at the deprecated " +
            TOPGG_LEGACY_WEBHOOK_PATH +
            ". It still works; set the webhook URL on top.gg to " +
            TOPGG_WEBHOOK_PATH +
            " instead. (Logged once per start.)",
        );
      }
      handler(req, res).catch(next);
    });
  }
}
