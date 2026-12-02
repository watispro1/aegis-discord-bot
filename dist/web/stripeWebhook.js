"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STRIPE_WEBHOOK_PATH = void 0;
exports.registerStripeWebhook = registerStripeWebhook;
/**
 * POST /api/stripe/webhook: Stripe Billing notifications for Aegis Premium.
 *
 * The body is read raw (never JSON-parsed first) because the signature covers
 * the exact bytes. Order: signature check, parse, idempotent apply.
 * Without STRIPE_WEBHOOK_SECRET the route answers 503 so Stripe retries later.
 */
const express_1 = __importDefault(require("express"));
const logger_1 = require("../utils/logger");
const stripe_1 = require("../config/stripe");
const stripeSignature_1 = require("../services/stripeSignature");
const premiumState_1 = require("../services/premiumState");
const premium_1 = require("../services/premium");
exports.STRIPE_WEBHOOK_PATH = "/api/stripe/webhook";
/** Stripe events are a few KB; anything far larger is not from Stripe. */
const WEBHOOK_BODY_LIMIT = "256kb";
function registerStripeWebhook(app, deps = {}) {
    const raw = express_1.default.raw({ type: () => true, limit: WEBHOOK_BODY_LIMIT });
    app.post(exports.STRIPE_WEBHOOK_PATH, raw, async (req, res) => {
        res.setHeader("Cache-Control", "no-store");
        const secret = (deps.secret ?? stripe_1.stripeWebhookSecret)();
        if (!secret) {
            res.status(503).json({ error: "webhook_not_configured" });
            return;
        }
        const body = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
        const nowMs = deps.now?.() ?? Date.now();
        const sigHeader = req.headers["stripe-signature"];
        const check = (0, stripeSignature_1.verifyStripeSignature)(body, sigHeader, secret, nowMs);
        if (!check.ok) {
            logger_1.logger.warn(`Stripe webhook rejected: ${check.reason}`);
            res.status(check.reason === "missing" || check.reason === "malformed" ? 400 : 401).json({ error: "invalid_signature" });
            return;
        }
        let event;
        try {
            event = (0, premiumState_1.parseStripeEvent)(JSON.parse(body.toString("utf8")));
        }
        catch {
            event = null;
        }
        if (!event) {
            res.status(400).json({ error: "unparseable_event" });
            return;
        }
        try {
            const result = await (0, premium_1.handleStripeEvent)(event, deps.store, nowMs);
            res.status(200).json({ received: true, outcome: result.outcome });
        }
        catch (err) {
            logger_1.logger.error(`Stripe webhook processing failed for event ${event.eventId}:`, err);
            res.status(500).json({ error: "processing_failed" });
        }
    });
}
