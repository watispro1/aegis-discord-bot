"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ACTIVE_DAY_WINDOW = exports.ActivityBuffer = exports.FLUSH_INTERVAL_MS = void 0;
exports.utcDay = utcDay;
exports.isFirstMessageOfDay = isFirstMessageOfDay;
exports.activityUpdate = activityUpdate;
exports.dropGuildActivity = dropGuildActivity;
exports.flushMemberActivity = flushMemberActivity;
exports.stopMemberActivity = stopMemberActivity;
exports.recordMemberMessage = recordMemberMessage;
exports.getMemberActivity = getMemberActivity;
/**
 * Lightweight per-member message activity: a running message count and the
 * last time the member spoke, per guild. No message content is stored.
 *
 * Writes are debounced: each message only bumps an in-memory counter, and the
 * buffer is flushed to Mongo in one bulkWrite every FLUSH_INTERVAL_MS. The
 * buffered counts are lost if the process dies between flushes (at most one
 * interval's worth), which is fine for a trust signal.
 */
const mongo_1 = require("../database/mongo");
const logger_1 = require("../utils/logger");
exports.FLUSH_INTERVAL_MS = 30_000;
/** Bound on how many members' "last active day" we remember in memory. */
const MAX_DAY_CACHE = 50_000;
/** UTC calendar day, e.g. "2026-10-28". */
function utcDay(ms) {
    return new Date(ms).toISOString().slice(0, 10);
}
function isFirstMessageOfDay(previousDay, nowMs) {
    return previousDay !== utcDay(nowMs);
}
/** Pure in-memory accumulator; the Mongo flushing lives outside it. */
class ActivityBuffer {
    pending = new Map();
    static key(guildId, userId) {
        return `${guildId}:${userId}`;
    }
    record(guildId, userId, nowMs) {
        const key = ActivityBuffer.key(guildId, userId);
        const entry = this.pending.get(key);
        if (entry) {
            entry.count++;
            entry.lastAt = Math.max(entry.lastAt, nowMs);
        }
        else {
            this.pending.set(key, { guildId, userId, count: 1, lastAt: nowMs });
        }
    }
    peek(guildId, userId) {
        return this.pending.get(ActivityBuffer.key(guildId, userId));
    }
    get size() {
        return this.pending.size;
    }
    /** Take everything buffered so far and reset. */
    drain() {
        const out = [...this.pending.values()];
        this.pending.clear();
        return out;
    }
    /** Forget everything buffered for one server. Returns how many members were dropped. */
    dropGuild(guildId) {
        let dropped = 0;
        for (const [key, e] of this.pending)
            if (e.guildId === guildId) {
                this.pending.delete(key);
                dropped++;
            }
        return dropped;
    }
    /** Put entries back (after a failed flush), merging with anything recorded since. */
    restore(entries) {
        for (const e of entries) {
            const key = ActivityBuffer.key(e.guildId, e.userId);
            const cur = this.pending.get(key);
            if (cur) {
                cur.count += e.count;
                cur.lastAt = Math.max(cur.lastAt, e.lastAt);
            }
            else {
                this.pending.set(key, { ...e });
            }
        }
    }
}
exports.ActivityBuffer = ActivityBuffer;
/** Days kept in the active-day counter (recentDays). */
exports.ACTIVE_DAY_WINDOW = 30;
/**
 * The upsert for one flushed entry, as an update pipeline: bumps the count,
 * keeps the latest timestamp, and adds today to recentDays while dropping days
 * older than the window, so the array never grows past ~31 entries.
 */
