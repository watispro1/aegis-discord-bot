"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TASK_CLAIM_MS = exports.AUTOMATION_TASK_TYPES = exports.MAX_LISTED_TASKS = exports.ALWAYS_RESTORE_TYPES = exports.MUST_RUN_TYPES = exports.ALL_TASK_TYPES = exports.MAX_RESTORED_TASKS = void 0;
exports.createTask = createTask;
exports.getTask = getTask;
exports.updateTaskNextRun = updateTaskNextRun;
exports.claimFilter = claimFilter;
exports.claimTask = claimTask;
exports.getTaskClaim = getTaskClaim;
exports.getTasksForGuild = getTasksForGuild;
exports.getTasksForCreator = getTasksForCreator;
exports.deleteTaskForCreator = deleteTaskForCreator;
exports.updateTaskForCreator = updateTaskForCreator;
exports.deleteTasksForCreatorInGuild = deleteTasksForCreatorInGuild;
exports.getTasksForChannel = getTasksForChannel;
exports.deleteTask = deleteTask;
exports.planRestore = planRestore;
exports.formatCounts = formatCounts;
exports.deleteStaleTasks = deleteStaleTasks;
exports.loadPendingTasks = loadPendingTasks;
const mongo_1 = require("../database/mongo");
/** Most non-critical tasks restored on boot (MUST_RUN_TYPES are not counted). */
exports.MAX_RESTORED_TASKS = 10_000;
const OVERDUE_RESTORE_WINDOW_MS = 24 * 60 * 60 * 1000;
exports.ALL_TASK_TYPES = [
    "timed_unban", "temprole_remove", "slowmode_revert",
    "channel_unlock", "poll_close", "verify_kick", "ticket_autoclose", "staff_digest",
    "scheduled", "reminder", "personal_reminder",
];
/**
 * Undo a punishment or restriction. Always restored and run when overdue,
 * however old, and never subject to MAX_RESTORED_TASKS: a ban, temp role or
 * slowmode must never outlive its duration because the bot was down.
 */
exports.MUST_RUN_TYPES = ["timed_unban", "temprole_remove", "slowmode_revert"];
/** Restored on boot however overdue: each re-checks current state before acting. */
exports.ALWAYS_RESTORE_TYPES = [...exports.MUST_RUN_TYPES, "channel_unlock", "ticket_autoclose", "verify_kick", "poll_close", "staff_digest"];
/** Most tasks one listing returns (a guild's automation list, a user's reminders). */
exports.MAX_LISTED_TASKS = 200;
/** Task types managed through `/automation list|cancel`. */
exports.AUTOMATION_TASK_TYPES = ["reminder", "scheduled"];
function toTask(doc) {
    const obj = doc;
    const id = String(obj._id);
    return {
        _id: id,
        id,
        guildId: String(obj.guildId),
        channelId: String(obj.channelId),
        creatorId: String(obj.creatorId),
        type: obj.type,
        payload: String(obj.payload),
        executeAt: new Date(obj.executeAt),
        intervalMs: typeof obj.intervalMs === "number" ? obj.intervalMs : null,
        createdAt: new Date(obj.createdAt),
    };
}
async function createTask(guildId, channelId, creatorId, type, payload, executeAt, intervalMs) {
    const task = await mongo_1.TaskModel.create({
        guildId,
        channelId,
        creatorId,
        type,
        payload,
        executeAt,
        intervalMs,
    });
    return toTask(task.toObject());
}
async function getTask(guildId, id) {
    try {
        const doc = await mongo_1.TaskModel.findOne({ _id: id, guildId }).lean();
        if (!doc)
            return null;
        return toTask(doc);
    }
    catch {
        return null;
    }
}
/**
 * A run claim is written under two pairs of names. Some builds deployed
 * before 3.15.1 claim runs only through `leaseOwner`/`leaseUntil`; this one
 * uses `claimedBy`/`claimedUntil`. During a rolling deploy both kinds run at once,
 * so a claim checks both pairs and writes both, and each kind sees the
 * other's claim. The lease pair can be dropped once no older process runs.
 */
const RELEASED_CLAIM = { claimedBy: null, claimedUntil: null, leaseOwner: null, leaseUntil: null };
async function updateTaskNextRun(guildId, id, nextExecuteAt) {
    try {
        const doc = await mongo_1.TaskModel.findOneAndUpdate({ _id: id, guildId }, { $set: { executeAt: nextExecuteAt, ...RELEASED_CLAIM } }, { returnDocument: "after" }).lean();
        if (!doc)
            return null;
        return toTask(doc);
    }
    catch {
        return null;
    }
}
/** How long a runner owns a run it claimed; a crashed runner's claim lapses after this. */
exports.TASK_CLAIM_MS = 10 * 60_000;
/** The claim filter: free under both names, expired, or already ours. */
function claimFilter(runnerId, nowMs) {
    const now = new Date(nowMs);
    return {
        $and: [
            { $or: [{ claimedUntil: null }, { claimedUntil: { $lte: now } }, { claimedBy: runnerId }] },
            { $or: [{ leaseUntil: null }, { leaseUntil: { $lte: now } }, { leaseOwner: runnerId }] },
        ],
    };
}
/**
 * Claim one run of a task for this runner. It matches only the run the caller
 * was armed for (same executeAt) and only when no other runner holds a live
 * claim, so two processes, or two timers, never deliver the same run twice.
 * False when the run was taken, moved, cancelled or deleted; throws on a
 * database error so the caller can retry.
 */
