"use strict";
/**
 * In-memory rate state for automod: the message-rate (spam) counter and the
 * per-member penalty cooldown. Both are bounded by size and sweep idle
 * members out over time.
 */
Object.defineProperty(exports, "__esModule", { value: true });
exports.PenaltyCooldown = exports.AUTOMOD_PENALTY_COOLDOWN_MS = exports.SlidingWindowCounter = void 0;
/**
 * Counts events per key inside a sliding window.
 *
 * The old tracker scanned every key on every message once it held more than
 * 5,000 members, so in a busy server each message cost a full pass over the
 * map. This one sweeps at most once per `sweepEveryMs` and caps the map size
 * by dropping the least recently used keys.
 */
class SlidingWindowCounter {
    maxKeys;
    sweepEveryMs;
    maxWindowMs;
    hits = new Map();
    lastSweep = 0;
    constructor(maxKeys = 10_000, sweepEveryMs = 60_000, 
    /** Longest window any caller uses; entries older than this are always stale. */
    maxWindowMs = 10 * 60_000) {
        this.maxKeys = maxKeys;
        this.sweepEveryMs = sweepEveryMs;
        this.maxWindowMs = maxWindowMs;
    }
    /** Record one event and return how many fall inside the last `windowMs` (this one included). */
    record(key, windowMs, now = Date.now()) {
        this.sweep(now);
        const since = now - windowMs;
        const list = (this.hits.get(key) ?? []).filter((t) => t > since);
        list.push(now);
        // Re-insert so Map order stays least-recently-used first.
        this.hits.delete(key);
        this.hits.set(key, list);
        while (this.hits.size > this.maxKeys) {
            const oldest = this.hits.keys().next().value;
            if (oldest === undefined)
                break;
            this.hits.delete(oldest);
        }
        return list.length;
    }
    get size() {
        return this.hits.size;
    }
    sweep(now) {
        if (now - this.lastSweep < this.sweepEveryMs)
            return;
        this.lastSweep = now;
        const cutoff = now - this.maxWindowMs;
        for (const [key, list] of this.hits) {
            if (!list.length || list[list.length - 1] <= cutoff)
                this.hits.delete(key);
        }
    }
}
exports.SlidingWindowCounter = SlidingWindowCounter;
/** How long after a warn or timeout automod only deletes, without punishing again. */
exports.AUTOMOD_PENALTY_COOLDOWN_MS = 60_000;
/**
 * Stops one burst from becoming many penalties.
 *
 * Once a member crossed the spam threshold, every further message in the
 * window tripped the rule again: ten quick messages gave ten warnings (and,
 * through escalation, could reach a ban in seconds), ten timeout cases and ten
 * log embeds. Now the first hit punishes and logs; hits within the cooldown are
 * still deleted, but they neither punish nor post, and the next log entry says
 * how many were folded in.
 */
class PenaltyCooldown {
    cooldownMs;
    maxKeys;
    sweepEveryMs;
    idleMs;
    state = new Map();
    lastSweep = 0;
    constructor(cooldownMs = exports.AUTOMOD_PENALTY_COOLDOWN_MS, maxKeys = 10_000, sweepEveryMs = 60_000, 
    /** How long after its cooldown ended an entry is kept (to fold suppressed hits into the next log entry). */
    idleMs = 10 * 60_000) {
        this.cooldownMs = cooldownMs;
        this.maxKeys = maxKeys;
        this.sweepEveryMs = sweepEveryMs;
        this.idleMs = idleMs;
    }
    decide(key, now = Date.now()) {
        this.sweep(now);
        const prev = this.state.get(key);
        if (prev && now < prev.until) {
            prev.suppressed++;
            return { punish: false, log: false, suppressed: prev.suppressed };
        }
        const suppressed = prev?.suppressed ?? 0;
        this.state.delete(key);
        this.state.set(key, { until: now + this.cooldownMs, suppressed: 0 });
        while (this.state.size > this.maxKeys) {
            const oldest = this.state.keys().next().value;
            if (oldest === undefined)
                break;
            this.state.delete(oldest);
        }
        return { punish: true, log: true, suppressed };
    }
    get size() {
        return this.state.size;
    }
    /** Drop members whose cooldown ended more than `idleMs` ago, at most once per `sweepEveryMs`. */
    sweep(now) {
        if (now - this.lastSweep < this.sweepEveryMs)
            return;
        this.lastSweep = now;
        const cutoff = now - this.idleMs;
        for (const [key, entry] of this.state) {
            if (entry.until <= cutoff)
                this.state.delete(key);
        }
    }
}
exports.PenaltyCooldown = PenaltyCooldown;
