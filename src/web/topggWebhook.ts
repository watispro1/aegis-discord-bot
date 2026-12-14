/**
 * The top.gg vote webhook: POST /webhooks/topgg (and the older
 * /api/topgg/webhook, so a listing still pointing there keeps working).
 *
 * - 503 until TOPGG_WEBHOOK_AUTH is set; 401 unless the Authorization header
 *   matches it (constant-time).
 * - "test" votes (top.gg's Test button) are acknowledged and logged only.
 * - An upvote is recorded once: a redelivery of the same vote answers 200
 *   and changes nothing. A storage failure answers 500 so top.gg retries.
 * - The voter gets a thank-you DM, best effort and after the response.
 */
import express, { type Express, type Request, type Response } from "express";
import { logger } from "../utils/logger";
import { secretMatches } from "./securityHeaders";
import {
  DUPLICATE_WINDOW_MS,
  parseWebhookVote,
  perkAmount,
  thanksMessage,
  voteStore,
  votePerkConfig,
  type VotePerkConfig,
  type VoteStore,
} from "../services/topggVotes";

export const TOPGG_WEBHOOK_PATHS = ["/webhooks/topgg", "/api/topgg/webhook"] as const;

export interface TopggWebhookDeps {
  /** Sends the thank-you DM; omit to send none. */
  sendDm?: (userId: string, content: string) => Promise<unknown>;
  store?: () => VoteStore;
  perk?: () => VotePerkConfig;
  now?: () => number;
  secret?: () => string | undefined;
}

export function topggWebhookHandler(deps: TopggWebhookDeps = {}) {
  const store = deps.store ?? voteStore;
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
    const perk = perkAmount(perkCfg(), vote.weekend);
    let outcome: "recorded" | "duplicate";
    try {
      outcome = await store().record(
        vote.userId,
        new Date(at),
        vote.weekend,
        perk,
        DUPLICATE_WINDOW_MS,
      );
    } catch (err) {
      logger.error("top.gg webhook: could not store the vote for user " + vote.userId + ".", err);
      res.status(500).json({ error: "storage_failed" });
      return;
    }
    logger.info(
      "top.gg vote: user " +
        vote.userId +
        ", weekend " +
        vote.weekend +
        (outcome === "duplicate" ? " (repeat delivery, ignored)" : "") +
        ".",
    );
    res.json({ status: "ok", duplicate: outcome === "duplicate" });
    if (outcome === "recorded" && deps.sendDm) {
      void deps
        .sendDm(vote.userId, thanksMessage(perk, at))
        .catch((err) => logger.debug("top.gg webhook: thank-you DM not delivered.", err));
    }
  };
}

/** Registers the webhook on both paths with a 16 KB JSON body limit. */
export function registerTopggWebhook(app: Express, deps: TopggWebhookDeps = {}): void {
  const handler = topggWebhookHandler(deps);
  for (const path of TOPGG_WEBHOOK_PATHS) {
    app.post(path, express.json({ limit: "16kb" }), (req, res, next) => {
      handler(req, res).catch(next);
    });
  }
}
