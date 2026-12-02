"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ActivityThrottle = exports.NON_TICKET_RECHECK_MS = exports.TICKET_TOUCH_INTERVAL_MS = void 0;
exports.touchTicketActivity = touchTicketActivity;
/**
 * Keeps an open ticket's `lastActivityAt` current for the inactivity auto-close
 * without writing to MongoDB on every message.
 *
 * Auto-close works in hours, so one write per ticket channel per minute is
 * plenty. Channels that turned out not to be open tickets are remembered for a
 * while too, so ordinary chat channels cost one cheap write every few minutes
 * instead of one per message. A ticket gets a brand-new channel, so a channel
 * never becomes a ticket after being seen as a non-ticket.
 */
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
exports.TICKET_TOUCH_INTERVAL_MS = 60_000;
exports.NON_TICKET_RECHECK_MS = 10 * 60_000;
const MAX_TRACKED_CHANNELS = 20_000;
/** Pure throttle: decides whether a channel's activity should be written now. */
class ActivityThrottle {
    intervalMs;
    idleMs;
    maxEntries;
    nextWriteAt = new Map();
    constructor(intervalMs = exports.TICKET_TOUCH_INTERVAL_MS, idleMs = exports.NON_TICKET_RECHECK_MS, maxEntries = MAX_TRACKED_CHANNELS) {
        this.intervalMs = intervalMs;
        this.idleMs = idleMs;
        this.maxEntries = maxEntries;
    }
    /** True when a write is due; reserves the slot so concurrent messages don't also write. */
    shouldWrite(channelId, now) {
        const due = this.nextWriteAt.get(channelId);
        if (due !== undefined && now < due)
            return false;
        this.set(channelId, now + this.intervalMs);
        return true;
    }
    /** Record the write's outcome: a channel with no open ticket is skipped for longer. */
    settle(channelId, matchedTicket, now) {
        this.set(channelId, now + (matchedTicket ? this.intervalMs : this.idleMs));
    }
    /** Forget a channel, e.g. when its ticket closes. */
    forget(channelId) {
        this.nextWriteAt.delete(channelId);
    }
    get size() {
        return this.nextWriteAt.size;
    }
    set(channelId, at) {
        this.nextWriteAt.delete(channelId);
        this.nextWriteAt.set(channelId, at);
        if (this.nextWriteAt.size > this.maxEntries) {
            const oldest = this.nextWriteAt.keys().next().value;
            if (oldest !== undefined)
                this.nextWriteAt.delete(oldest);
        }
    }
}
exports.ActivityThrottle = ActivityThrottle;
const throttle = new ActivityThrottle();
function touchTicketActivity(guildId, channelId, now = Date.now()) {
    if (!throttle.shouldWrite(channelId, now))
        return;
    mongo_1.TicketModel.updateOne({ channelId, guildId, status: "open" }, { $set: { lastActivityAt: new Date(now) } })
        .then((res) => throttle.settle(channelId, res.matchedCount > 0, Date.now()))
        .catch((err) => {
        throttle.forget(channelId);
        logger_1.logger.debug(`Ticket activity write failed for channel ${channelId}:`, err);
    });
}