async function claimTask(guildId, id, executeAt, runnerId, nowMs = Date.now()) {
    const until = new Date(nowMs + exports.TASK_CLAIM_MS);
    const doc = await mongo_1.TaskModel.findOneAndUpdate({ _id: id, guildId, executeAt, ...claimFilter(runnerId, nowMs) }, { $set: { claimedBy: runnerId, claimedUntil: until, leaseOwner: runnerId, leaseUntil: until } }, { returnDocument: "after" }).lean();
    return doc !== null;
}
const dateOrNull = (v) => (v ? new Date(v) : null);
/** The task as stored now, with when another runner's claim on it ends (null when unclaimed), under either name. */
async function getTaskClaim(guildId, id) {
    const doc = await mongo_1.TaskModel.findOne({ _id: id, guildId }).lean();
    if (!doc)
        return null;
    const row = doc;
    const ends = [dateOrNull(row.claimedUntil), dateOrNull(row.leaseUntil)].filter((d) => d !== null);
    return { task: toTask(doc), claimedUntil: ends.length ? new Date(Math.max(...ends.map(d => d.getTime()))) : null };
}
async function getTasksForGuild(guildId, creatorId, types) {
    const filter = { guildId };
    if (creatorId)
        filter.creatorId = creatorId;
    if (types)
        filter.type = { $in: [...types] };
    const docs = await mongo_1.TaskModel.find(filter).sort({ executeAt: 1 }).limit(exports.MAX_LISTED_TASKS).lean();
    return docs.map(doc => toTask(doc));
}
/** All tasks of one type created by a user, across every guild and DM. */
async function getTasksForCreator(creatorId, type) {
    const docs = await mongo_1.TaskModel.find({ creatorId, type }).sort({ executeAt: 1 }).limit(exports.MAX_LISTED_TASKS).lean();
    return docs.map(doc => toTask(doc));
}
/** Delete a task only if it belongs to the given creator and type. */
async function deleteTaskForCreator(creatorId, type, id) {
    try {
        const res = await mongo_1.TaskModel.deleteOne({ _id: id, creatorId, type });
        return res.deletedCount > 0;
    }
    catch {
        return false;
    }
}
/** Change one of a creator's own tasks (payload, time, repeat). Null when it is not theirs or is gone. */
async function updateTaskForCreator(creatorId, type, id, patch) {
    try {
        const set = {};
        if (patch.payload !== undefined)
            set.payload = patch.payload;
        // A new time is a new run: no runner's claim carries over to it.
        if (patch.executeAt !== undefined)
            Object.assign(set, { executeAt: patch.executeAt, ...RELEASED_CLAIM });
        if (patch.intervalMs !== undefined)
            set.intervalMs = patch.intervalMs;
        const doc = await mongo_1.TaskModel.findOneAndUpdate({ _id: id, creatorId, type }, { $set: set }, { returnDocument: "after" }).lean();
        return doc ? toTask(doc) : null;
    }
    catch {
        return null;
    }
}
/** Delete every task of one type for a creator in a guild (e.g. a member's pending verification kick). */
async function deleteTasksForCreatorInGuild(guildId, creatorId, type) {
    try {
        const docs = await mongo_1.TaskModel.find({ guildId, creatorId, type }).select("_id").lean();
        const ids = docs.map(d => String(d._id));
        if (ids.length)
            await mongo_1.TaskModel.deleteMany({ _id: { $in: ids } });
        return ids;
    }
    catch {
        return [];
    }
}
/** Tasks of one type targeting a specific channel (e.g. pending auto-unlocks). */
async function getTasksForChannel(guildId, channelId, type) {
    const docs = await mongo_1.TaskModel.find({ guildId, channelId, type }).sort({ executeAt: 1 }).limit(exports.MAX_LISTED_TASKS).lean();
    return docs.map(doc => toTask(doc));
}
async function deleteTask(guildId, id) {
    try {
        const res = await mongo_1.TaskModel.deleteOne({ _id: id, guildId });
        return res.deletedCount > 0;
    }
    catch {
        return false;
    }
}
/**
 * What boot does with a saved task. Future → schedule. Overdue within a day, or
 * a type that re-checks state → fire now. A recurring task overdue by more than
 * a day skips the missed runs and resumes at its next slot (no burst of stale
 * posts). Anything else is stale and dropped from the database.
 */