function activityUpdate(e) {
    const day = utcDay(e.lastAt);
    const cutoff = utcDay(e.lastAt - exports.ACTIVE_DAY_WINDOW * 86_400_000);
    return [{
            $set: {
                messageCount: { $add: [{ $ifNull: ["$messageCount", 0] }, e.count] },
                lastMessageAt: { $max: [{ $ifNull: ["$lastMessageAt", new Date(0)] }, new Date(e.lastAt)] },
                lastMessageDate: day,
                recentDays: {
                    $filter: {
                        input: { $setUnion: [{ $ifNull: ["$recentDays", []] }, [day]] },
                        as: "d",
                        cond: { $gte: ["$$d", cutoff] },
                    },
                },
            },
        }];
}
const buffer = new ActivityBuffer();
const lastDay = new Map();
const loadingDay = new Map();
let flushTimer = null;
function rememberDay(key, day) {
    lastDay.delete(key);
    lastDay.set(key, day);
    if (lastDay.size > MAX_DAY_CACHE) {
        const oldest = lastDay.keys().next().value;
        if (oldest !== undefined)
            lastDay.delete(oldest);
    }
}
async function loadStoredDay(guildId, userId, key) {
    const inflight = loadingDay.get(key);
    if (inflight)
        return inflight;
    const p = mongo_1.UserActivityModel.findOne({ guildId, userId })
        .select("lastMessageDate")
        .lean()
        .then((doc) => (doc && typeof doc.lastMessageDate === "string" ? doc.lastMessageDate : null))
        .catch(() => null)
        .finally(() => loadingDay.delete(key));
    loadingDay.set(key, p);
    return p;
}
/** Drops unsaved counters for a server whose data is being deleted, so a later flush can't recreate them. */
function dropGuildActivity(guildId) {
    const prefix = `${guildId}:`;
    for (const key of lastDay.keys())
        if (key.startsWith(prefix))
            lastDay.delete(key);
    return buffer.dropGuild(guildId);
}
async function flushMemberActivity() {
    const entries = buffer.drain();
    if (entries.length === 0)
        return;
    try {
        // The native driver takes update pipelines as-is (Mongoose would refuse the array).
        await mongo_1.UserActivityModel.collection.bulkWrite(entries.map((e) => ({
            updateOne: {
                filter: { guildId: e.guildId, userId: e.userId },
                update: activityUpdate(e),
                upsert: true,
            },
        })), { ordered: false });
    }
    catch (err) {
        logger_1.logger.warn(`Member activity flush failed for ${entries.length} member(s); will retry.`, err);
        buffer.restore(entries);
    }
}
function ensureFlushTimer() {
    if (flushTimer)
        return;
    flushTimer = setInterval(() => {
        flushMemberActivity().catch(() => null);
    }, exports.FLUSH_INTERVAL_MS);
    flushTimer.unref?.();
}
function stopMemberActivity() {
    if (flushTimer) {
        clearInterval(flushTimer);
        flushTimer = null;
    }
}
/**
 * Count one message for a member. Resolves to true when it is their first
 * message of the (UTC) day in this guild. Reads Mongo at most once per member
 * per process lifetime (to learn the stored last day); never writes inline.
 */
async function recordMemberMessage(guildId, userId, nowMs = Date.now()) {
    ensureFlushTimer();
    const key = ActivityBuffer.key(guildId, userId);
    buffer.record(guildId, userId, nowMs);
    let previous = lastDay.get(key);
    if (previous === undefined) {
        previous = (await loadStoredDay(guildId, userId, key)) ?? "";
        // Another message may have landed while we waited.
        const raced = lastDay.get(key);
        if (raced !== undefined)
            previous = raced;
    }
    const first = isFirstMessageOfDay(previous, nowMs);
    rememberDay(key, utcDay(nowMs));
    return first;
}
/** Stored activity plus anything still waiting in the buffer. */
async function getMemberActivity(guildId, userId) {
    const doc = await mongo_1.UserActivityModel.findOne({ guildId, userId })
        .select("messageCount lastMessageAt")
        .lean()
        .catch(() => null);
    const pending = buffer.peek(guildId, userId);
    const storedCount = doc && typeof doc.messageCount === "number" ? doc.messageCount : 0;
    const storedLast = doc?.lastMessageAt ? new Date(doc.lastMessageAt).getTime() : 0;
    const last = Math.max(storedLast, pending?.lastAt ?? 0);
    return {
        messageCount: storedCount + (pending?.count ?? 0),
        lastActiveAt: last > 0 ? new Date(last) : null,
    };
}