function planRestore(task, nowMs) {
    const at = new Date(task.executeAt).getTime();
    if (at > nowMs)
        return { kind: "schedule" };
    if (exports.ALWAYS_RESTORE_TYPES.includes(task.type))
        return { kind: "fire" };
    const overdue = nowMs - at;
    if (task.intervalMs && task.intervalMs > 0 && overdue > OVERDUE_RESTORE_WINDOW_MS) {
        const skips = Math.floor(overdue / task.intervalMs) + 1;
        return { kind: "reschedule", at: new Date(at + skips * task.intervalMs) };
    }
    if (overdue <= OVERDUE_RESTORE_WINDOW_MS)
        return { kind: "fire" };
    return { kind: "drop" };
}
/** One-off tasks (reminders, one-off scheduled posts) overdue by more than a day: skipped on boot. */
function staleFilter(nowMs) {
    const cutoff = new Date(nowMs - OVERDUE_RESTORE_WINDOW_MS);
    return { executeAt: { $lt: cutoff }, type: { $nin: [...exports.ALWAYS_RESTORE_TYPES] }, $or: [{ intervalMs: null }, { intervalMs: { $lte: 0 } }] };
}
/** "reminder=3, personal_reminder=1" (types with a zero count left out), or "none". */
function formatCounts(counts) {
    const parts = Object.entries(counts).filter(([, n]) => (n ?? 0) > 0).map(([t, n]) => `${t}=${n}`);
    return parts.length ? parts.join(", ") : "none";
}
/**
 * Delete one-off tasks too old to ever run (only reminder-like types: every
 * type that undoes an action is restored instead) and report how many of each
 * type were skipped, so the startup log says what was dropped.
 */
async function deleteStaleTasks(nowMs = Date.now()) {
    const filter = staleFilter(nowMs);
    const groups = await mongo_1.TaskModel.aggregate([{ $match: filter }, { $group: { _id: "$type", n: { $sum: 1 } } }]);
    const byType = {};
    for (const g of groups)
        byType[g._id] = g.n;
    const r = await mongo_1.TaskModel.deleteMany(filter);
    return { total: r.deletedCount ?? 0, byType };
}
/** Which saved tasks of one type boot restores. */
function restorableFilter(type, nowMs) {
    if (exports.ALWAYS_RESTORE_TYPES.includes(type))
        return { type };
    const cutoff = new Date(nowMs - OVERDUE_RESTORE_WINDOW_MS);
    // Recurring tasks are restored too: before 3.7.0 a repeating message whose run
    // was missed by more than a day was never loaded again and silently stopped.
    return { type, $or: [{ executeAt: { $gte: cutoff } }, { intervalMs: { $gt: 0 } }] };
}
function mongoSource(nowMs) {
    return {
        async find(type, limit) {
            let q = mongo_1.TaskModel.find(restorableFilter(type, nowMs))
                .select("guildId channelId creatorId type payload executeAt intervalMs createdAt")
                .sort({ executeAt: 1 });
            if (limit !== null)
                q = q.limit(limit);
            const docs = await q.lean();
            return docs.map(doc => toTask(doc));
        },
        count: type => mongo_1.TaskModel.countDocuments(restorableFilter(type, nowMs)),
    };
}
/**
 * Load the tasks boot restores, one type at a time so a flood of one type
 * (say 10,000 reminders) can never crowd out another. MUST_RUN_TYPES load in
 * full and do not count against MAX_RESTORED_TASKS; the remaining types share
 * it in ALL_TASK_TYPES order (state-checking types, then recurring posts, then
 * reminders). When the cap is reached, how many of each type were left
 * unloaded is returned for the startup log instead of being dropped silently.
 */
async function loadPendingTasks(nowMs = Date.now(), source = mongoSource(nowMs), maxTasks = exports.MAX_RESTORED_TASKS) {
    const tasks = [];
    const loaded = {};
    const capped = {};
    let budget = maxTasks;
    for (const type of exports.ALL_TASK_TYPES) {
        const mustRun = exports.MUST_RUN_TYPES.includes(type);
        const limit = mustRun ? null : budget;
        const found = limit === 0 ? [] : await source.find(type, limit);
        tasks.push(...found);
        if (found.length)
            loaded[type] = found.length;
        if (!mustRun) {
            budget -= found.length;
            if (limit !== null && found.length >= limit) {
                const left = (await source.count(type)) - found.length;
                if (left > 0)
                    capped[type] = left;
            }
        }
    }
    return { tasks, loaded, capped, capHit: Object.keys(capped).length > 0 };
}
